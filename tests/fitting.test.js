'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const {createServer,HOST}=require('../server');
const {encode,decode}=require('../api/layers');

function layer(color,offset) {
  const pixels=Buffer.alloc(560*820*4);
  pixels.set(color,offset);
  return encode(pixels);
}

async function lab(t,options) {
  const server=createServer(options);
  server.listen(0,HOST);
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections();});
  const origin='http://'+HOST+':'+server.address().port;
  const http=(path,method='GET',headers={},body)=>{
    assert.match(path,/^\/api\/fitting(?:\/|$)/);
    return fetch(origin+path,{method,headers,body,redirect:'error'});
  };
  const session=await http('/api/fitting','POST',{'X-Hemline-Consent':'synthetic'});
  const root='/api/fitting/'+(await session.json()).id;
  const add=(role,bytes)=>http(root+'/images','POST',{'X-Input':role,'Content-Type':'image/png'},bytes);
  const start=(data,fail=false)=>http(root+'/tryons','POST',{'Content-Type':'application/json',
    'Idempotency-Key':'fixture-ticket-01','X-Simulate-Failure':fail?'once':'off'},JSON.stringify(data));
  async function inputs() {
    const a=await add('model',layer([40,50,60,255],0));
    const b=await add('garment',layer([95,86,77,255],4));
    assert.equal(a.status,201);
    assert.equal(b.status,201);
    const receipts=[await a.json(),await b.json()];
    for (const receipt of receipts) {
      assert.deepEqual(Object.keys(receipt).sort(),['expiresAt','id']);
      assert.match(receipt.id,/^img_/);
      assert.ok(Math.abs(Date.parse(receipt.expiresAt)-Date.now()-86400000)<5000);
    }
    return {personImageId:receipts[0].id,garmentImageId:receipts[1].id,consent:true};
  }
  return {root,http,add,start,inputs};
}

test('consent, normalized bytes, roles and session-local IDs are enforced',async t=>{
  const {http,add,inputs,start}=await lab(t);
  assert.equal((await http('/api/fitting','POST')).status,403);
  assert.equal((await add('model',Buffer.from('invalid'))).status,422);
  assert.equal((await add('garment',Buffer.alloc(2000001))).status,413);
  assert.equal((await add('unknown',Buffer.alloc(0))).status,400);
  const data=await inputs();
  assert.equal((await start({...data,consent:false})).status,403);
  assert.equal((await start({...data,garmentImageId:'img_foreign'})).status,409);
  assert.equal((await start({...data,mode:'live'})).status,409);
});

test('one job, two real synthetic layers, poll and delete the resulting PNG',async t=>{
  const {root,http,start,inputs}=await lab(t);
  const data=await inputs();
  const first=await start(data);
  assert.equal(first.status,202);
  const job=await first.json();
  assert.equal((await (await start(data)).json()).id,job.id);
  assert.equal((await (await http(job.pollUrl)).json()).status,'pending');
  await wait(3500);
  const result=await (await http(job.pollUrl)).json();
  assert.equal(result.status,'success');
  const picture=await http(result.resultUrl);
  assert.equal(picture.headers.get('cache-control'),'no-store');
  const raw=decode(Buffer.from(await picture.arrayBuffer()));
  assert.deepEqual([...raw.subarray(0,8)],[40,50,60,255,95,86,77,255]);
  assert.equal((await http(root,'DELETE')).status,204);
  assert.equal((await http(root,'DELETE')).status,204);
  assert.equal((await http(result.resultUrl)).status,404);
  assert.equal((await http(job.pollUrl)).status,404);
});

test('deleting before completion removes both inputs and rejects late work',async t=>{
  const {root,http,start,inputs}=await lab(t);
  const pair=await inputs();
  const job=await (await start(pair)).json();
  assert.equal((await http(root,'DELETE')).status,204);
  assert.equal((await start(pair)).status,404);
  assert.equal((await http(job.pollUrl)).status,404);
});

test('session expiry rejects further uploads',async t=>{
  const {add}=await lab(t,{ttlMs:40});
  await wait(100);
  assert.equal((await add('model',layer([1,2,3,255],0))).status,404);
});

test('under pressure only stale sessions are reclaimed, oldest idle first',async t=>{
  let time=Date.now();
  const {http,root,add}=await lab(t,{now:()=>time});
  const create=()=>http('/api/fitting','POST',{'X-Hemline-Consent':'synthetic'});
  const allocate=async()=>{
    const r=await create();
    assert.equal(r.status,201);
    return '/api/fitting/'+(await r.json()).id;
  };
  const staged=await allocate();
  const second=await allocate();
  for (let i=0;i<5;i++) await allocate();
  assert.equal((await create()).status,429);
  time+=16000;
  const put=path=>http(path+'/images','POST',{'X-Input':'model','Content-Type':'image/png'},layer([1,1,1,255],0));
  assert.equal((await put(staged)).status,201);
  await allocate();
  assert.equal((await add('model',layer([1,1,1,255],0))).status,404);
  assert.equal((await put(second)).status,201);
  assert.equal((await put(staged)).status,409);
  time+=300001;
  for (let i=0;i<8;i++) await allocate();
  assert.equal((await put(root)).status,404);
});

test('a pending job remains protected between polls when all slots are occupied',async t=>{
  let time=Date.now();
  const {http,start,inputs}=await lab(t,{now:()=>time});
  const job=await (await start(await inputs())).json();
  time+=70000;
  const create=()=>http('/api/fitting','POST',{'X-Hemline-Consent':'synthetic'});
  for (let i=0;i<7;i++) assert.equal((await create()).status,201);
  assert.equal((await create()).status,429);
  assert.equal((await http(job.pollUrl)).status,200);
});
