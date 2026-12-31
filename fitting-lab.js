'use strict';
const $ = id => document.getElementById(id);
const local = location.protocol === 'http:' && location.hostname === '127.0.0.1';
// One model and two garments. Side A pairs the model with "garment", side B with "garmentB".
const roles = ['model','garment','garmentB'];
const SIDES = ['A','B'];
const garmentOf = side => side==='A' ? 'garment' : 'garmentB';
const layers = {model:null,garment:null,garmentB:null};
const sequence = {model:0,garment:0,garmentB:0};
const loading = new Set();
const pendingDeletes = new Set();
const deleting = new Map();
const base = '/api/fitting';
const width=560, height=820;
const blank = () => ({job:null,phase:'idle',step:-1,url:null,head:'',copy:'',pill:'Idle'});
const sides = {A:blank(),B:blank()};
let view='both';
let active=true;
let live=false;
let enabled=false;
let externalAttempted=false;
let liveAttempts=0;
let garmentNumber=0;
let kept=null,reason='',decisionTime='',revision=0;
const comparable=()=>SIDES.every(side=>sides[side].phase==='ready') && !loading.size;
function countDispatch(response,job) {
  if (!job.live || job.counted || response.headers.get('X-Hemline-Tryon-Sent')!=='1') return;
  job.counted=true;
  const count=++liveAttempts;
  $('usage').textContent=count+' live try-on'+(count===1?'':'s')+' sent this page';
}
const agreements=[...document.querySelectorAll('[data-agree]')];
const remote=$('mode-live').querySelector('input');
const simulation=$('mode-mock').querySelector('input');
const intro=document.querySelector('.title p');
const original={intro:intro.textContent,footer:$('footer').textContent,hint:$('hint').cloneNode(true)};
const panel = side => document.querySelector('.side[data-side="'+side+'"]');
const busy = () => SIDES.some(side=>sides[side].job?.busy);
const approved=()=>live ? enabled && agreements.every(el=>el.checked) : $('consent').checked;
const prepared=(list=SIDES)=>!loading.size && ['model',...list.map(garmentOf)].every(role=>layers[role] && (!live || !layers[role].sample));
function forgetConsent() {
  $('consent').checked=false;
  for (const el of agreements) el.checked=false;
}
function switchMode(useLive) {
  if (!active || busy() || (useLive && !enabled)) return;
  live=useLive;
  document.body.classList.toggle('live',live);
  simulation.checked=!live;
  remote.checked=live;
  retireAll('mode changed');
  roles.forEach(role=>{sequence[role]++;release(role);});
  loading.clear();
  $('activity').open=$('adjust').open=$('reuse').open=false;
  $('reuse').hidden=!live;
  $('fail').value='';
  $('white').checked=false;
  notice();
  for (const el of document.querySelectorAll('#racks,#samples,#adjust,.test,#mock-consent')) el.hidden=live;
  $('live-consent').hidden=!live;
  $('badge').textContent=live?'Live Clothsy · External':'Simulated · Local only';
  $('stamp').textContent=live?'Live Clothsy · AI preview':'Simulated overlay';
  intro.textContent=live?'Choose one person image and two garment files. Review them before sending anything to Clothsy.':original.intro;
  if (live) $('hint').textContent='Authorized adult and garments only. No mannequins. PNG or JPEG · 4 MB each · 128–4096 px per side · up to 12 MP. Sent as JPEGs up to 1600 px.';
  else $('hint').replaceChildren(...original.hint.cloneNode(true).childNodes);
  $('footer').textContent=live?'Clothsy processes images externally. Local jobs expire after five minutes. A generated preview cannot predict fit.':original.footer;
  $('mode-status').textContent=live?'External mode selected. Choose three new files.':'Local simulation selected.';
  resetAll();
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
function availability(side,role,expiresAt,simulated) {
  const until=new Date(expiresAt).toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short'});
  log(side+' · '+(simulated?'Simulated ':'Clothsy ')+'POST images · 201 · '+role+' · 24h availability ends '+until+' (local time)');
}
function coatName(role) {
  return layers[role]?.label || (role==='garment'?'Garment A':'Garment B');
}

function clearReceipt() {
  revision++;
  $('manual').hidden=true;
  $('manual').value='';
  $('copy-status').textContent='';
}
function resetDecision() {
  kept=null;
  reason=decisionTime='';
  $('lines').checked=false;
  $('height').value=65;
  clearReceipt();
}
function decision() {
  const ready=comparable();
  $('decision').hidden=!ready;
  $('align').hidden=$('guide').hidden=!ready || !$('lines').checked;
  $('guide').style.top=$('height').value+'%';
  for (const b of document.querySelectorAll('[data-keep]')) {
    b.setAttribute('aria-pressed',String(kept===b.dataset.keep));
  }
  for (const b of document.querySelectorAll('[data-reason]')) {
    b.disabled=!kept;
    b.setAttribute('aria-pressed',String(reason===b.textContent));
  }
  $('choice').textContent=kept?'Keep '+kept+' · '+coatName(garmentOf(kept))+' · '+(reason||'Pick a reason'):
    'Choose a garment and one reason. Only plain text is copied.';
  $('copy').disabled=!ready || !kept || !reason;
}
function changeDecision() {
  clearReceipt();
  decisionTime=new Date().toISOString();
  decision();
}
function showInput(role) {
  const layer=layers[role],preview=$(role).querySelector('img');
  preview.src=layer.url;
  preview.hidden=false;
  preview.alt=(role==='model'?'Model':role==='garment'?'Garment A':'Garment B')+' · '+layer.name;
  $(role).querySelector('.placeholder').hidden=true;
  $(role+'-info').textContent=layer.label===layer.name?layer.name:layer.label+' · '+layer.name;
}
function swap() {
  if (!comparable() || busy()) return;
  [sides.A,sides.B]=[sides.B,sides.A];
  [layers.garment,layers.garmentB]=[layers.garmentB,layers.garment];
  for (const side of SIDES) {
    sides[side].job.side=side;
    showInput(garmentOf(side));
  }
  if (kept) kept=kept==='A'?'B':'A';
  clearReceipt();
  forgetConsent();
  paint();
  $('status').textContent='Swapped. A: '+coatName('garment')+' · B: '+coatName('garmentB')+'. No new requests.';
}
async function copyDecision() {
  if (!comparable() || !kept || !reason) return;
  const other=kept==='A'?'B':'A';
  const text=['Hemline · Decision Receipt','Kept: '+kept+' · '+coatName(garmentOf(kept)),
    'Compared: '+other+' · '+coatName(garmentOf(other)),'Reason: '+reason,
    'Mode: '+(live?'Live Clothsy':'Local simulation')+
      (sides.A.saved?' + saved A':sides.B.saved?' + saved B':''),'Decided: '+decisionTime].join('\n');
  const version=revision;
  $('manual').value=text;
  $('manual').hidden=false;
  try {
    await navigator.clipboard.writeText(text);
    if (version===revision) $('copy-status').textContent='Copied. Text only, no photos or file details.';
  } catch {
    if (version!==revision) return;
    $('manual').select();
    $('copy-status').textContent='Clipboard unavailable. Copy the selected receipt manually.';
  }
}

// Paint both sides, the shared view and the aggregate progress from `sides`.
function paint() {
  const restore=document.activeElement===$('cancel') ||
    ($('decision').contains(document.activeElement) && !comparable());
  const anything=SIDES.some(side=>sides[side].phase!=='idle' || sides[side].head);
  $('standby').hidden=anything;
  $('duo').hidden=!anything;
  const ready=SIDES.every(side=>sides[side].phase==='ready');
  if (view==='slide' && !ready) view='both';
  $('duo').className='duo '+view;
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed',String(button.dataset.view===view));
    button.disabled=button.dataset.view==='slide' && !ready;
  }
  $('scrub').hidden=view!=='slide';
  position();
  for (const side of SIDES) {
    const s=sides[side], el=panel(side), img=el.querySelector('[data-img]');
    el.className='side '+s.phase;
    el.querySelector('[data-pill]').textContent=s.pill;
    el.querySelector('[data-head]').textContent=s.head;
    el.querySelector('[data-copy]').textContent=s.copy;
    el.querySelector('[data-msg]').hidden=s.phase==='ready';
    const retry=el.querySelector('[data-retry]');
    retry.hidden=s.phase==='ready' || s.phase==='running' || s.replaceInput || !s.head;
    retry.textContent=(s.phase==='failed'?'Retry ':'Run ')+side;
    retry.disabled=!approved() || !prepared([side]);
    if (s.url) {
      if (img.getAttribute('src')!==s.url) img.src=s.url;
      img.hidden=false;
      img.alt=side+': '+coatName(garmentOf(side))+(s.saved?' · saved preview':live?' · AI preview returned by Clothsy':' · simulated overlay on the model');
    } else {
      img.hidden=true;
      img.removeAttribute('src');
    }
    $('cap-'+side).textContent=coatName(garmentOf(side))+(s.saved?' · saved':'');
  }
  const running=SIDES.filter(side=>sides[side].phase==='running');
  const failed=SIDES.filter(side=>sides[side].phase==='failed');
  const steps=SIDES.filter(side=>sides[side].phase!=='idle').map(side=>sides[side].step);
  const index=steps.length?Math.min(...steps):-1;
  document.querySelectorAll('.track li').forEach((li,i)=>{
    li.className=i<index?'done':i===index?'active':'';
    if (index===i) li.setAttribute('aria-current','step');
    else li.removeAttribute('aria-current');
  });
  $('state').textContent=running.length?'In progress':ready?'Both ready':failed.length?failed.join(' & ')+' failed':
    SIDES.some(side=>sides[side].phase==='ready')?'One side ready':'Ready to start';
  $('status').textContent=anything
    ? SIDES.map(side=>side+': '+sides[side].pill).join(' · ')+(ready?' · Switch views without new requests.':'')
    : (live?'Nothing sent. Files stay in this tab until you confirm.':'Nothing sent. Input previews stay in this tab until you run.');
  decision();
  controls();
  if (restore && !busy() && active) {
    const retry=[...document.querySelectorAll('[data-retry]')].find(b=>!b.hidden&&!b.disabled&&b.getClientRects().length);
    (ready ? $('swap') : retry || $('compare')).focus({preventScroll:true});
  }
}
function position() {
  const x=$('divider').value;
  panel('A').style.clipPath=view==='slide'?'inset(0 '+(100-x)+'% 0 0)':'';
  $('split').style.left=x+'%';
}
function setSide(side,patch) {
  Object.assign(sides[side],patch);
  paint();
}
function controls() {
  const working=busy();
  simulation.disabled=working;
  remote.disabled=working || !enabled;
  for (const el of document.querySelectorAll('#samples,#size,#shift,#white,#fail')) el.disabled=working;
  for (const el of document.querySelectorAll('.choose,[data-coat]')) el.disabled=false;
  const idle=SIDES.filter(side=>!sides[side].job?.busy);
  const ready=prepared();
  const canReuse=live && ready && !working && SIDES.every(side=>!sides[side].job);
  for (const button of document.querySelectorAll('[data-reuse]')) button.disabled=!canReuse;
  if (!canReuse) {
    $('reuse').open=false;
    $('saved').onchange=null;
    $('saved').value='';
  }
  $('consent').disabled=live || !ready;
  const targets=runTargets();
  for (const el of agreements) el.disabled=!live || !ready || working || !targets.length;
  $('run').disabled=!targets.length || !prepared(targets) || !approved();
  $('run').hidden=!idle.length || live && working;
  $('run').textContent=live
    ? (!targets.length?'Change a file for another fitting':targets.length===1?'Send '+targets[0]+' to Clothsy →':'Send A and B to Clothsy →')
    : targets.length===1?'Run '+targets[0]+' →':SIDES.some(side=>sides[side].phase!=='idle')?'Run both again →':'Run both fittings →';
  $('cancel').hidden=!working;
  $('cancel').textContent=SIDES.filter(side=>sides[side].job?.busy).length===2?'Cancel both':'Cancel '+SIDES.find(side=>sides[side].job?.busy);
  for (const button of document.querySelectorAll('[data-coat]')) {
    const mine=layers[garmentOf(button.dataset.side)], other=layers[garmentOf(button.dataset.side==='A'?'B':'A')];
    button.setAttribute('aria-pressed',String(mine?.sample===button.dataset.coat));
    if (other?.sample===button.dataset.coat) button.disabled=true;
  }
  for (const side of SIDES) {
    const retry=panel(side).querySelector('[data-retry]');
    retry.disabled=!approved() || !prepared([side]) || live && working;
  }
}
// Sides that the main button would run: idle or failed ones, or both when both are done.
function runTargets() {
  const open=SIDES.filter(side=>!sides[side].job?.busy);
  const pending=open.filter(side=>sides[side].phase!=='ready' && !sides[side].replaceInput);
  return pending.length ? pending : !live && open.length===2 ? SIDES : [];
}
function removeSession(job) {
  const {id}=job;
  if (!id) return Promise.resolve(true);
  if (deleting.has(id)) return deleting.get(id);
  pendingDeletes.add(job);
  const attempt=fetch(base+'/'+id,{method:'DELETE',mode:'same-origin',redirect:'error',
    credentials:'omit',keepalive:true,signal:AbortSignal.timeout(4000)})
    .then(response=>{
      countDispatch(response,job);
      if (response.status===204) pendingDeletes.delete(job);
      return response.status===204;
    }).catch(()=>false).finally(()=>deleting.delete(id));
  deleting.set(id,attempt);
  return attempt;
}
// Abort one side's job, delete its local session and release its image. A later
// response from the aborted job fails the `sides[side].job===job` check and is dropped.
function retire(side,why='') {
  resetDecision();
  const s=sides[side], job=s.job;
  if (job) {
    clearTimeout(job.expire);
    if (job.busy && why) log(side+' · earlier request discarded · '+why+(job.live?' · Clothsy may still finish it':''));
    job.controller.abort();
    removeSession(job);
  }
  if (s.url) URL.revokeObjectURL(s.url);
  sides[side]=blank();
}
function retireAll(why='') { SIDES.forEach(side=>retire(side,why)); }
function resetAll() {
  retireAll();
  $('events').replaceChildren();
  forgetConsent();
  view='both';
  $('divider').value=50;
  paint();
}
// A changed input invalidates only the sides that used it, then asks for consent again.
function invalidate(role) {
  const affected=role==='model'?SIDES:[role==='garment'?'A':'B'];
  for (const side of affected) {
    const had=sides[side].phase!=='idle';
    retire(side,role==='model'?'model changed':'garment changed');
    if (had) Object.assign(sides[side],{head:'Selection changed',copy:'Confirm and run '+side+' for the new pairing.',pill:'Changed'});
  }
  forgetConsent();
  paint();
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
  $(role+'-info').textContent='';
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
  if (live) {
    // Keep the photo's framing. The simulation canvas adds transparent margins
    // and discards detail, both undesirable for a provider input.
    const ratio=Math.min(1,1600/Math.max(image.width,image.height));
    canvas.width=Math.round(image.width*ratio);
    canvas.height=Math.round(image.height*ratio);
    if (Math.min(canvas.width,canvas.height)<128) throw new Error('Choose a less extreme aspect ratio.');
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      if (blob?.type==='image/jpeg' && blob.size<=4000000) resolve(blob);
      else reject(new Error('Choose a smaller image for Clothsy.'));
    },'image/jpeg',0.94));
  }
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d');
  const garment=role!=='model' && !live;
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
  if (!active || (live && sample)) return;
  const ticket=++sequence[role];
  const latest=()=>active && ticket===sequence[role];
  invalidate(role);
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
    if (role!=='model' && file?.type==='image/jpeg') $('white').checked=true;
    const blob=await raster(role,image,sample);
    if (!latest()) return;
    release(role);
    const label=sample || role==='model'?name:'Garment '+(++garmentNumber);
    layers[role]={image,sample,blob,url:URL.createObjectURL(blob),name,label};
    showInput(role);
  } catch (e) {
    if (latest()) {
      release(role);
      notice((role==='model'?'Model: ':role==='garment'?'Garment A: ':'Garment B: ')+(e instanceof DOMException?'This image could not be decoded. Choose another.':e.message));
    }
  } finally {
    if (image && layers[role]?.image!==image) image.close?.();
    if (latest()) { loading.delete(role);paint(); }
  }
}
function labels() {
  $('size-label').textContent=$('size').value+'%';
  $('shift-label').textContent=$('shift').value+'%';
}
// Placement applies to both garments so A and B stay comparable.
async function adjust() {
  if (live) return;
  labels();
  if (busy()) return;
  for (const role of ['garment','garmentB']) {
    const layer=layers[role];
    if (!layer || (loading.has(role) && !layer.adjusting)) continue;
    invalidate(role);
    const ticket=++sequence[role];
    loading.add(role);
    layer.adjusting=true;
    controls();
    try {
      const blob=await raster(role,layer.image,layer.sample);
      if (ticket!==sequence[role]) continue;
      URL.revokeObjectURL(layer.url);
      layer.blob=blob;
      layer.url=URL.createObjectURL(blob);
      $(role).querySelector('img').src=layer.url;
    } catch { if (ticket===sequence[role]) notice('Could not adjust this layer.'); }
    finally {
      if (ticket===sequence[role]) { layer.adjusting=false;loading.delete(role);paint(); }
    }
  }
}

function recovery(status,detail) {
  if (status===404) return 'Preview expired. Start a new fitting.';
  if (status===429) return /space is full/i.test(detail)?'429 · Clear unused fittings or wait for expiry.':'429 · Rate limited. Wait before retrying.';
  if (status===502) return '502 · No usable result. Check the images before retrying.';
  if (status===503) return '503 · Service unavailable. Check access or switch to simulation.';
  if (status===504) return '504 · Timed out. Check usage before retrying.';
  return detail || 'Local request failed. Retry.';
}
async function request(path,job,init={},image=false) {
  if (!local || !path.startsWith(base+'/') && path!==base) throw new Error('Local service required.');
  const response=await fetch(path,{...init,mode:'same-origin',redirect:'error',credentials:'omit',
    signal:AbortSignal.any([job.controller.signal,AbortSignal.timeout(job.live ? (init.method==='POST'?60000:25000) : 10000)])});
  countDispatch(response,job);
  if (!response.ok) {
    const body=await response.json().catch(()=>({}));
    throw Object.assign(new Error(recovery(response.status,body.error)),{status:response.status});
  }
  return image ? response.blob() : response.json();
}
function pause(signal,ms) {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const id=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},ms);
    function stop() {clearTimeout(id);reject(signal.reason);}
    signal.addEventListener('abort',stop,{once:true});
  });
}

// Start the requested sides. Consent covers this one click; Clothsy consent is used up immediately.
function run(targets=runTargets()) {
  if (!local || !active || !approved() || !targets.length || !prepared(targets) ||
      (live && (busy() || targets.some(side=>sides[side].phase==='ready' || sides[side].replaceInput))) ||
      targets.some(side=>sides[side].job?.busy)) return;
  const fail=$('fail').value;
  $('fail').value='';
  if (live) forgetConsent();
  notice();
  if (targets.length===2) $('events').replaceChildren();
  for (const side of targets) runSide(side,fail.includes(side));
  const cancel=$('cancel');
  if (!cancel.hidden) cancel.focus({preventScroll:true});
  if (innerWidth<900) document.querySelector('.output').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
async function runSide(side,fail) {
  retire(side);
  const job={side,controller:new AbortController(),busy:true,id:null,live};
  sides[side].job=job;
  // Snapshot the prepared inputs: later edits retire this job instead of changing what it sends.
  const inputs={model:layers.model.blob,garment:layers[garmentOf(side)].blob};
  const coat=coatName(garmentOf(side));
  const mine=()=>sides[side].job===job;
  const check=()=>{ job.controller.signal.throwIfAborted(); if (!mine()) throw new DOMException('Stale','AbortError'); };
  setSide(side,{phase:'running',step:0,pill:'Preparing',head:'Preparing '+coat,copy:'Processed on this computer.'});
  try {
    const consent={'X-Hemline-Consent':job.live?'clothsy-once':'synthetic'};
    const localJob=await request(base,job,{method:'POST',headers:consent});
    job.id=localJob.id;
    if (localJob.mode!==(job.live?'clothsy':'mock')) throw new Error('Mode mismatch. Nothing sent to Clothsy.');
    check();
    const path=base+'/'+job.id;
    const body={consent:true};
    for (const role of ['model','garment']) {
      const headers={'X-Input':role};
      if (job.live) headers['X-Input-Source']='file';
      const image=await request(path+'/images',job,{method:'POST',headers,body:inputs[role]});
      check();
      body[role==='model'?'personImageId':'garmentImageId']=image.id;
      if (job.live) log(side+' · '+role+' staged locally');
      else availability(side,role,image.expiresAt,true);
    }
    setSide(side,{step:1,pill:'Creating',head:job.live?'Sending '+side+' to Clothsy':'Creating '+side,
      copy:job.live?'Stopping cannot recall images already sent.':'One simulated try-on for '+coat+'.'});
    if (job.live) externalAttempted=true;
    const created=await request(path+'/tryons',job,{method:'POST',headers:{
      'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID(),
      ...(job.live?consent:{'X-Simulate-Failure':fail?'once':'off'})},body:JSON.stringify(body)});
    check();
    if (job.live) for (const role of ['model','garment']) availability(side,role,created.uploadExpiresAt[role],false);
    log(side+' · POST tryons · 202 · pending');
    const limit=job.live?36:8, every=job.live?2500:2000;
    for (let i=1;i<=limit;i++) {
      setSide(side,{step:2,pill:'Poll '+i,head:job.live?'Waiting for Clothsy':'Fitting '+coat+'…',
        copy:job.live?'Clothsy may still finish if you stop.':'Checking every '+every/1000+' seconds.'});
      await pause(job.controller.signal,every);
      check();
      const poll=await request(created.pollUrl,job);
      check();
      log(side+' · GET tryons · poll '+i+' · '+poll.status);
      if (poll.status==='failed') throw new Error(recovery(poll.errorStatus,poll.message || 'Try-on failed.'));
      if (poll.status==='pending') continue;
      if (poll.status!=='success') throw new Error('Unexpected job state.');
      const blob=await request(poll.resultUrl,job,{},true);
      check();
      if (!['image/png','image/jpeg','image/webp'].includes(blob.type)) throw new Error('Unexpected result format.');
      const url=URL.createObjectURL(blob);
      const probe=new Image();
      probe.src=url;
      try { await probe.decode(); } catch (e) { URL.revokeObjectURL(url); throw e; }
      if (!mine() || job.controller.signal.aborted) { URL.revokeObjectURL(url); return; }
      log(side+' · GET result · '+blob.type+' ready');
      job.busy=false;
      setSide(side,{phase:'ready',step:4,url,pill:job.live?'Clothsy result':'Ready',head:'',copy:''});
      job.expire=setTimeout(()=>{
        const at=job.side;
        if (sides[at].job!==job) return;
        retire(at);
        forgetConsent();
        setSide(at,{head:'Preview expired',copy:'Confirm again to run '+at+'.',pill:'Expired'});
      },Math.min(2147483647,Math.max(0,(typeof localJob.expiresAt==='number'?localJob.expiresAt:Date.parse(localJob.expiresAt))-Date.now()||0)));
      return;
    }
    throw new Error('Fitting timed out. Please retry.');
  } catch (e) {
    if (!mine()) return;
    removeSession(job);
    job.busy=false;
    const message=(e instanceof TypeError?'Local service unavailable.':e.message)+
      (job.live?' Check usage before authorizing another run.':'');
    log(side+' · failed · '+message);
    const replaceInput=job.live && e.status===422;
    setSide(side,{phase:'failed',step:-1,pill:'Failed',head:message,replaceInput,
      copy:replaceInput?'Replace the model or garment '+side+' first.':(job.live?'Confirm again. ':'')+'Retry '+side+' on its own.'});
  }
}

function cancel() {
  const running=SIDES.filter(side=>sides[side].job?.busy);
  for (const side of running) {
    retire(side,'cancelled');
    Object.assign(sides[side],{head:live?'Stopped locally':'Cancelled',
      copy:live?'Clothsy may still process the images and charge credits.':'No result will appear for '+side+'.',pill:'Cancelled'});
  }
  if (live) forgetConsent();
  paint();
  (live?agreements[0]:$('run')).focus({preventScroll:true});
}
async function clearAll() {
  if (!active) return;
  active=false;
  retireAll();
  roles.forEach(role=>{sequence[role]++;release(role);});
  loading.clear();
  $('events').replaceChildren();
  $('activity').open=$('adjust').open=$('reuse').open=false;
  forgetConsent();
  $('fail').value='';
  $('white').checked=false;
  paint();
  $('work').hidden=$('delete').hidden=true;
  $('empty').hidden=false;
  $('restart').disabled=true;
  $('empty-title').textContent='Fitting cleared';
  $('empty-title').focus();
  $('empty-info').textContent='Removing temporary data…';
  await Promise.all([...pendingDeletes].map(removeSession));
  $('empty-info').textContent=pendingDeletes.size
    ? 'This tab was cleared. Server removal could not be confirmed. Jobs expire after five minutes.'
    : 'Local previews, temporary jobs and results cleared. The original files on your device are unchanged.';
  $('empty-info').textContent+=externalAttempted
    ? ' This cannot remove files already sent to Clothsy. Uploads have a 24-hour availability window. Expiry does not confirm deletion.'
    : ' No images were sent to Clothsy. Simulated upload times do not extend local storage.';
  $('restart').disabled=false;
}
function samples() {
  $('fail').value='';
  updateLayer('model',null,'model');
  updateLayer('garment',null,'trench');
  updateLayer('garmentB',null,'box');
}
// A previous result is a local visual reference. It never enters the upload path.
for (const button of document.querySelectorAll('[data-reuse]')) button.onclick=()=>{
  const side=button.dataset.reuse;
  const picker=$('saved');
  const inputs=roles.map(role=>layers[role]);
  const current=()=>active && !button.disabled && roles.every((role,i)=>layers[role]===inputs[i]);
  picker.onchange=async()=>{
    const file=picker.files[0];
    picker.value='';
    picker.onchange=null;
    if (!file || !current()) return;
    let url;
    try {
      await dimensions(file);
      const img=new Image();
      img.src=url=URL.createObjectURL(file);
      await img.decode();
      if (!current()) return;
      forgetConsent();
      notice();
      const job={side,controller:new AbortController(),busy:false,live:false};
      job.expire=setTimeout(()=>{
        if (sides[job.side].job!==job) return;
        retire(job.side);
        forgetConsent();
        setSide(job.side,{head:'Saved preview expired',pill:'Expired',copy:'Review the inputs before starting a new fitting.'});
      },300000);
      log(side+' · saved preview opened locally · no upload');
      setSide(side,{job,saved:true,url,phase:'ready',step:4,pill:'Saved preview',head:'',copy:''});
      url=null;
      agreements[0].focus({preventScroll:true});
    } catch {
      if (current()) notice('Choose a valid JPEG or PNG preview, up to 4 MB.');
    } finally { if (url) URL.revokeObjectURL(url); }
  };
  picker.click();
};
for (const role of roles) {
  const input=$(role).querySelector('input');
  $(role).querySelector('button').onclick=()=>input.click();
  input.onchange=()=>{
    const file=input.files[0];
    input.value='';
    if (file) updateLayer(role,file);
  };
}
document.querySelectorAll('[data-coat]').forEach(b=>b.onclick=()=>updateLayer(garmentOf(b.dataset.side),null,b.dataset.coat));
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{ view=b.dataset.view; paint(); });
document.querySelectorAll('[data-retry]').forEach(b=>b.onclick=()=>run([b.dataset.retry]));
$('divider').oninput=position;
$('swap').onclick=swap;
$('lines').onchange=decision;
$('height').oninput=decision;
for (const b of document.querySelectorAll('[data-keep]')) b.onclick=()=>{
  if (kept!==b.dataset.keep) reason='';
  kept=b.dataset.keep;
  changeDecision();
};
for (const b of document.querySelectorAll('[data-reason]')) b.onclick=()=>{
  reason=b.textContent;
  changeDecision();
};
$('copy').onclick=copyDecision;
for (const id of ['size','shift','white']) $(id).oninput=adjust;
$('run').onclick=()=>run();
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
$('consent').onchange=paint;
window.addEventListener('pagehide',()=>{if(local) clearAll();});
for (const el of agreements) el.onchange=paint;
simulation.onchange=()=>switchMode(false);
remote.onchange=()=>switchMode(true);
if (local) { switchMode(false); configure(); }
else {
  $('work').hidden=$('delete').hidden=$('restart').hidden=true;
  $('empty').hidden=false;
  $('empty-title').textContent='Start the local fitting lab';
  $('empty-info').textContent='Run node project/server.js and open http://127.0.0.1:3000/fitting-lab.html';
}
