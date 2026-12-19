'use strict';
const $ = id => document.getElementById(id);
const letter = i => 'AB'[i];
const find = id => Hemline.catalog.find(item => item.id === id);
let mode = 'both';
const session = Hemline.createSession(Hemline.offline(dressForm), paint);
function drawSlot(s, i) {
  const item = find(s.id);
  const action = s.phase === 'error' ? 'Retry' : 'Preview';
  const body = s.url ? `<img data-key="slot${i}" tabindex="-1" src="${s.url}" alt="${letter(i)}: ${item.color} ${item.name.slice(4)} on a dress form">` :
    s.phase === 'pending' ? `<span class="busy" data-key="slot${i}" tabindex="-1">Drawing ${letter(i)}…</span>` :
    `<div class="error">${s.phase === 'error' ? 'Simulated preview failed.' : 'Preview removed.'}<br>
    <button class="solid" data-key="slot${i}" data-render="${i}">${action} ${letter(i)}</button></div>`;
  return `<div class="slot" data-side="${i}"><b>${letter(i)}</b>${body}
    ${s.url && mode !== 'slide' ? `<button data-key="drop${i}" data-drop="${i}" aria-label="Remove preview ${letter(i)}">Remove</button>` : ''}</div>`;
}
function position() {
  if (mode !== 'slide') return;
  const x = $('divider').value;
  $('stage').firstElementChild.style.clipPath = 'inset(0 '+ (100-x) +'% 0 0)';
  $('split').style.left = x + '%';
}
// Match the SVG's viewBox inside the actual object-fit rectangle, even on narrow screens.
function alignHems() {
  const img = [...$('stage').querySelectorAll('img')].find(i=>i.clientWidth);
  if (!img) return;
  const scale = Math.min(img.clientWidth/280,img.clientHeight/410);
  for (const line of $('stage').querySelectorAll('.hem')) {
    line.style.top = ($('stage').clientHeight/2 + (Number(line.dataset.y)-205)*scale)+'px';
  }
}
new ResizeObserver(alignHems).observe($('stage'));
function guides(slots) {
  if ($('guide').getAttribute('aria-pressed') !== 'true' || !slots.every(s=>s.phase==='ready')) return '';
  return slots.map((s,i) => `<div class="hem hem${i}" data-y="${hemPosition[s.id]+4}" aria-hidden="true"><span>${letter(i)}</span></div>`).join('');
}
function paint(state) {
  const focus = document.activeElement.id || document.activeElement.dataset.key;
  const {slots,kept,reason,deleted} = state;
  $('empty').hidden = !deleted;
  $('work').hidden = $('delete').hidden = deleted;
  if (deleted) {
    for (const id of ['stage','rack','decision','summary','hem-note']) $(id).replaceChildren();
    mode = 'both';
    $('guide').setAttribute('aria-pressed','false');
    $('divider').value = 50;
    $('scrub').hidden = true;
    $('stage').className = '';
    document.querySelectorAll('[data-mode]').forEach(b => b.removeAttribute('aria-pressed'));
    $('notice').textContent = 'Session deleted.';
    $('restart').focus();
    return;
  }
  $('receipt').textContent = '';
  const ready = slots.every(s => s.phase === 'ready');
  $('swap').disabled = !ready;
  $('guide').disabled = !ready;
  if (!ready && mode === 'slide') mode = 'both';
  document.querySelectorAll('[data-mode]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    b.disabled = b.dataset.mode === 'slide' && !ready;
  });
  $('scrub').hidden = mode !== 'slide';
  $('stage').className = mode;
  $('stage').innerHTML = slots.map(drawSlot).join('') + (mode === 'slide' ? '<i id="split"></i>' : '') + guides(slots);
  position();
  alignHems();
  $('rack').innerHTML = Hemline.catalog.map(item =>
    `<div class="row"><span class="swatch ${item.id}"></span>
    <div><strong>${item.name}</strong><small>${item.color} · $${item.price}</small></div>
    ${slots.map((s,i) => `<button data-key="${item.id}${i}" data-pick="${item.id}" data-index="${i}"
    aria-label="Set ${item.name} as ${letter(i)}" aria-pressed="${s.id===item.id}"
    ${slots[1-i].id===item.id ? 'disabled':''}>${letter(i)}</button>`).join('')}</div>`
  ).join('');
  const items = slots.map(s => find(s.id));
  $('summary').innerHTML = items.map((item,i) => `<div class="caption">
    <div><strong>${letter(i)} · ${item.name}</strong><small>${item.cut} · $${item.price}</small></div>
    <button class="keep" data-key="keep${i}" data-keep="${i}" aria-pressed="${kept===i}" ${ready?'':'disabled'}>${kept===i?'Kept':'Keep'} ${letter(i)}</button></div>`).join('');
  const diff = items[0].price-items[1].price;
  const lower = hemPosition[items[0].id] > hemPosition[items[1].id] ? 0 : 1;
  const hiddenSide = mode === 'a' ? 1 : mode === 'b' ? 0 : null;
  const recover = hiddenSide !== null && ['idle','error'].includes(slots[hiddenSide].phase)
    ? `<button id="recover" data-side-index="${hiddenSide}">Show ${letter(hiddenSide)} to ${slots[hiddenSide].phase === 'error'?'retry':'preview'} →</button>` : '';
  $('hem-note').textContent = $('stage').querySelector('.hem')
    ? letter(lower)+' has the lower hem in this illustration.' : '';
  $('decision').innerHTML = kept === null ?
    `<p class="label">Price check</p><h2>${letter(diff<0?0:1)} costs $${Math.abs(diff)} less.</h2>
    <p>${ready?'Choose Keep A or Keep B, then add your reason.':recovery(slots)}</p>${recover}` :
    `<div class="line"><span class="label">Your pick · ${letter(kept)}</span><button id="undo">Undo</button></div>
    <h2>${items[kept].name} · $${items[kept].price}</h2>
    <p>$${Math.abs(diff)} ${items[kept].price<items[1-kept].price?'less':'more'} than ${letter(1-kept)}. What decided it?</p>
    <div id="reasons">${Hemline.reasons.map(r=>`<button data-key="${r}" data-reason="${r}" aria-pressed="${reason===r}">${r}</button>`).join('')}</div>
    <button id="next">Keep ${letter(kept)} &amp; try another ${letter(1-kept)} →</button>`;
  document.querySelectorAll('[data-fault]').forEach(b => {
    b.disabled = [...b.dataset.fault].some(i => slots[i].phase === 'pending');
  });
  $('notice').textContent = slots.map((s,i)=>letter(i)+' '+items[i].name+' '+s.phase).join('. ') +
    (kept===null?'':'. Kept '+letter(kept)+' '+reason);
  if (focus) ($(focus) || document.querySelector('[data-key="'+focus+'"]'))?.focus({preventScroll:true});
}
function recovery(slots) {
  const errors = slots.filter(s => s.phase === 'error').length;
  if (errors === 2) return 'Both previews failed. Retry either one first.';
  if (errors === 1) {
    const i = slots.findIndex(s => s.phase === 'error');
    return letter(i)+' failed. Retry '+letter(i)+'. '+(slots[1-i].phase === 'ready'
      ? letter(1-i)+' is still available.' : 'Both previews are needed to choose.');
  }
  return 'Both previews must be ready to choose.';
}
document.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button || button.disabled) return;
  const d = button.dataset;
  if (button.id === 'delete') {
    const {slots} = session.snapshot();
    const previews = slots.filter(s=>s.url).length;
    const tasks = slots.filter(s=>s.phase==='pending').length;
    $('receipt').textContent = `Local previews released: ${previews}. Pending jobs cancelled: ${tasks}.`;
    session.clear();
  }
  if (button.id === 'recover') {
    mode = 'both';
    paint(session.snapshot());
    document.querySelector('[data-render="'+d.sideIndex+'"]').focus();
  }
  if (button.id === 'restart') {
    session.restart();
    start();
    document.querySelector('[data-mode="both"]').focus();
  }
  if (button.id === 'swap') session.swap();
  if (button.id === 'guide') {
    button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
    paint(session.snapshot());
  }
  if (d.fault) {
    mode = 'both';
    for (const i of d.fault) { session.discard(+i); session.render(+i,true); }
    document.querySelector('[data-key="slot'+d.fault[0]+'"]').focus();
  }
  if (button.id === 'undo') { session.keep(null); document.querySelector('[data-keep]')?.focus(); }
  if (button.id === 'next') {
    const {slots, kept} = session.snapshot();
    const other = 1-kept;
    const list = Hemline.catalog;
    const from = list.indexOf(find(slots[other].id));
    const next = list.slice(from+1).concat(list.slice(0,from)).find(x => x.id !== slots[kept].id);
    mode = 'both';
    session.select(other,next.id);
    session.render(other);
    document.querySelector('[data-mode="both"]').focus();
  }
  if (d.mode) { mode = d.mode; paint(session.snapshot()); }
  if (d.pick && session.select(+d.index,d.pick)) {
    if (mode !== 'both' && mode !== 'ab'[+d.index]) mode = 'both';
    session.render(+d.index);
  }
  if (d.render) session.render(+d.render);
  if (d.drop && session.discard(+d.drop)) {
    document.querySelector('[data-render="'+d.drop+'"]').focus({preventScroll:true});
  }
  if (d.keep) session.keep(+d.keep);
  if (d.reason) {
    const {kept, reason} = session.snapshot();
    session.keep(kept,reason === d.reason ? '' : d.reason);
  }
});
$('divider').addEventListener('input', position);
window.addEventListener('pagehide', () => session.clear());
function start() { session.render(0); session.render(1); }
start();
