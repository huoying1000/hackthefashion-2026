'use strict';
const { setTimeout: delay } = require('node:timers/promises');
const draw = require('./mannequin');

const colors = new Map([
  ['trench', '#b78652'], ['box', '#742b3e'],
  ['wrap', '#365549'], ['jean', '#3b5873']
]);
const MAX_IMAGE = 4 * 1024 * 1024;

class PreviewError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== 3 || !Object.hasOwn(input, 'garmentId') ||
      !Object.hasOwn(input, 'personId') || !Object.hasOwn(input, 'fail') ||
      !colors.has(input.garmentId) || input.personId !== 'mannequin' || typeof input.fail !== 'boolean') {
    throw new PreviewError(400, 'Choose a catalog coat, the mannequin and a boolean failure flag.');
  }
  return input;
}

async function mockPreview({ garmentId, fail }, { signal }) {
  await delay(300, undefined, { signal });
  if (fail) throw new PreviewError(503, 'Simulated preview failed. Retry this coat.');
  const svg = draw({ id: garmentId, hex: colors.get(garmentId) });
  return { bytes: Buffer.from(svg), type: 'image/svg+xml' };
}

// Only finished images live here. No file system, request bodies or upstream URLs.
function createStore(ttlMs) {
  const items = new Map();
  let used = 0;
  function remove(id) {
    const item = items.get(id);
    if (!item) return;
    clearTimeout(item.timer);
    used -= item.bytes.length;
    items.delete(id);
  }
  function get(id) {
    if (items.get(id)?.expires <= Date.now()) remove(id);
    return items.get(id);
  }
  function put(id, image) {
    const size = image.bytes.length;
    if (size === 0 || size > MAX_IMAGE) throw new PreviewError(502, 'Invalid preview size.');
    if (items.size >= 64 || used + size > 24 * 1024 * 1024) {
      throw new PreviewError(503, 'Preview storage full. Remove an earlier preview and retry.');
    }
    const timer = setTimeout(() => remove(id), ttlMs);
    timer.unref();
    items.set(id, { bytes: image.bytes, type: image.type, expires: Date.now() + ttlMs, timer });
    used += size;
  }
  function clear() {
    for (const id of items.keys()) remove(id);
  }
  return { get, put, remove, clear };
}

module.exports = { validate, mockPreview, createStore, PreviewError, MAX_IMAGE };
