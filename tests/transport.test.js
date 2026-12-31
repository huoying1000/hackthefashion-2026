'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {setTimeout:delay} = require('node:timers/promises');
const path = require('node:path');
const {createServer, HOST} = require('../server');
const {createTransport, configPath, readServerKey} = require('../api/transport');
const {UPLOAD, CREATE, ORIGIN, uploadImage, clothsyPreview} = require('../api/clothsy');
const {encode,decode,cleanJpeg} = require('../api/layers');

// All provider calls terminate here. The only socket is the loopback HTTP client.
// Synthetic test value generated at runtime for the in-memory provider only.
const fixture = `fictional-test-only-${process.pid}`;
const consent = {'X-Hemline-Consent':'clothsy-once'};
const base = '/api/fitting';
const png = encode(Buffer.alloc(560*820*4, 191));
const expiresAt=new Date(Date.now()+86400000).toISOString();
async function local(t, respond, enabled=true, key=async()=>fixture) {
  const calls=[];
  let reads=0;
  const server=createServer({enableClothsy:enabled, transportOptions:{
    readKey:async()=>{reads++;return key();},
    fetchImpl:async(url,init)=>{calls.push({url,...init});return respond(url,init,calls.length);}
  }});
  server.listen(0,HOST);
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections();});
  const origin='http://'+HOST+':'+server.address().port;
  const http=(route,method='GET',headers={},body)=>{
    assert.ok(route.startsWith('/api/'));
    return fetch(origin+route,{method,headers:{Origin:origin,...headers},body,redirect:'error'});
  };
  const session=()=>http(base,'POST',consent);
  async function prepare(jpeg) {
    const first=await session();
    assert.equal(first.status,201);
    const lab=await first.json();
    assert.equal(lab.mode,'clothsy');
    const root=base+'/'+lab.id;
    async function add(role,source='file',data=png) {
      return http(root+'/images','POST',{'Content-Type':data===jpeg?'image/jpeg':'image/png','X-Input':role,'X-Input-Source':source},data);
    }
    assert.equal((await add('model','sample')).status,403);
    assert.equal((await add('model','file',Buffer.from('bad'))).status,422);
    const model=await add('model','file',jpeg);
    const garment=await add('garment','file',jpeg);
    assert.equal(model.status,201);
    assert.equal(garment.status,201);
    const pair={personImageId:(await model.json()).id,garmentImageId:(await garment.json()).id,consent:true};
    const start=(headers=consent,body=pair)=>http(root+'/tryons','POST',{
      'Idempotency-Key':'local-request-1','Content-Type':'application/json',...headers},JSON.stringify(body));
    return {root,start,pair};
  }
  return {calls,http,session,prepare,reads:()=>reads};
}

test('live JPEG staging strips metadata and rejects invalid dimensions, extra streams and trailing bytes',async t=>{
  // Structural marker fixture. Browser decoding is exercised with real image files separately.
  const marker=(id,...bytes)=>[255,id,0,bytes.length+2,...bytes];
  const jpeg=(size=832,scan=[22,255,0,55])=>Buffer.from([255,216,
    ...marker(225,1,2,3),...marker(254,4,5,6),...marker(219,0,...Array(64).fill(5)),
    ...marker(192,8,4,224,size>>8,size&255,3,1,34,0,2,17,0,3,17,0),
    ...marker(196,0,1,...Array(16).fill(0)),...marker(218,3,1,0,2,0,3,0,0,63,0),...scan,255,217]);
  const source=jpeg();
  for (const bad of [jpeg(127),jpeg(1601),jpeg(832,[255,216]),source.subarray(0,-1),Buffer.concat([source,source])]) {
    assert.throws(()=>cleanJpeg(bad),{status:422});
  }
  const lab=await local(t,async(url,init,n)=>n<=2?Response.json({id:'img_'+n,expiresAt},{status:201}):
    Response.json({code:'IMAGE_REJECTED',error:'private detail'},{status:422}));
  const {start}=await lab.prepare(source);
  const rejected=await start();
  assert.equal(rejected.status,422);
  assert.equal((await rejected.json()).error,'422 · Choose different, clear images before sending again.');
  assert.equal(lab.calls.length,3);
  for (const request of lab.calls.slice(0,2)) {
    const f=request.body.get('file');
    assert.equal(f.type,'image/jpeg');
    assert.deepEqual(Buffer.from(await f.arrayBuffer()),Buffer.concat([source.subarray(0,2),source.subarray(16)]));
  }
});

test('configuration resolves only the intended root and uses a virtual file system',async()=>{
  const tree=path.resolve('hackthefashion');
  const project=path.join(tree,'project');
  assert.equal(configPath(project,false),path.join(tree,'.env'));
  assert.equal(configPath(project,true),path.join(tree,'.env'));
  const separate=path.resolve('separate');
  assert.throws(()=>configPath(separate,false),{status:503});
  assert.equal(configPath(separate,true),path.join(separate,'.env'));
  const virtualEnv = `CLOTHSY_API_KEY=${fixture}\n`;
  const files={lstat:async()=>({isFile:()=>true,size:Buffer.byteLength(virtualEnv)}),readFile:async()=>virtualEnv};
  assert.equal(await readServerKey(true,files),fixture);
  files.readFile=async()=> 'OTHER=test';
  await assert.rejects(readServerKey(true,files),{status:503});
  files.lstat=async()=>({isFile:()=>false});
  await assert.rejects(readServerKey(true,files),{status:503});
});

test('default and startup do not read credentials or reach a provider',async t=>{
  const lab=await local(t,()=>assert.fail(),false);
  assert.deepEqual(await (await lab.http(base+'/config')).json(),{liveEnabled:false});
  assert.equal((await lab.session()).status,403);
  assert.equal(lab.reads(),0);
  assert.equal(lab.calls.length,0);
});

test('two files, one approval, multipart, create once, bounded polls, private result and delete',async t=>{
  const id='private_job';
  const resultUrl=ORIGIN+'/i/private?signature=test';
  const lab=await local(t,async(url,init,n)=>{
    if (n<=2) return Response.json({id:'img_private_'+n,expiresAt},{status:201});
    if (n===3) return Response.json({id,status:'pending',pollUrl:'https://ignored.invalid/'},{status:202});
    if (n===4) return Response.json({id,status:'pending'});
    if (n===5) return Response.json({id,status:'success',resultUrl});
    return new Response(png,{headers:{'Content-Type':'image/png'}});
  });
  const {http,calls}=lab;
  assert.deepEqual(await (await http(base+'/config')).json(),{liveEnabled:true});
  assert.equal((await http(base,'POST',{...consent,Origin:'null'})).status,403);
  const {root,start,pair}=await lab.prepare();
  assert.equal((await start({})).status,403);
  assert.equal((await start(consent,{...pair,consent:false})).status,403);
  assert.equal((await start({...consent,'X-Simulate-Failure':'once'})).status,403);
  assert.equal((await start(consent,{...pair,personImageId:'mannequin'})).status,409);
  assert.equal(lab.reads(),0);
  assert.equal(calls.length,0);
  const created=await start();
  assert.equal(created.status,202);
  assert.equal(created.headers.get('x-hemline-tryon-sent'),'1');
  const job=await created.json();
  assert.deepEqual(job.uploadExpiresAt,{model:expiresAt,garment:expiresAt});
  assert.doesNotMatch(JSON.stringify(job),/private|signature|https/);
  assert.equal((await (await start()).json()).id,job.id);
  assert.equal((await start({...consent,'Idempotency-Key':'another-ticket'})).status,409);
  assert.equal(calls.length,3);
  for (const [i,call] of calls.slice(0,2).entries()) {
    const form=await new Request(call.url,call).formData();
    assert.deepEqual([...form.keys()],['file']);
    const file=form.get('file');
    assert.equal(file.name,i?'garment.png':'person.png');
    assert.equal(file.type,'image/png');
    assert.equal(decode(Buffer.from(await file.arrayBuffer()))[0],191);
  }
  assert.deepEqual(JSON.parse(calls[2].body),{personImageId:'img_private_1',garmentImageId:'img_private_2',consent:true});
  assert.equal(calls[2].headers.get('Idempotency-Key'),job.id);
  for (let i=0;i<2;i++) assert.equal((await (await http(job.pollUrl)).json()).status,'pending');
  assert.equal(calls.length,4);
  await delay(2450);
  const status=await (await http(job.pollUrl)).json();
  assert.equal(status.status,'success');
  assert.doesNotMatch(JSON.stringify(status),/private|signature|https/);
  assert.deepEqual(calls.map(c=>c.url),[UPLOAD,UPLOAD,CREATE,CREATE+'/'+id,CREATE+'/'+id,resultUrl]);
  assert.deepEqual(calls.map(c=>c.method),['POST','POST','POST','GET','GET','GET']);
  assert.ok(calls.every(c=>c.redirect==='error' && c.credentials==='omit'));
  assert.ok(calls.slice(0,-1).every(c=>c.headers.get('Authorization')==='Bearer '+fixture));
  assert.equal(calls.at(-1).headers.has('Authorization'),false);
  assert.equal(lab.reads(),1);
  const result=await http(status.resultUrl);
  assert.equal(result.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),png);
  assert.equal((await http(root,'DELETE')).status,204);
  assert.equal((await http(status.resultUrl)).status,404);
});

test('missing credential or rejected upload consumes the attempt and never auto-retries',async t=>{
  for (const configured of [false,true]) {
    const lab=await local(t,()=>new Response('private detail',{status:429}),true,async()=>configured?fixture:'');
    const {start}=await lab.prepare();
    const res=await start();
    assert.equal(res.status,configured?429:503);
    assert.equal(res.headers.has('x-hemline-tryon-sent'),false);
    assert.doesNotMatch(await res.text(),/private|fictional/);
    assert.equal((await start()).status,404);
    assert.equal(lab.calls.length,configured?1:0);
  }
});

test('delete during upload prevents a late response from starting a second upload or job',async t=>{
  const started=Promise.withResolvers();
  const release=Promise.withResolvers();
  const lab=await local(t,async()=>{
    started.resolve();
    await release.promise;
    return Response.json({id:'img_late',expiresAt},{status:201});
  });
  const {root,start}=await lab.prepare();
  const pending=start();
  await started.promise;
  assert.equal((await lab.http(root,'DELETE')).status,204);
  release.resolve();
  assert.equal((await pending).status,404);
  assert.equal(lab.calls.length,1);
});

test('upload contract requires 201, img_ id and a future expiry, with no alias or fallback',async()=>{
  const signal=new AbortController().signal;
  const ok={id:'img_fixture',expiresAt};
  for (const [status,data] of [[200,ok],[201,{imageId:ok.id,expiresAt}],[201,{id:'bad',expiresAt}],
    [201,{id:ok.id}],[201,{...ok,expiresAt:'invalid'}],[201,{...ok,expiresAt:'2000-01-01T00:00:00Z'}]]) {
    await assert.rejects(uploadImage(png,'person',{signal,send:async()=>Response.json(data,{status})}),{status:502});
  }
});

test('size and format are checked before sending either file',async()=>{
  let calls=0;
  const context={signal:new AbortController().signal,send:async(url,{body})=>{
    calls++;
    assert.equal(url,UPLOAD);
    assert.equal(body.get('file').size,4000000);
    return Response.json({id:'img_limit',expiresAt},{status:201});
  }};
  for (const garment of [Buffer.alloc(0),Buffer.alloc(4000001),Buffer.from('GIF89a')]) {
    await assert.rejects(clothsyPreview({model:png,garment,consent:true},context),
      {status:garment.length===6?415:413});
  }
  assert.equal(calls,0);
  const max=Buffer.alloc(4000000);
  png.copy(max);
  await uploadImage(max,'person',context);
  assert.equal(calls,1);
});

test('fixed origin and routes reject untrusted targets before loading any key',async()=>{
  let reads=0;
  const send=createTransport({readKey:()=>{reads++;return fixture;},fetchImpl:()=>assert.fail()});
  const withUser=new URL('/i/a',ORIGIN);
  withUser.username='fixture';
  for (const url of ['https://invalid.invalid/i/x',ORIGIN+'/other',CREATE+'/job?x=1',CREATE+'/../bad',
    ORIGIN+'/i/',ORIGIN+'/i/../i/x',ORIGIN+'/i/%2Ffoo',ORIGIN+'/i/x#ref',
    withUser.href,ORIGIN+'.invalid/i/x']) {
    await assert.rejects(send(url,{method:'GET',signal:new AbortController().signal}),{status:502});
  }
  assert.equal(reads,0);
});
