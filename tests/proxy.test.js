'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');
const { createServer, HOST } = require('../server');
const { catalog, localService } = require('../engine');

const endpoint = '/api/try-on';
const sample = { garmentId:'trench', personId:'mannequin', fail:false };
async function open(t, options) {
  const server = createServer(options);
  server.listen(0,HOST);
  await once(server,'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  assert.equal(server.address().address,'127.0.0.1');
  const origin = 'http://'+HOST+':'+server.address().port;
  const request = (path, init={}) => {
    assert.match(path,/^\/(?!\/)/);
    return fetch(origin+path,{redirect:'error',...init});
  };
  const post = (body,headers={}) => request(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json',...headers},
    body:typeof body === 'string' ? body : JSON.stringify(body)
  });
  return { request, post };
}

async function failure(response,status) {
  assert.equal(response.status,status);
  const payload = await response.json();
  assert.deepEqual(Object.keys(payload),['error']);
  assert.equal(typeof payload.error,'string');
  return payload.error;
}

test('front-end localService releases its preview through the proxy',
    {skip: typeof localService !== 'function' && 'The browser adapter is not in this checkout'}, async t => {
  const { request } = await open(t);
  const deletes = [];
  const adapter = localService({fetchImpl:(path,init) => {
    const result = request(path,init);
    if (init.method === 'DELETE') deletes.push(result);
    return result;
  }});
  const asset = await adapter.render({item:catalog[0],signal:new AbortController().signal,fail:false});
  assert.equal(asset.mode,'mock');
  assert.equal((await request(asset.url)).status,200);
  asset.release();
  assert.equal((await deletes[0]).status,204);
  await failure(await request(asset.url),404);
});

test('two coats, isolated failure, retry, image reads and deletion',async t => {
  const {request,post}=await open(t);
  const render = async garmentId => {
    const response = await post({...sample,garmentId});
    assert.equal(response.status,200);
    const {mode,imageUrl,requestId}=await response.json();
    return {mode,url:imageUrl,requestId};
  };
  const [a,error] = await Promise.all([render('trench'),
    post({...sample,garmentId:'box',fail:true}).then(res=>failure(res,503))]);
  assert.match(error,/Retry/);
  const before = await (await request(a.url)).text();
  const b = await render('box');
  assert.notEqual(a.requestId,b.requestId);
  const images = [];
  for (const [asset,color] of [[a,'#b78652'],[b,'#742b3e']]) {
    assert.equal(asset.mode,'mock');
    assert.equal(asset.url,endpoint+'/'+asset.requestId);
    const response = await request(asset.url);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'image/svg+xml');
    assert.equal(response.headers.get('cache-control'),'no-store');
    const svg = await response.text();
    assert.ok(svg.includes(color) && svg.includes('SIMULATED') && svg.includes('<svg'));
    assert.doesNotMatch(svg,/<script|<foreignObject|(?:href|src)="(?!#)/i);
    images.push(svg);
  }
  assert.equal(images[0],before);
  assert.notEqual(...images);
  assert.equal((await request(a.url,{method:'DELETE'})).status,204);
  await failure(await request(a.url),404);
  assert.equal((await request(a.url,{method:'DELETE'})).status,204);
  assert.equal((await request(b.url)).status,200);
  assert.equal((await request(b.url,{method:'DELETE'})).status,204);
  await failure(await request(b.url),404);
});

test('mock contract, independent results and automatic expiry',async t => {
  const { request,post } = await open(t,{ttlMs:120});
  const results = await Promise.all(['wrap','jean'].map(async garmentId => {
    const res = await post({...sample,garmentId});
    assert.equal(res.status,200);
    const data = await res.json();
    assert.deepEqual(Object.keys(data).sort(),['imageUrl','mode','requestId']);
    assert.equal(data.mode,'mock');
    assert.equal((await request(data.imageUrl)).status,200);
    return data;
  }));
  await wait(170);
  for (const {imageUrl} of results) await failure(await request(imageUrl),404);
});

test('static allowlist, local origin and JSON size and shape controls',async t => {
  const { request,post } = await open(t);
  for (const name of ['/','/index.html','/style.css','/engine.js','/studio.js','/app.js']) {
    assert.equal((await request(name,{method:'HEAD'})).status,200,name);
  }
  for (const name of ['/api/clothsy.js','/server.js','/package.json','/tests/proxy.test.js','/unknown']) {
    await failure(await request(name),404);
  }
  await failure(await post(sample,{Origin:'https://invalid.example'}),403);
  await failure(await post(sample,{'Content-Type':'text/plain'}),415);
  await failure(await post(' '.repeat(1025)),413);
  await failure(await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    duplex:'half',body:(async function* () {yield ' '.repeat(600);yield ' '.repeat(600);})()}),413);
  for (const body of ['{',null,{},[],{...sample,fail:'false'},{...sample,garmentId:'unknown'},
    {...sample,personId:'other'},{...sample,mode:'clothsy'},{...sample,consent:true}]) {
    await failure(await post(body),400);
  }
  await failure(await request(endpoint),405);
});

test('deadline discards late results, hides internal failures and allows recovery',async t => {
  let calls = 0,lateId;
  const {request,post}=await open(t,{timeoutMs:100,renderMock:async (_,job) => {
    const call=++calls;
    if (call===1) {
      lateId=job.requestId;
      await wait(200);
      assert.ok(job.signal.aborted);
    }
    if (call===2) throw new Error('Internal provider debug message');
    return {type:'image/svg+xml',bytes:Buffer.from('<svg/>')};
  }});
  await failure(await post(sample),504);
  assert.doesNotMatch(await failure(await post(sample),502),/debug/);
  assert.equal((await post(sample)).status,200);
  await wait(230);
  await failure(await request(endpoint+'/'+lateId),404);
});

test('explicit clothsy selection rejects mannequin before credentials or transport',async t => {
  assert.throws(()=>createServer({mode:'auto'}));
  const {post}=await open(t,{mode:'clothsy'});
  assert.match(await failure(await post(sample),422),/Mannequin/);
  await failure(await post({...sample,approvedImages:{}}),400);
});

test('closing a pending request aborts the job and a late image never becomes available',
    {timeout:4000},async t => {
  const started=Promise.withResolvers();
  const aborted=Promise.withResolvers();
  const { request }=await open(t,{renderMock:async (_,job)=>{
    started.resolve(job.requestId);
    job.signal.addEventListener('abort',()=>aborted.resolve(),{once:true});
    await aborted.promise;
    return {type:'image/svg+xml',bytes:Buffer.from('<svg/>')};
  }});
  const controller=new AbortController();
  const pending=request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(sample),signal:controller.signal});
  const id=await started.promise;
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  await aborted.promise;
  await failure(await request(endpoint+'/'+id),404);
});
