'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { parseArgs } = require('node:util');
const { validate, mockPreview, createStore, PreviewError } = require('./api/previews');
const { clothsyPreview, MAX_UPLOAD } = require('./api/clothsy');
const { fittingLab } = require('./api/fitting');
const { createTransport } = require('./api/transport');

const HOST = '127.0.0.1';
const ENDPOINT = '/api/try-on';
const RESULT = /^\/api\/try-on\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/;
const STATIC = new Map([
  ['/fitting-lab.html','fitting-lab.html'], ['/fitting-lab.js','fitting-lab.js'],
  ['/fitting-lab.css','fitting-lab.css'],
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/style.css', 'style.css'],
  ['/app.js', 'app.js'], ['/engine.js', 'engine.js'], ['/studio.js', 'studio.js']
]);
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css' };
const BODY_LIMIT = 1024;

function send(res, status, type, data, head = false) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'Content-Type':type, 'Content-Length':Buffer.byteLength(data) });
  res.end(head ? undefined : data);
}
function reply(res, status, body) {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(body));
}
function allowed(res, methods) {
  res.setHeader('Allow',methods);
  throw new PreviewError(405, 'Method not allowed.');
}

async function serveFile(res, name, head) {
  const file = path.join(__dirname, name);
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat?.isFile() || stat.size > 2 * 1024 * 1024) throw new PreviewError(404, 'File not found.');
  send(res, 200, TYPES[path.extname(name)]+'; charset=utf-8', await fs.readFile(file), head);
}

function readInput(req, signal, image = false) {
  const jpeg=image==='jpeg';
  const limit=jpeg ? MAX_UPLOAD : image ? 2000000 : BODY_LIMIT;
  const tooLarge = () => new PreviewError(413, 'Request exceeds '+limit+' bytes.');
  const length=Number(req.headers['content-length']);
  if (length > limit) {
    // Drain a bounded rejected layer without retaining it. Closing mid-write can
    // otherwise turn the 413 into a connection reset on a loopback client.
    if (image && length<=MAX_UPLOAD+1) return new Promise((_,reject)=>{
      const stop=()=>{
        signal.removeEventListener('abort',stop);
        req.off('end',stop);
        reject(tooLarge());
      };
      signal.addEventListener('abort',stop,{once:true});
      req.once('end',stop);
      req.resume();
    });
    throw tooLarge();
  }
  const mime = jpeg ? /^image\/jpeg$/i : image ? /^image\/png$/i : /^application\/json(?:\s*;\s*charset=utf-8)?$/i;
  if (!mime.test(req.headers['content-type'] || '') ||
      req.headers['content-encoding']) {
    throw new PreviewError(415, image ? 'Send a normalized image layer.' : 'Send an uncompressed JSON request.');
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    function finish(error, input) {
      req.off('data', chunk);
      req.off('end', end);
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(input);
    }
    function abort() { finish(signal.reason); }
    function chunk(part) {
      bytes += part.length;
      if (bytes > limit) return finish(tooLarge());
      chunks.push(part);
    }
    function end() {
      if (image) return finish(null,Buffer.concat(chunks));
      let input;
      try { input = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))); }
      catch { return finish(new PreviewError(400, 'Invalid JSON.')); }
      finish(null, input);
    }
    signal.addEventListener('abort',abort,{once:true});
    req.on('data',chunk);
    req.once('end',end);
  });
}

function createServer({ mode = 'mock', ttlMs = 300000, timeoutMs = mode === 'mock' ? 5000 : 95000,
                        enableClothsy = false, standalone = false, transportOptions = {}, now = Date.now,
                        renderMock = mockPreview } = {}) {
  if (!['mock','clothsy'].includes(mode)) throw new Error('Choose mock or clothsy mode.');
  const render = mode === 'mock' ? renderMock : clothsyPreview;
  const images = createStore(ttlMs);
  const live = enableClothsy === true ? onDispatch => createTransport({...transportOptions, standalone,onDispatch}) : null;
  const lab = fittingLab({readInput,send,reply,ttlMs,live,now});
  const pending = new Set();

  async function create(req, res) {
    if (pending.size >= 8) throw new PreviewError(429, 'Too many requests. Retry shortly.');
    const job = new AbortController();
    const { signal } = job;
    pending.add(job);
    const abort = () => job.abort(new PreviewError(408, 'Request interrupted.'));
    req.once('error',abort);
    res.once('close',abort);
    const timer = setTimeout(() => job.abort(new PreviewError(504, 'Preview timed out. Retry.')),timeoutMs);
    try {
      const input = validate(await readInput(req,signal));
      signal.throwIfAborted();
      const requestId = randomUUID();
      const stopped = new Promise((_, reject) => {
        signal.addEventListener('abort',() => reject(signal.reason),{once:true});
      });
      const image = await Promise.race([render(input,{requestId,signal}),stopped]);
      signal.throwIfAborted();
      if (res.destroyed) return;
      images.put(requestId,image);
      res.once('close',() => { if (!res.writableFinished) images.remove(requestId); });
      reply(res,200,{ mode, imageUrl:ENDPOINT+'/'+requestId, requestId });
    } finally {
      clearTimeout(timer);
      res.off('close',abort);
      pending.delete(job);
    }
  }

  async function route(req,res) {
    const host = HOST+':'+req.socket.localPort;
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://'+host) ||
        (req.headers['sec-fetch-site'] && !['none','same-origin'].includes(req.headers['sec-fetch-site']))) {
      throw new PreviewError(403,'Loopback requests only.');
    }
    const url = req.url.split('?')[0];
    const head = req.method === 'HEAD';
    const read = req.method === 'GET' || head;
    if (STATIC.has(url)) {
      if (!read) allowed(res,'GET, HEAD');
      return serveFile(res,STATIC.get(url),head);
    }
    if (url==='/api/fitting' || url.startsWith('/api/fitting/')) return lab.route(req,res,url);
    if (url === ENDPOINT) {
      if (req.method !== 'POST') allowed(res,'POST');
      if (req.url !== url) throw new PreviewError(400,'Use the JSON body only.');
      return create(req,res);
    }
    const match = RESULT.exec(url);
    if (!match) throw new PreviewError(404,'Not found.');
    const id = match[1];
    if (req.method === 'DELETE') {
      images.remove(id);
      res.writeHead(204);
      return res.end();
    }
    if (!read) allowed(res,'GET, HEAD, DELETE');
    const image = images.get(id);
    if (!image) throw new PreviewError(404,'Preview unavailable. Render it again.');
    res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
    send(res,200,image.type,image.bytes,head);
  }

  const server = http.createServer({maxHeaderSize:8192,headersTimeout:5000,requestTimeout:10000,
      keepAliveTimeout:4000,connectionsCheckingInterval:1000}, (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Frame-Options','DENY');
    route(req,res).catch(error => {
      if (res.destroyed || res.writableEnded) return;
      if (!req.complete) {
        res.setHeader('Connection','close');
        req.resume();
      }
      if (error instanceof PreviewError) reply(res,error.status,{error:error.message});
      else reply(res,502,{error:'Preview unavailable. Please retry.'});
    });
  });
  server.maxConnections = 40;
  server.once('close',() => {
    lab.clear();
    for (const job of pending) job.abort();
    images.clear();
  });
  return server;
}

if (require.main === module) {
  const { values } = parseArgs({options:{
    'enable-clothsy':{type:'boolean'}, standalone:{type:'boolean'},
    mode:{type:'string',default:'mock'}, port:{type:'string',default:'3000'}
  }});
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port.');
  const server = createServer({mode:values.mode, enableClothsy:values['enable-clothsy'], standalone:values.standalone});
  if (values['enable-clothsy']) console.log('Clothsy option enabled in Fitting lab. Each run requires fresh consent.');
  server.on('error',() => { console.error('Cannot start Hemline on this port.'); process.exitCode=1; });
  server.listen(port,HOST,() => console.log(`Hemline · ${values.mode} · http://${HOST}:${port}/`));
  for (const event of ['SIGINT','SIGTERM']) process.once(event,() => {
    server.close();
    server.closeAllConnections();
  });
}
module.exports = { createServer, HOST };
