'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('install fetches a fresh app shell instead of copying stale HTTP-cache assets', async () => {
  const handlers = new Map();
  let requested;
  let completed;
  let skippedWaiting = false;
  const origin = 'https://example.test/mascotas-fusion-cosmica/';
  const self = {
    location: {href: origin + 'sw.js', origin: new URL(origin).origin},
    addEventListener(name, handler) { handlers.set(name, handler); },
    skipWaiting() { skippedWaiting = true; return Promise.resolve(); }
  };
  const caches = {
    async open() { return {async addAll(requests) { requested = requests; }}; }
  };
  vm.runInNewContext(readFileSync(path.join(__dirname,'..','sw.js'),'utf8'), {self,caches,URL,Request,Set,Promise});
  handlers.get('install')({waitUntil(promise) { completed = promise; }});
  await completed;
  assert.ok(requested.length > 0);
  assert.ok(requested.every(request => request instanceof Request && request.cache === 'reload'), 'every precache request must bypass the existing HTTP cache');
  assert.ok(requested.every(request => request.url.startsWith(origin)), 'only local app assets are precached');
  assert.ok(requested.some(request => request.url.endsWith('/visual-renderer.js')));
  assert.ok(requested.some(request => request.url.endsWith('/visual-style.css')));
  assert.equal(skippedWaiting,true);
});
