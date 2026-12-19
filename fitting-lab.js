'use strict';
const $ = id => document.getElementById(id);
const local = location.protocol === 'http:' && location.hostname === '127.0.0.1';
const roles = ['model','garment'];
const layers = {model:null,garment:null};
const sequence = {model:0,garment:0};
const loading = new Set();
const pendingDeletes = new Set();
const deleting = new Map();
const base = '/api/fitting';
const width=560, height=820;
let current=null;
let resultUrl=null;
let active=true;
let live=false;
let enabled=false;
let externalAttempted=false;
const agreements=[...document.querySelectorAll('[data-agree]')];
const remote=$('mode-live').querySelector('input');
const simulation=$('mode-mock').querySelector('input');
const intro=document.querySelector('.title p');
const original={intro:intro.textContent,footer:$('footer').textContent,hint:$('hint').cloneNode(true)};
const runLabel=()=>live?'Send to Clothsy →':'Run fitting →';
const approved=()=>live ? enabled && agreements.every(el=>el.checked) : $('consent').checked;
function forgetConsent() {
  $('consent').checked=false;
  for (const el of agreements) el.checked=false;
}
function switchMode(useLive) {
  if (!active || current?.busy || (useLive && !enabled)) return;
  live=useLive;
  document.body.classList.toggle('live',live);
  simulation.checked=!live;
  remote.checked=live;
  roles.forEach(role=>{sequence[role]++;release(role);});
  loading.clear();
  $('activity').open=$('adjust').open=false;
  $('fail').checked=$('white').checked=false;
  notice();
  for (const el of document.querySelectorAll('.rack,#samples,#adjust,.test,#mock-consent')) el.hidden=live;
  $('live-consent').hidden=!live;
  $('badge').textContent=live?'Clothsy · External':'Local simulation';
  $('stamp').textContent=live?'Clothsy · AI preview':'Simulated overlay';
  $('result').alt=live?'AI try-on returned by Clothsy':'Simulated local overlay of the garment and mannequin';
  intro.textContent=live?'Choose two files. Review the exact previews before sending them to Clothsy.':original.intro;
  if (live) $('hint').textContent='Authorized adult and garment only. No mannequins. PNG or JPEG · 4 MB each · 128–4096 px per side · up to 12 MP. Sent as 560 × 820 PNGs.';
  else $('hint').replaceChildren(...original.hint.cloneNode(true).childNodes);
  $('footer').textContent=live?'Clothsy processes images externally. Local jobs expire after five minutes. A generated preview cannot predict fit.':original.footer;
  $('mode-status').textContent=live?'External mode selected. Choose two new files.':'Local simulation selected.';
  resetResult();
  controls();
  if (!live) samples();
}
async function configure() {
  try {
    const res=await fetch(base+'/config',{mode:'same-origin',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(4000)});
    enabled=res.ok && (await res.json()).liveEnabled===true;
  } catch { enabled=false; }
  $('live-note').textContent=enabled?'External processing · May cost credits.':'Off on this server. No external transfers.';
  controls();
}

function notice(message='') {
  $('notice').textContent=message;
  $('notice').hidden=!message;
}
function log(message) {
  const line=document.createElement('li');
  line.textContent=message;
  $('events').append(line);
}
function availability(role,expiresAt,simulated) {
  const until=new Date(expiresAt).toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short'});
  log((simulated?'Simulated ':'Clothsy ')+'POST images · 201 · '+role+' · 24h availability ends '+until+' (local time)');
}
function stage(index,title,text) {
  $('state').textContent=title;
  $('status').textContent=text;
  document.querySelectorAll('.track li').forEach((li,i)=>{
    li.className=i<index?'done':i===index?'active':'';
    if (index===i) li.setAttribute('aria-current','step');
    else li.removeAttribute('aria-current');
  });
}
function placeholder(head='Your pair is waiting',text='Confirm permission and run a fitting to see the two layers together.') {
  $('standby-heading').textContent=head;
  $('standby-copy').textContent=text;
  $('standby').hidden=false;
  $('result').hidden=true;
  $('result').removeAttribute('src');
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl=null;
}
function controls() {
  const busy=Boolean(current?.busy);
  const prepared=!loading.size && roles.every(role=>layers[role] && (!live || !layers[role].sample));
  simulation.disabled=busy;
  remote.disabled=busy || !enabled;
  for (const el of document.querySelectorAll('.choose,[data-coat],#samples,#size,#shift,#white,#fail')) {
    el.disabled=busy;
  }
  $('consent').disabled=live || busy || !prepared;
  for (const el of agreements) el.disabled=!live || busy || !prepared;
  $('run').disabled=busy || !prepared || !approved();
  $('run').hidden=busy;
  $('cancel').hidden=!busy;
  for (const button of document.querySelectorAll('[data-coat]')) {
    button.setAttribute('aria-pressed',String(layers.garment?.sample===button.dataset.coat));
  }
}
function removeSession(id) {
  if (!id) return Promise.resolve(true);
  if (deleting.has(id)) return deleting.get(id);
  pendingDeletes.add(id);
  const attempt=fetch(base+'/'+id,{method:'DELETE',mode:'same-origin',redirect:'error',
    credentials:'omit',keepalive:true,signal:AbortSignal.timeout(4000)})
    .then(response=>{
      if (response.status===204) pendingDeletes.delete(id);
      return response.status===204;
    }).catch(()=>false).finally(()=>deleting.delete(id));
  deleting.set(id,attempt);
  return attempt;
}
function retire() {
  const job=current;
  current=null;
  if (!job) return;
  clearTimeout(job.expire);
  job.controller.abort();
  removeSession(job.id);
}
function resetResult() {
  retire();
  placeholder();
  $('events').replaceChildren();
  $('run').textContent=runLabel();
  forgetConsent();
  if (live) placeholder('Review both images','Nothing is sent until you confirm and select Send to Clothsy.');
  stage(-1,'Ready to start','Nothing sent. Input previews stay in this tab until you run.');
}
function release(role) {
  const layer=layers[role];
  const area=$(role);
  if (layer) {
    URL.revokeObjectURL(layer.url);
    layer.image.close?.();
    if (layer.image instanceof HTMLImageElement) layer.image.removeAttribute('src');
  }
  layers[role]=null;
  area.querySelector('input').value='';
  area.querySelector('img').removeAttribute('src');
  area.querySelector('img').hidden=true;
  area.querySelector('.placeholder').hidden=false;
  $(role+'-info').textContent='No image';
}

// Inspect headers before decoding large files. The browser decoder remains the
// authority on whether the selected bytes represent a complete, usable image.
async function dimensions(file) {
  if (!file.size || file.size>4000000) throw new Error('Choose a non-empty file up to 4 MB.');
  const data=new DataView(await file.arrayBuffer());
  const n=data.byteLength;
  let w=0,h=0;
  if (n>=33 && file.type==='image/png' && data.getUint32(0)===0x89504e47 &&
      data.getUint32(4)===0x0d0a1a0a && data.getUint32(12)===0x49484452) {
    w=data.getUint32(16);h=data.getUint32(20);
  } else if (n>=4 && file.type==='image/jpeg' && data.getUint16(0)===0xffd8) {
    let i=2;
    while (i+9<n && data.getUint8(i)===255) {
      while (i<n && data.getUint8(i)===255) i++;
      if (i+8>=n) break;
      const marker=data.getUint8(i++),len=data.getUint16(i);
      if (len<2 || i+len>n || marker===0xda) break;
      if ([0xc0,0xc1,0xc2].includes(marker)) {h=data.getUint16(i+3);w=data.getUint16(i+5);break;}
      i+=len;
    }
  }
  if (!w || !h) throw new Error('Choose a valid PNG or JPEG image.');
  if (Math.min(w,h)<128 || Math.max(w,h)>4096 || w*h>12000000) {
    throw new Error('Each side must be 128–4096 pixels, up to 12 megapixels.');
  }
  return w+' × '+h;
}
function raster(role,image,sample) {
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d');
  const garment=role==='garment' && !live;
  const scale=garment ? Number($('size').value)/100 : 1;
  const offset=garment ? Number($('shift').value)/100 : 0;
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
  const ratio=Math.min(width/w,height/h)*scale*(garment&&!sample ? .72 : 1);
  const top=garment && !sample ? height*.11 : (height-h*ratio)/2;
  ctx.drawImage(image,(width-w*ratio)/2,top+height*offset,w*ratio,h*ratio);
  if (garment && $('white').checked) {
    const pixels=ctx.getImageData(0,0,width,height);
    for (let i=0;i<pixels.data.length;i+=4) {
      if (Math.min(pixels.data[i],pixels.data[i+1],pixels.data[i+2])>=245) pixels.data[i+3]=0;
    }
    ctx.putImageData(pixels,0,0);
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if (blob) resolve(blob);
    else reject(new Error('Could not prepare this image.'));
  },'image/png'));
}
async function updateLayer(role,file=null,sample='') {
  if (!active || current?.busy || (live && sample)) return;
  const ticket=++sequence[role];
  const latest=()=>active && ticket===sequence[role];
  resetResult();
  notice();
  loading.add(role);
  controls();
  let image;
  if (layers[role]) layers[role].adjusting=false;
  try {
    let name;
    if (sample) {
      image=new Image(width,height);
      image.src=base+'/samples/'+sample;
      await image.decode();
      name=role==='model'?'Linen form':document.querySelector('[data-coat="'+sample+'"]').textContent;
    } else {
      name=await dimensions(file);
      if (!latest()) return;
      image=await createImageBitmap(file);
    }
    if (!latest()) return;
    if (role==='garment') {
      $('size').value=100;
      $('shift').value=0;
      $('white').checked=file?.type==='image/jpeg';
      labels();
    }
    const blob=await raster(role,image,sample);
    if (!latest()) return;
    release(role);
    layers[role]={image,sample,blob,url:URL.createObjectURL(blob)};
    const preview=$(role).querySelector('img');
    preview.src=layers[role].url;
    preview.hidden=false;
    preview.alt=role+' · '+name;
    $(role).querySelector('.placeholder').hidden=true;
    $(role+'-info').textContent=name;
  } catch (e) {
    if (latest()) {
      release(role);
      notice((role==='model'?'Model: ':'Garment: ')+(e instanceof DOMException?'This image could not be decoded. Choose another.':e.message));
    }
  } finally {
    if (image && layers[role]?.image!==image) image.close?.();
    if (latest()) { loading.delete(role);controls(); }
  }
}
function labels() {
  $('size-label').textContent=$('size').value+'%';
  $('shift-label').textContent=$('shift').value+'%';
}
async function adjust() {
  if (live) return;
  labels();
  const layer=layers.garment;
  if (!layer || current?.busy || (loading.has('garment') && !layer.adjusting)) return;
  resetResult();
  const ticket=++sequence.garment;
  loading.add('garment');
  layer.adjusting=true;
  controls();
  try {
    const blob=await raster('garment',layer.image,layer.sample);
    if (ticket!==sequence.garment) return;
    URL.revokeObjectURL(layer.url);
    layer.blob=blob;
    layer.url=URL.createObjectURL(blob);
    $('garment').querySelector('img').src=layer.url;
  } catch { if (ticket===sequence.garment) notice('Could not adjust this layer.'); }
  finally {
    if (ticket===sequence.garment) { layer.adjusting=false;loading.delete('garment');controls(); }
  }
}

async function request(path,job,init={},image=false) {
  if (!local || !path.startsWith(base+'/') && path!==base) throw new Error('Local service required.');
  const response=await fetch(path,{...init,mode:'same-origin',redirect:'error',credentials:'omit',
    signal:AbortSignal.any([job.controller.signal,AbortSignal.timeout(job.live ? (init.method==='POST'?60000:25000) : 10000)])});
  if (!response.ok) {
    const body=await response.json().catch(()=>({}));
    throw new Error(body.error||'Local request failed. Retry.');
  }
  return image ? response.blob() : response.json();
}
function pause(signal) {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const id=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},live?2500:2000);
    function stop() {clearTimeout(id);reject(signal.reason);}
    signal.addEventListener('abort',stop,{once:true});
  });
}
async function run() {
  if (!local || !active || current?.busy || !approved() || loading.size ||
      !roles.every(role=>layers[role] && (!live || !layers[role].sample))) return;
  retire();
  const job={controller:new AbortController(),busy:true,id:null,live};
  if (live) forgetConsent();
  current=job;
  const check=()=>job.controller.signal.throwIfAborted();
  const fail=$('fail').checked;
  $('fail').checked=false;
  notice();
  placeholder('Preparing both layers','The images are processed on this computer.');
  $('events').replaceChildren();
  stage(0,'Preparing','Sending the two prepared layers to the loopback service.');
  controls();
  $('cancel').focus({preventScroll:true});
  if (innerWidth<900) $('cancel').scrollIntoView({block:'start'});
  try {
    const consent={'X-Hemline-Consent':job.live?'clothsy-once':'synthetic'};
    const localJob=await request(base,job,{method:'POST',headers:consent});
    job.id=localJob.id;
    if (localJob.mode!==(job.live?'clothsy':'mock')) throw new Error('Mode mismatch. Nothing sent to Clothsy.');
    check();
    const path=base+'/'+job.id;
    const body={consent:true};
    for (const role of roles) {
      const headers={'X-Input':role};
      if (job.live) headers['X-Input-Source']='file';
      const image=await request(path+'/images',job,{method:'POST',headers,body:layers[role].blob});
      check();
      body[role==='model'?'personImageId':'garmentImageId']=image.id;
      if (job.live) log(role+' staged locally');
      else availability(role,image.expiresAt,true);
    }
    stage(1,'Creating',job.live?'Sending both images to Clothsy for one try-on.':'Both images accepted. Starting one simulated fitting.');
    if (job.live) {
      externalAttempted=true;
      placeholder('Sending to Clothsy','Stopping here cannot recall images that have already been sent.');
    }
    const created=await request(path+'/tryons',job,{method:'POST',headers:{
      'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID(),
      ...(job.live?consent:{'X-Simulate-Failure':fail?'once':'off'})},body:JSON.stringify(body)});
    check();
    if (job.live) for (const role of roles) availability(role,created.uploadExpiresAt[role],false);
    log('POST tryons · 202 · pending');
    if (job.live) placeholder('Waiting for Clothsy','You can stop waiting locally. Clothsy may still finish the job.');
    else placeholder('Fitting the layers…','No external connection. You can cancel at any time.');
    stage(2,'In progress',job.live?'Clothsy accepted the job. Checking every 2.5 seconds.':'Job created. Checking its status every two seconds.');
    for (let i=1;i<=(job.live?36:8);i++) {
      await pause(job.controller.signal);
      const poll=await request(created.pollUrl,job);
      check();
      log('GET tryons · poll '+i+' · '+poll.status);
      if (poll.status==='failed') throw new Error(poll.message);
      if (poll.status==='pending') {
        stage(2,'In progress','Poll '+i+(job.live?' · Waiting for Clothsy.':' · Still processing locally.'));
        continue;
      }
      if (poll.status!=='success') throw new Error('Unexpected job state.');
      const blob=await request(poll.resultUrl,job,{},true);
      check();
      resultUrl=URL.createObjectURL(blob);
      $('result').src=resultUrl;
      await $('result').decode();
      check();
      $('result').hidden=false;
      $('standby').hidden=true;
      stage(4,'Complete',job.live?'Clothsy returned an AI preview. This does not predict size or fit.':'Two layers combined locally. The 24-hour upload receipts are simulated. No files left this device.');
      log('GET result · '+blob.type+' ready');
      $('run').textContent=job.live?runLabel():'Run again →';
      job.expire=setTimeout(()=>{
        if (current!==job) return;
        retire();
        placeholder('Preview expired',job.live?'Confirm a new request to try again.':'Run again to create a new local fitting.');
        stage(-1,'Expired','Temporary server data expired. Local input previews are still available.');
      },Math.max(0,localJob.expiresAt-Date.now()));
      return;
    }
    throw new Error('Fitting timed out. Please retry.');
  } catch (e) {
    removeSession(job.id);
    if (current!==job) return;
    const message=(e instanceof TypeError?'Local service unavailable.':e.message)+
      (job.live?' Check usage before authorizing another run.':'');
    placeholder('Fitting interrupted','The two input previews are still here.');
    stage(-1,'Failed',message);
    notice(message);
    $('run').textContent=job.live?runLabel():'Retry fitting →';
  } finally {
    if (current===job) {
      job.busy=false;
      const restore=document.activeElement===$('cancel');
      controls();
      if (restore) (job.live?agreements[0]:$('run')).focus({preventScroll:true});
    }
  }
}

function cancel() {
  retire();
  if (live) forgetConsent();
  placeholder(live?'Stopped locally':'Fitting cancelled',live?'Clothsy may still process the images and charge credits.':'Retry with these images or change either one.');
  stage(-1,'Cancelled','No result will appear. The input previews are still in this tab.');
  log('Cancelled · local cleanup requested');
  $('run').textContent=live?runLabel():'Retry fitting →';
  controls();
  (live?agreements[0]:$('run')).focus({preventScroll:true});
}
async function clearAll() {
  if (!active) return;
  active=false;
  retire();
  placeholder();
  roles.forEach(role=>{sequence[role]++;release(role);});
  loading.clear();
  $('events').replaceChildren();
  $('activity').open=$('adjust').open=false;
  forgetConsent();
  $('fail').checked=$('white').checked=false;
  $('work').hidden=$('delete').hidden=true;
  $('empty').hidden=false;
  $('restart').disabled=true;
  $('empty-title').textContent='Fitting cleared';
  $('empty-title').focus();
  $('empty-info').textContent='Removing temporary data…';
  await Promise.all([...pendingDeletes].map(removeSession));
  $('empty-info').textContent=pendingDeletes.size
    ? 'This tab was cleared. Server removal could not be confirmed. Jobs expire after five minutes.'
    : 'Input previews, temporary jobs and results cleared. The original files on your device are unchanged.';
  $('empty-info').textContent+=externalAttempted
    ? ' This cannot remove files already sent to Clothsy. Uploads have a 24-hour availability window. Expiry does not confirm deletion.'
    : ' No images were sent to Clothsy. Simulated upload times do not extend local storage.';
  $('restart').disabled=false;
}
function samples() {
  $('fail').checked=false;
  updateLayer('model',null,'model');
  updateLayer('garment',null,'trench');
}
for (const role of roles) {
  const input=$(role).querySelector('input');
  $(role).querySelector('button').onclick=()=>input.click();
  input.onchange=()=>{
    const file=input.files[0];
    input.value='';
    if (file) updateLayer(role,file);
  };
}
document.querySelectorAll('[data-coat]').forEach(b=>b.onclick=()=>updateLayer('garment',null,b.dataset.coat));
for (const id of ['size','shift','white']) $(id).oninput=adjust;
$('run').onclick=run;
$('cancel').onclick=cancel;
$('samples').onclick=samples;
$('delete').onclick=clearAll;
$('restart').onclick=()=>{
  active=true;
  $('empty').hidden=true;
  $('work').hidden=$('delete').hidden=false;
  switchMode(false);
  $('samples').focus();
};
$('consent').onchange=()=>{
  if (!$('consent').checked && current) resetResult();
  controls();
};
window.addEventListener('pagehide',()=>{if(local) clearAll();});
for (const el of agreements) el.onchange=controls;
simulation.onchange=()=>switchMode(false);
remote.onchange=()=>switchMode(true);
if (local) { switchMode(false); configure(); }
else {
  $('work').hidden=$('delete').hidden=$('restart').hidden=true;
  $('empty').hidden=false;
  $('empty-title').textContent='Start the local fitting lab';
  $('empty-info').textContent='Run node project/server.js and open http://127.0.0.1:3000/fitting-lab.html';
}
