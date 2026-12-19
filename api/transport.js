'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {parseEnv} = require('node:util');
const {PreviewError} = require('./previews');
const {ORIGIN, CREATE, UPLOAD} = require('./clothsy');

const unavailable = () => new PreviewError(503, 'Clothsy configuration unavailable. Use local simulation.');

// No working-directory search, ambient variables, browser secrets or startup read.
function configPath(project, standalone) {
  const parent = path.dirname(project);
  if (path.basename(parent) === 'hackthefashion' && path.basename(project) === 'project') {
    return path.join(parent, '.env');
  }
  if (standalone === true) return path.join(project, '.env');
  throw unavailable();
}

async function readServerKey(standalone, files = fs) {
  try {
    const file = configPath(path.dirname(__dirname), standalone);
    const stat = await files.lstat(file);
    if (!stat.isFile() || stat.size > 65536) throw unavailable();
    const value = parseEnv(await files.readFile(file, 'utf8')).CLOTHSY_API_KEY;
    if (typeof value === 'string' && /^[\x21-\x7e]{1,4096}$/.test(value)) return value;
  } catch { /* Do not disclose paths, parser messages or credentials. */ }
  throw unavailable();
}

// One closure per fitting. Resolve the credential only at the first authorized
// upload and drop the closure on completion, failure, deletion or expiry.
function createTransport({standalone = false, readKey = () => readServerKey(standalone),
                          fetchImpl = globalThis.fetch} = {}) {
  let key;
  return async function send(url, {method, headers, body, signal}) {
    signal.throwIfAborted();
    const endpoint = new URL(url);
    const uploadOrCreate = method === 'POST' && (url === UPLOAD || url === CREATE);
    const poll = method === 'GET' && url.startsWith(CREATE + '/') &&
      /^[a-zA-Z0-9_-]{1,256}$/.test(url.slice(CREATE.length + 1));
    const image = method === 'GET' && endpoint.origin === ORIGIN &&
      !endpoint.username && !endpoint.password && endpoint.pathname.startsWith('/i/');
    if (!uploadOrCreate && !poll && !image) throw new PreviewError(502, 'Invalid service destination.');
    const outgoing = new Headers(image ? undefined : headers);
    if (!image) {
      key ??= await readKey();
      if (typeof key !== 'string' || !/^[\x21-\x7e]{1,4096}$/.test(key)) throw unavailable();
      outgoing.set('Authorization', 'Bearer ' + key);
    }
    signal.throwIfAborted();
    try {
      return await fetchImpl(url, {method, body, signal, headers:outgoing,
        redirect:'error', credentials:'omit', cache:'no-store'});
    } catch {
      signal.throwIfAborted();
      throw new PreviewError(502, 'Clothsy connection interrupted. Check job status before trying again.');
    }
  };
}

module.exports = {createTransport, configPath, readServerKey};
