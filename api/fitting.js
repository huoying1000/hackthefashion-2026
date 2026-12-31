'use strict';
const {randomUUID} = require('node:crypto');
const {PreviewError} = require('./previews');
const {clothsyPreview,uploadImage,startTryOn,pollTryOn,CREATE,ORIGIN,UPLOAD,MAX_UPLOAD} = require('./clothsy');
const {encode,decode,combine,cleanJpeg} = require('./layers');
const drawing = require('./mannequin');

const palette = new Map([['trench','#b78652'],['box','#742b3e'],['wrap','#365549'],['jean','#3b5873']]);
const base = '/api/fitting';
const missing = () => new PreviewError(404,'Fitting expired or deleted. Start a new fitting.');
const conflict = () => new PreviewError(409,'Start a new fitting with both inputs.');
const consent = () => new PreviewError(403,'Confirm local use of two synthetic images.');

// URLs here are only protocol identifiers. No fetch, credentials, upload or DNS.
async function simulateUpload(url,{method,body,signal}) {
  signal.throwIfAborted();
  const file=body.get('file');
  if (url!==UPLOAD || method!=='POST' || [...body.keys()].length!==1 || !(file instanceof Blob) ||
      !['image/jpeg','image/png'].includes(file.type) || !file.size || file.size>MAX_UPLOAD) throw conflict();
  return Response.json({id:'img_'+randomUUID(), expiresAt:new Date(Date.now()+86400000).toISOString()},{status:201});
}

function simulation(session, job) {
  const path=CREATE+'/'+job.id;
  const resultUrl=ORIGIN+'/i/'+job.id;
  return async (url,init) => {
    session.controller.signal.throwIfAborted();
    if (url===CREATE && init.method==='POST') {
      const body=JSON.parse(init.body);
      if (init.headers['Idempotency-Key']!==job.key || body.consent!==true ||
          body.personImageId!==session.model.id || body.garmentImageId!==session.garment.id) throw conflict();
      return Response.json({id:job.id,status:'pending',pollUrl:new URL(path).pathname},{status:202});
    }
    if (url===path && init.method==='GET') {
      const pending=Date.now()<job.due;
      return Response.json({id:job.id,status:pending?'pending':job.fail?'failed':'success',
        resultUrl:pending || job.fail?null:resultUrl});
    }
    if (url===resultUrl && init.method==='GET') {
      return new Response(combine(session.model.pixels,session.garment.pixels),
        {headers:{'content-type':'image/png'}});
    }
    throw conflict();
  };
}

function fittingLab({readInput,send,reply,ttlMs,live,now=Date.now}) {
  const sessions=new Map();
  function remove(id) {
    const session=sessions.get(id);
    if (!session) return;
    sessions.delete(id);
    clearTimeout(session.timer);
    session.controller.abort(missing());
    session.model=session.garment=session.job=null;
  }
  function requireActive(session) {
    if (now()>=session.expires) remove(session.id);
    session.controller.signal.throwIfAborted();
    session.touched=now();
  }
  function allocate() {
    const time=now();
    for (const s of sessions.values()) if (time>=s.expires) remove(s.id);
    if (sessions.size>=8) {
      // The tab owns a Blob after download. Never evict pending jobs between
      // polls, streaming results, or a pair of inputs still being assembled.
      const stale=[...sessions.values()].filter(s=>{
        if (s.busy || s.readers || s.job?.polling || s.job?.status==='pending') return false;
        const idle=time-s.touched;
        if (s.job?.status==='success' && !s.delivered) return false;
        return idle >= (s.delivered || s.job?.status==='failed' ? 10000 :
          s.model || s.garment ? 60000 : 15000);
      }).sort((a,b)=>a.touched-b.touched);
      if (stale.length) remove(stale[0].id);
    }
    if (sessions.size>=8) throw new PreviewError(429,'Local fitting space is full. Delete an older fitting or retry later.');
    const id=randomUUID();
    const session={id,controller:new AbortController(),expires:time+ttlMs,touched:time,readers:0};
    session.timer=setTimeout(()=>remove(id),ttlMs);
    session.timer.unref();
    sessions.set(id,session);
    return session;
  }

  async function route(req,res,url) {
    const method=req.method;
    if (req.url!==url) throw missing();
    if (url===base+'/config' && method==='GET') return reply(res,200,{liveEnabled:Boolean(live)});
    const approved=req.headers['x-hemline-consent']==='clothsy-once' &&
      req.headers.origin==='http://'+req.headers.host;
    const sample=/^\/api\/fitting\/samples\/(model|trench|box|wrap|jean)$/.exec(url);
    if (sample && method==='GET') {
      const model=sample[1]==='model';
      const id=model?'trench':sample[1];
      res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
      return send(res,200,'image/svg+xml',drawing({id,hex:palette.get(id),part:model?'model':'garment'}));
    }
    if (url===base && method==='POST') {
      if ((!approved && req.headers['x-hemline-consent']!=='synthetic') || req.headers['transfer-encoding'] ||
          Number(req.headers['content-length']||0)!==0) throw consent();
      if (approved && !live) throw new PreviewError(403,'Clothsy is disabled on this server.');
      const session=allocate();
      session.live=approved;
      return reply(res,201,{id:session.id,mode:approved?'clothsy':'mock',expiresAt:session.expires});
    }
    const match=/^\/api\/fitting\/([0-9a-f-]{36})(?:\/(images|tryons|result)(?:\/([0-9a-f-]{36}))?)?$/.exec(url);
    if (!match) throw missing();
    const [,id,action,token]=match;
    const s=sessions.get(id);
    if (s?.dispatched) res.setHeader('X-Hemline-Tryon-Sent','1');
    if (!action && method==='DELETE') {
      remove(id);
      res.writeHead(204);
      return res.end();
    }
    if (!s) throw missing();
    requireActive(s);
    const signal=s.controller.signal;
    const prefix=base+'/'+id;
    if (method==='POST' && !token && (action==='images' || action==='tryons')) {
      if (s.busy) throw conflict();
      s.busy=true;
      const deadline=AbortSignal.timeout(8000);
      const disconnect=new AbortController();
      const stop=()=>disconnect.abort(missing());
      res.once('close',stop);
      req.once('error',stop);
      try {
        const reading=AbortSignal.any([signal,deadline,disconnect.signal]);
        if (action==='images') {
          if (s.live && req.headers['x-input-source']!=='file') {
            throw new PreviewError(403,'Clothsy requires two manually selected files.');
          }
          const role=req.headers['x-input'];
          if (role!=='model' && role!=='garment') throw new PreviewError(400,'Choose model or garment.');
          if (s[role] || s.job) throw conflict();
          const jpeg=s.live && req.headers['content-type']?.toLowerCase()==='image/jpeg';
          const data=await readInput(req,reading,jpeg?'jpeg':true);
          requireActive(s);
          if (s.live) {
            // This is local staging. No provider upload exists until final consent.
            s[role]={id:'img_'+randomUUID(),bytes:jpeg?cleanJpeg(data):encode(decode(data))};
            return reply(res,201,{id:s[role].id,localExpiresAt:new Date(s.expires).toISOString()});
          }
          const pixels=decode(data);
          const png=encode(pixels);
          const receipt=await uploadImage(png,role==='model'?'person':'garment',{signal:reading,send:simulateUpload});
          requireActive(s);
          s[role]={...receipt,pixels};
          return reply(res,201,receipt);
        }
        const body=await readInput(req,reading);
        requireActive(s);
        if (s.live && (!approved || body?.consent!==true || req.headers['x-simulate-failure']!==undefined)) {
          throw new PreviewError(403,'Confirm one Clothsy run with two authorized files.');
        }
        if (body?.consent!==true || approved!==s.live) throw consent();
        const key=req.headers['idempotency-key'];
        if (typeof key!=='string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(key)) {
          throw new PreviewError(400,'A valid idempotency key is required.');
        }
        if (Object.keys(body).length!==3 || !s.model || !s.garment ||
            body.personImageId!==s.model.id || body.garmentImageId!==s.garment.id) throw conflict();
        if (s.job && s.job.key!==key) throw conflict();
        if (!s.job) {
          const job={id:randomUUID(),key,fail:req.headers['x-simulate-failure']==='once',
            due:Date.now()+3400,status:'pending'};
          if (s.live) {
            // Once an attempt has begun this session cannot create another one,
            // even if the upstream accepted a request and lost its response.
            const timeout=AbortSignal.timeout(48000);
            const sending=AbortSignal.any([signal,timeout,disconnect.signal]);
            job.send=live(()=>{
              s.dispatched=true;
              if (!res.headersSent && !res.destroyed) res.setHeader('X-Hemline-Tryon-Sent','1');
            });
            try {
              const created=await clothsyPreview({model:s.model.bytes,garment:s.garment.bytes,consent:true},
                {signal:sending,requestId:job.id,send:job.send});
              sending.throwIfAborted();
              job.upstreamId=created.id;
              job.uploadExpiresAt=created.uploadExpiresAt;
              s.model.bytes=s.garment.bytes=null;
              job.polls=0;
              job.nextPoll=0;
            } catch (error) {
              remove(id);
              if (timeout.aborted) throw new PreviewError(504,'Clothsy timed out. Check for charges before retrying.');
              throw error;
            }
          } else {
            await startTryOn(body,{signal,requestId:key,send:simulation(s,job)});
          }
          requireActive(s);
          s.job=job;
        }
        return reply(res,202,{id:s.job.id,status:'pending',pollUrl:prefix+'/tryons/'+s.job.id,
          ...(s.live?{uploadExpiresAt:s.job.uploadExpiresAt}:{})});
      } catch (error) {
        if (error===deadline.reason && deadline.aborted) throw new PreviewError(408,'Local input timed out. Retry.');
        throw error;
      } finally {
        res.off('close',stop);
        s.busy=false;
      }
    }
    const job=s.job;
    if (!job || job.id!==token || method!=='GET') throw missing();
    if (action==='tryons') {
      if (job.status==='pending') {
        if (s.live && job.polls>=36 && !job.polling) {
          job.status='failed';
          job.send=null;
        } else if (!job.polling && (!s.live || Date.now()>=job.nextPoll)) {
          if (s.live) {
            job.polls++;
            job.nextPoll=Date.now()+2400;
          }
          const checking=s.live ? AbortSignal.any([signal,AbortSignal.timeout(20000)]) : signal;
          job.polling=pollTryOn(job.upstreamId ?? job.id,{signal:checking,send:job.send ?? simulation(s,job)}).then(image=>{
            checking.throwIfAborted();
            requireActive(s);
            if (image) {
              job.status='success';
              job.bytes=image.bytes;
              job.type=image.type;
            }
          }).catch(error=>{
            job.status='failed';
            job.errorStatus=error instanceof PreviewError?error.status:502;
          }).finally(()=>{
            if (!signal.aborted && job.status!=='pending') {
              job.send=null;
              s.model.pixels=null;
              s.garment.pixels=null;
            }
            job.polling=null;
          });
        }
        if (job.polling) await job.polling;
        requireActive(s);
      }
      return reply(res,200,{id:job.id,status:job.status,
        resultUrl:job.bytes?prefix+'/result/'+job.id:null,
        ...(job.status==='failed'?{errorStatus:s.live?job.errorStatus||504:undefined,message:s.live?'Clothsy result unavailable. Check usage before starting another run.':
          'Simulated failure. Your previews are ready for a retry.'}:{})});
    }
    if (action==='result' && job.bytes) {
      s.readers++;
      res.once('close',()=>{
        s.readers--;
        if (res.writableFinished) s.delivered=true;
        s.touched=now();
      });
      res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
      return send(res,200,job.type,job.bytes);
    }
    throw missing();
  }
  return {route,clear(){for (const id of sessions.keys()) remove(id);}};
}

module.exports={fittingLab};
