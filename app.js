'use strict';
const $ = id => document.getElementById(id);
const letter = i => 'AB'[i];
const find = id => Hemline.catalog.find(item => item.id === id);

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const canUseLocalApi = location.protocol === 'http:' || location.protocol === 'https:';
let transport = canUseLocalApi ? 'api' : 'offline';
let mode = 'both';

const offlineAdapter = Hemline.offline(dressForm);
const apiAdapter = Hemline.localService({ endpoint: '/api/try-on', personId: 'mannequin' });

const session = Hemline.createSession(
  transport === 'api' ? apiAdapter : offlineAdapter,
  paint
);

function shortId(requestId) {
  if (!requestId) return '';
  return requestId.length > 12 ? requestId.slice(0, 12) + '…' : requestId;
}

function slotStatusText(s) {
  if (s.phase === 'pending') return transport === 'api' ? 'Mock API · Pending' : 'Offline · Drawing';
  if (s.phase === 'ready') {
    if (s.requestId) return `Mock API · ${shortId(s.requestId)}`;
    return s.mode === 'mock' ? 'Mock API · Ready' : 'Offline mock';
  }
  if (s.phase === 'error') return 'Failed';
  if (s.note === 'cancelled') return 'Cancelled';
  if (s.note === 'removed') return 'Removed';
  return 'Idle';
}

function drawSlot(s, i) {
  const item = find(s.id);
  const action = s.phase === 'error' ? 'Retry' : 'Preview';
  const statusPill = `<span class="slot-pill phase-${s.phase}" data-slot-status="${i}">${esc(slotStatusText(s))}</span>`;

  let body;
  if (s.url) {
    body = `<img data-key="slot${i}" tabindex="-1" src="${esc(s.url)}" alt="${letter(i)}: ${esc(item.color)} ${esc(item.name.slice(4))} on synthetic mannequin">`;
  } else if (s.phase === 'pending') {
    const busyText = transport === 'api'
      ? `Requesting ${letter(i)} via /api/try-on…`
      : `Drawing ${letter(i)} offline…`;
    body = `<div class="pending-box">
      <div class="pulse-form" aria-hidden="true"></div>
      <span class="busy" data-key="slot${i}" tabindex="-1">${busyText}</span>
      <button class="cancel-btn" data-key="cancel${i}" data-cancel="${i}" aria-label="Cancel preview ${letter(i)}">Cancel ${letter(i)}</button>
    </div>`;
  } else {
    const heading = s.phase === 'error'
      ? (s.error || 'Simulated preview failed.')
      : (s.note === 'cancelled' ? 'Preview request cancelled.' : 'Preview removed.');
    const fallbackBtn = s.phase === 'error' && s.serviceUnavailable && transport === 'api'
      ? `<button class="ghost" data-key="fallback${i}" data-switch-offline="1">Use offline mode</button>`
      : '';
    body = `<div class="error">
      <p class="error-msg">${esc(heading)}</p>
      <div class="error-actions">
        <button class="solid" data-key="slot${i}" data-render="${i}">${action} ${letter(i)}</button>
        ${fallbackBtn}
      </div>
    </div>`;
  }

  const removeBtn = s.url && mode !== 'slide'
    ? `<button data-key="drop${i}" data-drop="${i}" aria-label="Remove preview ${letter(i)}">Remove</button>`
    : '';

  return `<div class="slot" data-side="${i}">
    <b class="side-tag side-${i}">${letter(i)}</b>
    ${mode !== 'slide' ? statusPill : ''}
    ${body}
    ${removeBtn}
  </div>`;
}

function position() {
  if (mode !== 'slide') return;
  const x = $('divider').value;
  $('stage').firstElementChild.style.clipPath = 'inset(0 ' + (100 - x) + '% 0 0)';
  $('split').style.left = x + '%';
}

// Match the pattern viewBox inside the actual object-fit rectangle across both SVG Blobs and server images.
function alignHems() {
  const img = [...$('stage').querySelectorAll('img')].find(i => i.clientWidth);
  if (!img) return;
  const natW = img.naturalWidth > 0 ? img.naturalWidth : 280;
  const natH = img.naturalHeight > 0 ? img.naturalHeight : 410;
  const scale = Math.min(img.clientWidth / natW, img.clientHeight / natH);
  const renderedH = natH * scale;
  const topEdge = ($('stage').clientHeight - renderedH) / 2;
  for (const line of $('stage').querySelectorAll('.hem')) {
    const ratio = Number(line.dataset.y) / 410;
    line.style.top = (topEdge + ratio * renderedH) + 'px';
  }
}

new ResizeObserver(alignHems).observe($('stage'));
$('stage').addEventListener('load', e => {
  if (e.target && e.target.tagName === 'IMG') alignHems();
}, true);

function guides(slots) {
  if ($('guide').getAttribute('aria-pressed') !== 'true' || !slots.every(s => s.phase === 'ready')) return '';
  return slots.map((s, i) =>
    `<div class="hem hem${i}" data-y="${hemPosition[s.id] + 4}" aria-hidden="true"><span>${letter(i)}</span></div>`
  ).join('');
}

function updateModeChrome() {
  const isApi = transport === 'api';
  $('mode-badge').textContent = isApi
    ? 'Local mock API · Mannequin'
    : (canUseLocalApi ? 'Offline simulation · Browser' : 'Offline simulation · file://');
  $('mode-badge').dataset.transport = transport;

  $('toggle-mode').hidden = !canUseLocalApi;
  if (canUseLocalApi) {
    $('toggle-mode').textContent = isApi ? 'Use offline mock' : 'Use /api/try-on';
  }

  $('footer-scope').textContent = isApi
    ? 'Local mock service (/api/try-on · personId: mannequin) · No photos or live Clothsy API call'
    : 'Offline browser simulation (synthetic mannequin) · No server, photos, or live Clothsy API call';

  $('empty-scope').textContent = isApi
    ? 'Local mock service cleared via DELETE /api/try-on/:requestId · No Clothsy live API call or photo upload.'
    : 'Offline simulation · No Clothsy live API call. No photos or data were sent.';
}

function hemSummary(items, guidesOn) {
  const aPos = hemPosition[items[0].id];
  const bPos = hemPosition[items[1].id];
  const lower = aPos > bPos ? 0 : 1;
  const delta = Math.abs(aPos - bPos);
  const base = `A: ${items[0].hemLabel} (${items[0].fitNote}) · B: ${items[1].hemLabel} (${items[1].fitNote})`;
  if (guidesOn) {
    return `${letter(lower)} sits lower on the mannequin (${delta} pattern units) · ${base}`;
  }
  return base;
}

function paint(state) {
  const focus = document.activeElement?.id || document.activeElement?.dataset?.key;
  const { slots, kept, reason, deleted, lastCleanup } = state;
  updateModeChrome();

  $('empty').hidden = !deleted;
  $('work').hidden = $('delete').hidden = deleted;
  $('toggle-mode').hidden = deleted || !canUseLocalApi;

  if (deleted) {
    for (const id of ['stage', 'rack', 'decision', 'summary', 'hem-note']) $(id).replaceChildren();
    mode = 'both';
    $('guide').setAttribute('aria-pressed', 'false');
    $('divider').value = 50;
    $('scrub').hidden = true;
    $('stage').className = '';
    document.querySelectorAll('[data-mode]').forEach(b => b.removeAttribute('aria-pressed'));
    const serverNote = lastCleanup.serverDeletes > 0
      ? ` Server DELETE /api/try-on requests sent: ${lastCleanup.serverDeletes}.`
      : '';
    $('receipt').textContent =
      `Previews cleared: ${lastCleanup.previews}. Pending jobs cancelled: ${lastCleanup.cancelled}.${serverNote}`;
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
    `<div class="row">
      <span class="swatch ${item.id}"></span>
      <div>
        <strong>${item.name}</strong>
        <small>${item.color} · ${item.hemLabel} · $${item.price}</small>
      </div>
      ${slots.map((s, i) => `<button data-key="${item.id}${i}" data-pick="${item.id}" data-index="${i}"
        aria-label="Set ${item.name} as ${letter(i)}" aria-pressed="${s.id === item.id}"
        ${slots[1 - i].id === item.id ? 'disabled' : ''}>${letter(i)}</button>`).join('')}
    </div>`
  ).join('');

  const items = slots.map(s => find(s.id));
  $('summary').innerHTML = items.map((item, i) =>
    `<div class="caption caption-${i}">
      <div>
        <strong><span class="dot dot-${i}"></span>${letter(i)} · ${item.name}</strong>
        <small>${item.cut} · ${item.hemLabel} · $${item.price}</small>
      </div>
      <button class="keep" data-key="keep${i}" data-keep="${i}" aria-pressed="${kept === i}" ${ready ? '' : 'disabled'}>${kept === i ? 'Kept' : 'Keep'} ${letter(i)}</button>
    </div>`
  ).join('');

  const diff = items[0].price - items[1].price;
  const hiddenSide = mode === 'a' ? 1 : mode === 'b' ? 0 : null;
  const recover = hiddenSide !== null && ['idle', 'error'].includes(slots[hiddenSide].phase)
    ? `<button id="recover" data-side-index="${hiddenSide}">Show ${letter(hiddenSide)} to ${slots[hiddenSide].phase === 'error' ? 'retry' : 'preview'} →</button>`
    : '';

  $('hem-note').textContent = hemSummary(items, Boolean($('stage').querySelector('.hem')));

  $('decision').innerHTML = kept === null
    ? `<p class="label">Price &amp; cut check</p>
       <h2>${letter(diff < 0 ? 0 : 1)} costs $${Math.abs(diff)} less.</h2>
       <p>${ready ? 'Choose Keep A or Keep B, then pick the reason that decided it.' : recovery(slots)}</p>${recover}`
    : `<div class="line"><span class="label">Your pick · ${letter(kept)}</span><button id="undo">Undo</button></div>
       <h2>${items[kept].name} · $${items[kept].price}</h2>
       <p>$${Math.abs(diff)} ${items[kept].price < items[1 - kept].price ? 'less' : 'more'} than ${letter(1 - kept)} · ${items[kept].hemLabel} (${items[kept].cut}). What decided it?</p>
       <div id="reasons">${Hemline.reasons.map(r => `<button data-key="${r}" data-reason="${r}" aria-pressed="${reason === r}">${r}</button>`).join('')}</div>
       <button id="next">Keep ${letter(kept)} &amp; try another ${letter(1 - kept)} →</button>`;

  document.querySelectorAll('[data-fault]').forEach(b => {
    b.disabled = [...b.dataset.fault].some(i => slots[i].phase === 'pending');
  });

  $('notice').textContent = slots.map((s, i) => letter(i) + ' ' + items[i].name + ' ' + s.phase).join('. ') +
    (kept === null ? '' : '. Kept ' + letter(kept) + (reason ? ' ' + reason : ''));

  if (focus) ($(focus) || document.querySelector('[data-key="' + focus + '"]'))?.focus({ preventScroll: true });
}

function recovery(slots) {
  const errors = slots.filter(s => s.phase === 'error').length;
  if (errors === 2) return 'Both previews failed. Retry either side independently.';
  if (errors === 1) {
    const i = slots.findIndex(s => s.phase === 'error');
    return letter(i) + ' failed. Retry ' + letter(i) + '. ' + (slots[1 - i].phase === 'ready'
      ? letter(1 - i) + ' stays ready.'
      : 'Both previews are needed to choose.');
  }
  const pending = slots.filter(s => s.phase === 'pending').length;
  if (pending > 0) return 'Preview in progress. Cancel either side or wait for completion.';
  return 'Both previews must be ready to choose.';
}

function switchTransport(nextTransport) {
  if (nextTransport === transport) return;
  if (nextTransport === 'api' && !canUseLocalApi) return;
  transport = nextTransport;
  session.setAdapter(transport === 'api' ? apiAdapter : offlineAdapter);
  start();
}

document.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button || button.disabled) return;
  const d = button.dataset;

  if (button.id === 'delete') {
    session.clear();
  }
  if (button.id === 'toggle-mode') {
    switchTransport(transport === 'api' ? 'offline' : 'api');
    $('toggle-mode').focus({ preventScroll: true });
  }
  if (d.switchOffline) {
    switchTransport('offline');
    document.querySelector('[data-mode="both"]')?.focus({ preventScroll: true });
  }
  if (button.id === 'recover') {
    mode = 'both';
    paint(session.snapshot());
    document.querySelector('[data-render="' + d.sideIndex + '"]')?.focus();
  }
  if (button.id === 'restart') {
    session.restart();
    start();
    document.querySelector('[data-mode="both"]')?.focus();
  }
  if (button.id === 'swap') session.swap();
  if (button.id === 'guide') {
    button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
    paint(session.snapshot());
  }
  if (d.fault) {
    mode = 'both';
    for (const i of d.fault) {
      session.discard(+i);
      session.render(+i, true);
    }
    document.querySelector('[data-key="slot' + d.fault[0] + '"]')?.focus();
  }
  if (button.id === 'undo') {
    session.keep(null);
    document.querySelector('[data-keep]')?.focus();
  }
  if (button.id === 'next') {
    const { slots, kept } = session.snapshot();
    const other = 1 - kept;
    const list = Hemline.catalog;
    const from = list.indexOf(find(slots[other].id));
    const next = list.slice(from + 1).concat(list.slice(0, from)).find(x => x.id !== slots[kept].id);
    mode = 'both';
    session.select(other, next.id);
    session.render(other);
    document.querySelector('[data-mode="both"]')?.focus();
  }
  if (d.mode) {
    mode = d.mode;
    paint(session.snapshot());
  }
  if (d.pick && session.select(+d.index, d.pick)) {
    if (mode !== 'both' && mode !== 'ab'[+d.index]) mode = 'both';
    session.render(+d.index);
  }
  if (d.render) session.render(+d.render);
  if (d.cancel && session.cancel(+d.cancel)) {
    document.querySelector('[data-render="' + d.cancel + '"]')?.focus({ preventScroll: true });
  }
  if (d.drop && session.discard(+d.drop)) {
    document.querySelector('[data-render="' + d.drop + '"]')?.focus({ preventScroll: true });
  }
  if (d.keep) session.keep(+d.keep);
  if (d.reason) {
    const { kept, reason } = session.snapshot();
    session.keep(kept, reason === d.reason ? '' : d.reason);
  }
});

$('divider').addEventListener('input', position);
window.addEventListener('pagehide', () => session.clear());

// Fitting lab is served by node project/server.js. Opened from file://, show how to start it instead.
function setupLabEntry() {
  if (canUseLocalApi) return;
  $('lab-link').hidden = true;
  $('lab-hint').hidden = false;
  $('lab-nav').setAttribute('href', '#lab-entry');
  $('lab-nav').setAttribute('aria-describedby', 'lab-hint');
}

function start() {
  session.render(0);
  session.render(1);
}
setupLabEntry();
start();
