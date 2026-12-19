'use strict';
// Every transport is in-memory. No credential, real account or upload is involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { runTryOn } = require('../api/clothsy');

const pair = { personImageId:'img_fixture_person', garmentImageId:'img_fixture_coat', consent:true };
const start = () => Response.json({id:'fixture_job',status:'pending'},{status:202});
const status = (state,fields={}) => Response.json({id:'fixture_job',status:state,...fields});
const resultUrl='https://api.clothsyai.fabricvton.com/i/fixture';
const success = () => status('success',{resultUrl});
function context(fixtures) {
  const calls=[];
  const send=async (url,init) => {
    calls.push({url,...init});
    assert.ok(fixtures.length,'unexpected operation');
    return fixtures.shift();
  };
  return {requestId:'fixture_request_01',signal:new AbortController().signal,
    send,calls,wait:async ms=>assert.equal(ms,2500)};
}

test('Clothsy JSON mapping: create once, pending, success, original result bytes',async () => {
  const bytes=Buffer.from([137,80,78,71,13,10,26,10]);
  const ctx=context([start(),status('pending'),success(),new Response(bytes,{headers:{'content-type':'image/png'}})]);
  const image=await runTryOn(pair,ctx);
  assert.deepEqual(image,{bytes,type:'image/png'});
  const [first,poll,again,result]=ctx.calls;
  assert.equal(first.url,'https://api.clothsyai.fabricvton.com/api/v1/tryons');
  assert.equal(first.headers['Idempotency-Key'],ctx.requestId);
  assert.deepEqual(JSON.parse(first.body),pair);
  assert.equal(poll.url,first.url+'/fixture_job');
  assert.equal(poll.url,again.url);
  assert.equal(result.url,resultUrl);
  assert.deepEqual(ctx.calls.map(c=>c.method),['POST','GET','GET','GET']);
  assert.ok(ctx.calls.every(c=>c.redirect==='error'));
});

test('incomplete or unapproved input stops before creating a job',async () => {
  const ctx=context([]);
  for (const invalid of [undefined,{...pair,consent:false},{...pair,personImageId:'mannequin'}]) {
    await assert.rejects(runTryOn(invalid,ctx),{status:422});
  }
  assert.equal(ctx.calls.length,0);
});

test('provider failure in HTTP 200, rate limit, malformed and oversized data stay local',async () => {
  const cases=[
    [[start(),status('failed',{message:'private detail'})],502],
    [[new Response('private detail',{status:429})],429],
    [[new Response('private detail',{status:401})],503],
    [[new Response('bad json',{status:202})],502],
    [[new Response('x'.repeat(16385),{status:202})],502],
    [[start(),status('success',{resultUrl:'https://example.invalid/i/fixture'})],502],
    [[start(),success(),new Response('not an image')],502],
    [[start(),success(),new Response('x',{headers:{'content-type':'image/png','content-length':'5000000'}})],502]
  ];
  for (const [fixtures,code] of cases) {
    const ctx=context(fixtures);
    await assert.rejects(runTryOn(pair,ctx),e=>e.status===code && !e.message.includes('private detail'));
  }
});

test('pending jobs stop at the poll budget or cancellation without another POST',async () => {
  const ctx=context([start(),...Array.from({length:36},()=>status('pending'))]);
  await assert.rejects(runTryOn(pair,ctx),{status:504});
  assert.equal(ctx.calls.filter(c=>c.method==='POST').length,1);
  const controller=new AbortController();
  const stopped=context([start()]);
  stopped.signal=controller.signal;
  stopped.wait=async()=>controller.abort();
  await assert.rejects(runTryOn(pair,stopped),{name:'AbortError'});
  assert.equal(stopped.calls.length,1);
});
