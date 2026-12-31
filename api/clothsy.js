'use strict';
const { setTimeout: delay } = require('node:timers/promises');
const { PreviewError, MAX_IMAGE } = require('./previews');

// https://clothsyai.fabricvton.com/docs/api/endpoints/create-try-on
// https://clothsyai.fabricvton.com/docs/api/endpoints/get-try-on
const ORIGIN = 'https://api.clothsyai.fabricvton.com';
const CREATE = ORIGIN + '/api/v1/tryons';
const UPLOAD = ORIGIN + '/api/v1/images';
const MAX_UPLOAD = 4_000_000;
const validId = value => typeof value === 'string' && /^img_\S{1,596}$/.test(value);
const invalid = () => new PreviewError(502, 'Preview service returned an unexpected response.');

async function readLimited(response, limit) {
  const length = Number(response.headers.get('content-length'));
  if (!response.body || length > limit) {
    await response.body?.cancel();
    throw invalid();
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) throw invalid();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function checkStatus(response, expected) {
  if (response.status === expected) return;
  if (response.status===422) {
    let code;
    try { code=JSON.parse((await readLimited(response,4096)).toString()).code; } catch {}
    const help=code==='PERSON_PHOTO_REJECTED'?'Choose a clearer photo of one adult.':
      code==='GARMENT_REJECTED'?'Choose a different garment.':'Choose different, clear images before sending again.';
    throw new PreviewError(422,'422 · '+help);
  }
  await response.body?.cancel();
  if (response.status === 429) throw new PreviewError(429, 'Preview service busy. Wait before retrying.');
  if ([400,403,413].includes(response.status)) {
    throw new PreviewError(422, 'These images cannot be used for a preview.');
  }
  if ([401,402,503].includes(response.status)) throw new PreviewError(503, 'Preview service unavailable.');
  throw invalid();
}

async function json(response, expected) {
  await checkStatus(response, expected);
  const bytes = await readLimited(response, 16 * 1024);
  try { return JSON.parse(bytes.toString('utf8')); }
  catch { throw invalid(); }
}

function signedImage(raw) {
  if (typeof raw!=='string' || !raw.startsWith(ORIGIN+'/i/') || /[\\#\s]/.test(raw)) throw invalid();
  let url;
  try { url = new URL(raw); } catch { throw invalid(); }
  // Accept only the documented first-party result shape. Never follow a redirect.
  if (url.origin !== ORIGIN || url.username || url.password || !/^\/i\/.+/.test(url.pathname) ||
      url.pathname!==raw.split('?')[0].slice(ORIGIN.length) || /%(?:2f|5c|00)/i.test(url.pathname)) throw invalid();
  return url.href;
}

// This protocol layer receives a private transport, so fixture tests need neither a
// credential nor a socket. Only previously approved, opaque image IDs are supported.
async function startTryOn(pair, { requestId, signal, send }) {
  if (pair?.consent !== true || !validId(pair.personImageId) || !validId(pair.garmentImageId)) {
    throw new PreviewError(422, 'Approved adult and garment images are required.');
  }
  const { personImageId, garmentImageId, consent } = pair;
  const body = JSON.stringify({ personImageId, garmentImageId, consent });
  const options = { redirect: 'error', signal };
  signal.throwIfAborted();
  const created = await json(await send(CREATE, {
    ...options, method: 'POST', body,
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId }
  }), 202);
  if (created?.status !== 'pending' || typeof created.id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,256}$/.test(created.id)) throw invalid();
  return created.id;
}

async function pollTryOn(id, { signal, send }) {
  if (typeof id!=='string' || !/^[A-Za-z0-9_-]{1,256}$/.test(id)) throw invalid();
  signal.throwIfAborted();
  const options = { redirect:'error', signal, method:'GET' };
  const job = await json(await send(CREATE + '/' + id, options), 200);
  if (job?.id !== id) throw invalid();
  if (job.status === 'pending') return null;
  if (job.status === 'failed') throw new PreviewError(502, 'Try-on failed. Choose another coat or retry.');
  if (job.status !== 'success') throw invalid();
  const image = await send(signedImage(job.resultUrl), options);
  await checkStatus(image, 200);
  const type = image.headers.get('content-type')?.split(';')[0].toLowerCase();
  if (!['image/png','image/jpeg','image/webp'].includes(type)) {
    await image.body?.cancel();
    throw invalid();
  }
  const bytes = await readLimited(image, MAX_IMAGE);
  if (!bytes.length) throw invalid();
  return { bytes, type };
}

async function runTryOn(pair, context) {
  const id = await startTryOn(pair, context);
  const { signal, wait = delay } = context;
  for (let i = 0; i < 36; i++) {
    await wait(2500, undefined, { signal });
    const image = await pollTryOn(id,context);
    if (image) return image;
  }
  throw new PreviewError(504, 'Preview timed out.');
}

// https://clothsyai.fabricvton.com/docs/api/endpoints/upload-image
// Only one multipart file per request. Do not retry ambiguous uploads.
function uploadType(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length>MAX_UPLOAD) {
    throw new PreviewError(413, 'Choose a non-empty image up to 4 MB.');
  }
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return 'image/jpeg';
  throw new PreviewError(415, 'Choose a JPEG or PNG image.');
}

async function uploadImage(bytes, role, {signal, send}) {
  signal.throwIfAborted();
  const type=uploadType(bytes);
  const body = new FormData();
  body.append('file', new Blob([bytes], {type}), role + (type==='image/png'?'.png':'.jpg'));
  const response = await send(UPLOAD, {method:'POST', body, signal, redirect:'error'});
  const data = await json(response, 201);
  if (!validId(data?.id) || typeof data.expiresAt!=='string' ||
      !(Date.parse(data.expiresAt)>Date.now())) throw invalid();
  return {id:data.id, expiresAt:data.expiresAt};
}

// Only the server-side lab builds this pair from two staged image files.
// The public comparison endpoint accepts catalog IDs and can never do so.
async function clothsyPreview(input, context) {
  if (input.personId === 'mannequin' || input.fail) {
    throw new PreviewError(422, 'Mannequin previews require mock mode. No live request was sent.');
  }
  if (input.consent !== true || !Buffer.isBuffer(input.model) || !Buffer.isBuffer(input.garment)) {
    throw new PreviewError(422, 'Two approved files are required.');
  }
  // Validate both before releasing either file.
  uploadType(input.model);
  uploadType(input.garment);
  const person = await uploadImage(input.model, 'person', context);
  const garment = await uploadImage(input.garment, 'garment', context);
  if (Date.parse(person.expiresAt)<=Date.now()) throw invalid();
  const id=await startTryOn({personImageId:person.id, garmentImageId:garment.id, consent:true}, context);
  return {id, uploadExpiresAt:{model:person.expiresAt,garment:garment.expiresAt}};
}

module.exports = { clothsyPreview, uploadImage, runTryOn, startTryOn, pollTryOn, signedImage, CREATE, ORIGIN, UPLOAD, MAX_UPLOAD };
