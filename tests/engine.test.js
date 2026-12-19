'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createSession, offline} = require('../engine.js');
function rig() {
  const jobs = [], released = [];
  const s = createSession({render:({item,signal}) => new Promise((resolve,reject) => {
    const url = item.id + jobs.length;
    jobs.push({signal,reject,done:() => resolve({url,release:() => released.push(url)})});
  })});
  return {s,jobs,released};
}
test('distinct built-ins, no uploads, no duplicate work or premature choice', async () => {
  const {s,jobs} = rig();
  for (const id of ['box','trench','file:///photo',null]) assert.equal(s.select(0,id),false);
  assert.equal(s.select(3,'wrap'), false);
  const a = s.render(0);
  assert.equal(await s.render(0),false);
  assert.equal(s.keep(0),false);
  jobs[0].done(); await a;
  const copy = s.snapshot();
  copy.slots[0].id = 'other';
  assert.equal(s.snapshot().slots[0].id,'trench');
  assert.equal(await s.render(0),false);
});
test('failure is isolated, retry preserves the other URL, replacing clears the decision', async () => {
  const {s,jobs,released} = rig();
  const both = Promise.all([s.render(0),s.render(1)]);
  jobs[1].reject(new Error('private detail'));
  jobs[0].done();
  assert.deepEqual(await both,[true,false]);
  assert.equal(s.snapshot().slots[1].phase,'error');
  assert.ok(!JSON.stringify(s.snapshot()).includes('private'));
  const b = s.render(1);
  jobs[2].done(); await b;
  assert.equal(s.keep(1,'Price'),true);
  assert.equal(s.keep(0,'random text'),false);
  assert.equal(s.snapshot().reason,'Price');
  s.select(1,'wrap');
  assert.deepEqual(released,['box2']);
  assert.equal(s.snapshot().slots[0].url,'trench0');
  assert.equal(s.snapshot().kept,null);
  assert.equal(s.snapshot().reason,'');
  s.clear(); s.clear();
  assert.deepEqual(released,['box2','trench0']);
});
test('late resolution after replacement cannot overwrite newer preview', async () => {
  const {s,jobs,released} = rig();
  const old = s.render(0);
  s.select(0,'jean');
  assert.ok(jobs[0].signal.aborted);
  const next = s.render(0);
  jobs[1].done(); await next;
  jobs[0].done(); await old;
  assert.deepEqual(released,['trench0']);
  assert.equal(s.snapshot().slots[0].url,'jean1');
});
test('clear aborts both jobs and late success or error cannot revive a restarted session', async () => {
  const {s,jobs,released} = rig();
  const old = Promise.all([s.render(0),s.render(1)]);
  s.clear();
  assert.ok(jobs.every(j => j.signal.aborted));
  assert.ok(s.snapshot().slots.every(x => x.id === null && x.url === null));
  assert.equal(await s.render(1),false);
  assert.equal(s.select(1,'wrap'),false);
  s.restart();
  const fresh = s.snapshot();
  jobs[0].done(); jobs[1].reject(new Error());
  await old;
  assert.deepEqual(s.snapshot(),fresh);
  assert.deepEqual(released,['trench0']);
});
test('offline SVG Blob is released, failures recover, pending timer stops', async () => {
  const {resolveObjectURL} = require('node:buffer');
  const s = createSession(offline(() => '<svg/>',1));
  assert.equal(await s.render(0,true),false);
  assert.equal(await s.render(0),true);
  const url = s.snapshot().slots[0].url;
  assert.equal(resolveObjectURL(url).type,'image/svg+xml');
  const pending = s.render(1);
  s.clear();
  assert.equal(await pending,false);
  assert.equal(resolveObjectURL(url),undefined);
});
test('invalid adapter response and drawing errors are recoverable', async () => {
  for (const adapter of [{render:() => null},offline(() => { throw new Error(); },1)]) {
    const s = createSession(adapter);
    assert.equal(await s.render(1),false);
    assert.equal(s.snapshot().slots[1].phase,'error');
  }
});
test('two failed slots recover independently and swap tracks a garment, its reason and image', async () => {
  const {s,jobs,released}=rig();
  const first=Promise.all([s.render(0),s.render(1)]);
  jobs[1].reject(new Error()); jobs[0].reject(new Error());
  await first;
  assert.deepEqual(s.snapshot().slots.map(x=>x.phase),['error','error']);
  const b=s.render(1);
  assert.equal(await s.render(1),false);
  assert.equal(s.swap(),false);
  jobs[2].done(); await b;
  assert.equal(s.keep(1),false);
  const a=s.render(0);
  jobs[3].done(); await a;
  s.keep(1,'Price'); s.keep(1);
  assert.equal(s.snapshot().reason,'Price');
  assert.equal(s.swap(),true);
  const snap=s.snapshot();
  assert.deepEqual([snap.kept,snap.reason,snap.slots[0].id,snap.slots[0].url],[0,'Price','box','box2']);
  assert.deepEqual(released,[]);
  s.keep(1);
  assert.equal(s.snapshot().reason,'');
  s.clear();
  assert.deepEqual(released,['box2','trench3']);
  assert.equal(s.swap(),false);
});
test('late single-slot success is released after discard, including when the same coat is redrawn', async () => {
  const {s,jobs,released}=rig();
  const stale=s.render(0);
  const sibling=s.render(1);
  jobs[1].done(); await sibling;
  s.discard(0);
  const next=s.render(0);
  jobs[2].done(); await next;
  const before=s.snapshot();
  jobs[0].done(); await stale;
  assert.deepEqual(s.snapshot(),before);
  assert.deepEqual(released,['trench0']);
});
test('both late successes are released exactly once after full delete', async () => {
  const {s,jobs,released}=rig();
  const both=Promise.all([s.render(0),s.render(1)]);
  s.clear();
  const empty=s.snapshot();
  jobs[1].done(); jobs[0].done();
  await both;
  assert.deepEqual(s.snapshot(),empty);
  assert.deepEqual(released.sort(),['box1','trench0']);
});
