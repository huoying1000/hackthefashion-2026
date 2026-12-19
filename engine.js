'use strict';
const Hemline = (() => {
  const catalog = Object.freeze([
    {
      id: 'trench',
      name: 'The Trench',
      color: 'Honey',
      price: 168,
      cut: 'Long · belted',
      hemLabel: 'Below knee',
      fitNote: 'Cinched A-line sweep',
      hex: '#b78652'
    },
    {
      id: 'box',
      name: 'The Crop',
      color: 'Oxblood',
      price: 112,
      cut: 'Short · boxy',
      hemLabel: 'Above hip',
      fitNote: 'Relaxed cropped block',
      hex: '#742b3e'
    },
    {
      id: 'wrap',
      name: 'The Wrap',
      color: 'Forest',
      price: 148,
      cut: 'Midi · tied',
      hemLabel: 'Above knee',
      fitNote: 'Draped cocoon waist',
      hex: '#365549'
    },
    {
      id: 'jean',
      name: 'The Utility',
      color: 'Indigo',
      price: 96,
      cut: 'Hip · straight',
      hemLabel: 'Mid hip',
      fitNote: 'Structured column cut',
      hex: '#3b5873'
    }
  ].map(Object.freeze));

  const reasons = Object.freeze(['Silhouette', 'Color', 'Price', 'Versatility']);

  function isSafePreviewUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return false;
    const trimmed = url.trim();
    if (trimmed.startsWith('blob:') || trimmed.startsWith('data:image/')) return true;
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
    if (typeof location !== 'undefined' && location.origin && location.origin !== 'null') {
      try {
        const parsed = new URL(trimmed, location.origin);
        return parsed.origin === location.origin;
      } catch {
        return false;
      }
    }
    return false;
  }

  function createSession(initialAdapter, onChange = () => {}) {
    let adapter = initialAdapter;
    let deleted = false;
    let kept = null;
    let reason = '';
    let lastCleanup = { previews: 0, serverDeletes: 0, cancelled: 0 };

    const empty = (id, note = '') => ({
      id,
      phase: 'idle',
      asset: null,
      job: null,
      error: null,
      note,
      serviceUnavailable: false
    });
    const defaults = () => catalog.slice(0, 2).map(item => empty(item.id));
    let slots = defaults();

    const snapshot = () => ({
      slots: slots.map(s => ({
        id: s.id,
        phase: s.phase,
        url: s.asset?.url || null,
        requestId: s.asset?.requestId || null,
        mode: s.asset?.mode || null,
        error: s.error,
        note: s.note,
        serviceUnavailable: s.serviceUnavailable
      })),
      kept,
      reason,
      deleted,
      lastCleanup: { ...lastCleanup }
    });

    const notify = () => onChange(snapshot());

    function release(s) {
      s.job?.abort();
      s.asset?.release();
      s.job = s.asset = null;
    }

    function forget() {
      kept = null;
      reason = '';
    }

    const valid = i => !deleted && (i === 0 || i === 1);

    function resetSlot(i, id, note = '') {
      const old = slots[i];
      slots[i] = empty(id, note);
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
      return valid(i) && resetSlot(i, slots[i].id, 'removed');
    }

    function cancel(i) {
      if (!valid(i) || slots[i].phase !== 'pending') return false;
      return resetSlot(i, slots[i].id, 'cancelled');
    }

    async function render(i, fail = false) {
      if (!valid(i)) return false;
      const s = slots[i];
      if (!['idle', 'error'].includes(s.phase)) return false;
      const job = new AbortController();
      s.job = job;
      s.phase = 'pending';
      s.error = null;
      s.note = '';
      s.serviceUnavailable = false;
      notify();
      const current = () => slots[i] === s && s.job === job && !job.signal.aborted;
      let asset;
      try {
        if (!current()) return false;
        asset = await adapter.render({
          item: catalog.find(x => x.id === s.id),
          signal: job.signal,
          fail: Boolean(fail)
        });
        if (!asset?.url || typeof asset.release !== 'function') throw new Error('Invalid preview');
      } catch (err) {
        if (typeof asset?.release === 'function') asset.release();
        if (!current()) return false;
        s.job = null;
        s.phase = 'error';
        // Never leak arbitrary internal error strings into snapshot; only accept explicit safe messages.
        s.error = typeof err?.publicError === 'string' && err.publicError.trim()
          ? err.publicError.trim().slice(0, 140)
          : null;
        s.serviceUnavailable = Boolean(err?.serviceUnavailable);
        notify();
        return false;
      }
      if (!current()) {
        asset.release();
        return false;
      }
      s.job = null;
      s.asset = asset;
      s.phase = 'ready';
      s.error = null;
      s.note = '';
      s.serviceUnavailable = false;
      notify();
      return true;
    }

    function swap() {
      if (deleted || !slots.every(s => s.phase === 'ready')) return false;
      slots.reverse();
      if (kept !== null) kept = 1 - kept;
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
      lastCleanup = {
        previews: old.filter(s => Boolean(s.asset?.url)).length,
        serverDeletes: old.filter(s => Boolean(s.asset?.requestId)).length,
        cancelled: old.filter(s => s.phase === 'pending').length
      };
      slots = [empty(null), empty(null)];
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

    function setAdapter(nextAdapter) {
      if (!nextAdapter || typeof nextAdapter.render !== 'function') return false;
      adapter = nextAdapter;
      if (deleted) return true;
      const old = slots;
      slots = old.map(s => empty(s.id));
      forget();
      old.forEach(release);
      notify();
      return true;
    }

    return { snapshot, select, discard, cancel, render, keep, swap, clear, restart, setAdapter };
  }

  function offline(draw, delay = 650) {
    return {
      kind: 'offline',
      render({ item, signal, fail }) {
        return new Promise((resolve, reject) => {
          if (signal.aborted) return reject(signal.reason);
          const timer = setTimeout(() => {
            signal.removeEventListener('abort', stop);
            if (fail) {
              const err = new Error('Simulated offline failure');
              err.publicError = 'Simulated offline failure.';
              return reject(err);
            }
            try {
              const blob = new Blob([draw(item)], { type: 'image/svg+xml' });
              const url = URL.createObjectURL(blob);
              let released = false;
              resolve({
                url,
                mode: 'offline-mock',
                requestId: null,
                release: () => {
                  if (released) return;
                  released = true;
                  URL.revokeObjectURL(url);
                }
              });
            } catch (error) {
              reject(error);
            }
          }, delay);
          function stop() {
            clearTimeout(timer);
            reject(signal.reason);
          }
          signal.addEventListener('abort', stop, { once: true });
        });
      }
    };
  }

  function localService(options = {}) {
    const endpoint = (options.endpoint || '/api/try-on').replace(/\/+$/, '');
    const personId = options.personId || 'mannequin';
    const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

    return {
      kind: 'local-api',
      async render({ item, signal, fail }) {
        if (!fetchImpl) {
          const err = new Error('Fetch unavailable');
          err.publicError = 'Browser fetch is unavailable. Use Offline mode.';
          err.serviceUnavailable = true;
          throw err;
        }
        let response;
        try {
          response = await fetchImpl(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              garmentId: item.id,
              personId,
              fail: Boolean(fail)
            }),
            signal
          });
        } catch (networkErr) {
          if (signal?.aborted) throw networkErr;
          const err = new Error('Local service unreachable');
          err.publicError = 'Local /api/try-on service unreachable. Retry or switch to Offline mode.';
          err.serviceUnavailable = true;
          throw err;
        }

        let payload = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        if (!response.ok) {
          const err = new Error('Try-on request failed');
          if (payload && typeof payload.error === 'string' && payload.error.trim()) {
            err.publicError = payload.error.trim().slice(0, 140);
          } else if (response.status === 404 || response.status === 405 || response.status === 501) {
            err.publicError = 'Local /api/try-on endpoint not found on this server. Switch to Offline mode.';
            err.serviceUnavailable = true;
          } else {
            err.publicError = `Mock service returned HTTP ${response.status}.`;
          }
          throw err;
        }

        if (!payload || typeof payload.imageUrl !== 'string' || !isSafePreviewUrl(payload.imageUrl)) {
          const err = new Error('Invalid preview payload');
          err.publicError = payload && typeof payload.error === 'string' && payload.error.trim()
            ? payload.error.trim().slice(0, 140)
            : 'Mock service returned an invalid preview response.';
          throw err;
        }

        const requestId = typeof payload.requestId === 'string' && payload.requestId.trim()
          ? payload.requestId.trim()
          : null;
        const mode = typeof payload.mode === 'string' && payload.mode.trim()
          ? payload.mode.trim()
          : 'mock';

        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          if (!requestId) return;
          try {
            fetchImpl(`${endpoint}/${encodeURIComponent(requestId)}`, {
              method: 'DELETE',
              keepalive: true
            }).catch(() => {});
          } catch {
            // Cleanup is best-effort and must never throw synchronously into UI state.
          }
        };

        return {
          url: payload.imageUrl,
          requestId,
          mode,
          release
        };
      }
    };
  }

  return { catalog, reasons, createSession, offline, localService };
})();
if (typeof module !== 'undefined') module.exports = Hemline;
