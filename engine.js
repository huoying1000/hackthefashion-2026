'use strict';
const Hemline = (() => {
  const catalog = Object.freeze([
    {id:'trench', name:'The Trench', color:'Honey', price:168, cut:'Long · belted', hex:'#b78652'},
    {id:'box', name:'The Crop', color:'Oxblood', price:112, cut:'Short · boxy', hex:'#742b3e'},
    {id:'wrap', name:'The Wrap', color:'Forest', price:148, cut:'Midi · tied', hex:'#365549'},
    {id:'jean', name:'The Utility', color:'Indigo', price:96, cut:'Hip · straight', hex:'#3b5873'}
  ].map(Object.freeze));
  const reasons = Object.freeze(['Silhouette', 'Color', 'Price', 'Versatility']);
  function createSession(adapter, onChange = () => {}) {
    let deleted = false, kept = null, reason = '';
    const empty = id => ({id, phase:'idle', asset:null, job:null});
    const defaults = () => catalog.slice(0,2).map(item => empty(item.id));
    let slots = defaults();
    const snapshot = () => ({
      slots:slots.map(s => ({id:s.id, phase:s.phase, url:s.asset?.url || null})),
      kept, reason, deleted
    });
    const notify = () => onChange(snapshot());
    function release(s) {
      s.job?.abort();
      s.asset?.release();
      s.job = s.asset = null;
    }
    function forget() { kept = null; reason = ''; }
    const valid = i => !deleted && (i === 0 || i === 1);
    function resetSlot(i, id) {
      const old = slots[i];
      slots[i] = empty(id);
      forget();
      release(old);
      notify();
      return true;
    }
    function select(i, id) {
      if (!valid(i) || slots.some(s => s.id === id) || !catalog.some(x => x.id === id)) return false;
      return resetSlot(i, id);
    }
    function discard(i) {
      return valid(i) && resetSlot(i, slots[i].id);
    }
    async function render(i, fail = false) {
      if (!valid(i)) return false;
      const s = slots[i];
      if (!['idle','error'].includes(s.phase)) return false;
      const job = new AbortController();
      s.job = job;
      s.phase = 'pending';
      notify();
      const current = () => slots[i] === s && s.job === job && !job.signal.aborted;
      let asset;
      try {
        if (!current()) return false;
        asset = await adapter.render({item:catalog.find(x => x.id === s.id), signal:job.signal, fail});
        if (!asset?.url || typeof asset.release !== 'function') throw new Error('Invalid preview');
      } catch {
        if (typeof asset?.release === 'function') asset.release();
        if (!current()) return false;
        s.job = null;
        s.phase = 'error';
        notify();
        return false;
      }
      if (!current()) { asset.release(); return false; }
      s.job = null;
      s.asset = asset;
      s.phase = 'ready';
      notify();
      return true;
    }
    function swap() {
      if (deleted || !slots.every(s => s.phase === 'ready')) return false;
      slots.reverse();
      if (kept !== null) kept = 1-kept;
      notify();
      return true;
    }
    function keep(i, why = i === kept ? reason : '') {
      if (deleted) return false;
      if (i === null) forget();
      else {
        if (!valid(i) || !slots.every(s => s.phase === 'ready') || (why !== '' && !reasons.includes(why))) return false;
        kept = i;
        reason = why;
      }
      notify();
      return true;
    }
    function clear() {
      if (deleted) return;
      deleted = true;
      const old = slots;
      slots = [empty(null),empty(null)];
      forget();
      old.forEach(release);
      notify();
    }
    function restart() {
      if (!deleted) return;
      deleted = false;
      slots = defaults();
      notify();
    }
    return {snapshot,select,discard,render,keep,swap,clear,restart};
  }

  function offline(draw, delay = 650) {
    return {render({item, signal, fail}) {
      return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', stop);
          if (fail) return reject(new Error('Simulated failure'));
          try {
            const blob = new Blob([draw(item)], {type:'image/svg+xml'});
            const url = URL.createObjectURL(blob);
            resolve({url, release:() => URL.revokeObjectURL(url)});
          } catch (error) { reject(error); }
        }, delay);
        function stop() { clearTimeout(timer); reject(signal.reason); }
        signal.addEventListener('abort', stop, {once:true});
      });
    }};
  }
  return {catalog, reasons, createSession, offline};
})();
if (typeof module !== 'undefined') module.exports = Hemline;
