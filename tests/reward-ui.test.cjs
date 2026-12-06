'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

// Lightweight DOM/physics TEST DOUBLES: executes the actual page wiring, not a phone/SDK test.
function page(search = '', native) {
  const nodes = new Map();
  const context2d = new Proxy({}, { get: (_, key) => key === 'createRadialGradient'
    ? () => ({ addColorStop() {} }) : () => {} });
  function element(id = '') {
    const classes = new Set();
    const listeners = {};
    return { id, textContent: '', innerHTML: '', hidden: false, disabled: false, style: {}, dataset: {},
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c),
        toggle(c, on) { if (on) classes.add(c); else classes.delete(c); } },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      click() { const e = { target: this, currentTarget: this, preventDefault() { this.prevented = true; } };
        for (const fn of listeners.click || []) fn(e); return e; },
      dispatch(type, extra = {}) { for (const fn of listeners[type] || []) fn({ clientX: 120, ...extra }); },
      getContext: () => context2d, getBoundingClientRect: () => ({ width: 296, height: 430, left: 0 }),
      setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; }, appendChild() {}, focus() {} };
  }
  for (const match of html.matchAll(/id="([^"]+)"/g)) nodes.set(match[1], element(match[1]));
  const closeButtons = Array.from(html.matchAll(/<button\b[^>]*data-close="([^"]+)"[^>]*>/g), match => {
    const button = element();
    button.setAttribute('data-close', match[1]);
    return button;
  });
  const storage = new Map();
  const intervals = new Map();
  const events = new Map();
  const world = { bodies: [] };
  const sandbox = { console, URLSearchParams, Date, Math, JSON, performance: { now: () => 0 },
    location: { search, href: 'http://localhost/' + search, assign(url) { this.assigned = url; } },
    navigator: {}, devicePixelRatio: 1, FusionNativeAds: native,
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) },
    document: { getElementById: id => nodes.get(id), createElement: () => element(),
      querySelectorAll: selector => selector === '[data-close]' ? closeButtons : [] },
    addEventListener(type, fn) { (events.get(type) || events.set(type, new Set()).get(type)).add(fn); },
    removeEventListener(type, fn) { events.get(type)?.delete(fn); },
    dispatchEvent(e) { for (const fn of events.get(e.type) || []) fn(e); },
    setTimeout: () => 1, clearTimeout() {},
    setInterval(fn) { const id = intervals.size + 1; intervals.set(id, fn); return id; },
    clearInterval(id) { intervals.delete(id); }, requestAnimationFrame() {},
    AudioContext: class { constructor() { this.state = 'running'; } },
    FusionRules: require('../game-rules.js'), FusionRewarded: require('../rewarded-bridge.js'),
    Matter: { Engine: { create: () => ({ world, gravity: {} }), update() {} },
      World: { add(w, bodies) { w.bodies.push(...(Array.isArray(bodies) ? bodies : [bodies])); },
        remove(w, bodies) { const remove = Array.isArray(bodies) ? bodies : [bodies]; w.bodies = w.bodies.filter(b => !remove.includes(b)); } },
      Bodies: { rectangle: () => ({}), circle: (x, y) => ({ position: { x, y }, velocity: { y: 0 } }) },
      Body: {}, Events: { on() {} } } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(match[1], sandbox);
  vm.runInContext('soundOn = false', sandbox);
  return { nodes, closeButtons, storage, sandbox, tick() { for (const fn of intervals.values()) fn(); },
    run: code => vm.runInContext(code, sandbox) };
}

test('trial entry shell has the new worker version and responsive touch targets', () => {
  const worker = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(worker.includes("fc-offline-v7-trial-entry"), 'trial shell needs v7 cache');
  assert.ok(html.includes('#trialEntryModal { z-index: 1000; }'), 'choice must appear above existing modals');
  assert.ok(html.includes('.price-btn { min-height: 44px; white-space: normal; }'));
});

test('demo labels describe a reward simulation, explicitly not a video', () => {
  const p = page('?prueba=1');
  assert.equal(p.nodes.get('trialEntryModal').classList.contains('open'), false);
  assert.match(p.nodes.get('watchPackAdBtn').textContent, /Probar recompensa/);
  assert.doesNotMatch(p.nodes.get('reviveVideoBtn').textContent, /video/i);
  assert.match(html, /id="demoRewardTitle">🧪 Simulación de recompensa/);
  assert.match(html, /No se reproduce ningún video/);
});

test('native provider at launch suppresses welcome and dynamic arrival/removal is honored', async () => {
  const p = page('?prueba=0');
  assert.equal(page('', { showRewarded() {} }).nodes.get('trialEntryModal').classList.contains('open'), false);
  assert.equal(page('', { showRewarded: true }).nodes.get('trialEntryModal').classList.contains('open'), true);
  let call;
  p.sandbox.FusionNativeAds = { showRewarded(id, placement) { call = { id, placement }; } };
  let earned = 0;
  const pending = p.sandbox.showRewardedVideoAd(() => earned++, 'pack');
  assert.equal(call.placement, 'pack');
  assert.equal(earned, 0);
  assert.equal(p.run('gameRules.state.packVideosWatched'), 0);
  p.sandbox.dispatchEvent({ type: 'fusion-ad-result', detail: { id: call.id, earned: true } });
  await pending;
  assert.equal(earned, 1);
  assert.equal(p.run('gameRules.state.packVideosWatched'), 1);
  delete p.sandbox.FusionNativeAds;
  await p.sandbox.showRewardedVideoAd(() => earned++, 'pack');
  assert.equal(earned, 1);
  assert.equal(p.run('gameRules.state.packVideosWatched'), 1);
  assert.equal(p.nodes.get('trialEntryModal').classList.contains('open'), true);
  assert.doesNotMatch(p.nodes.get('watchPackAdBtn').textContent, /video/i);
});

test('trial actions and mode links cannot switch or dismiss during a pending reward', async () => {
  const p = page('?prueba=1');
  const pending = p.sandbox.showRewardedVideoAd(() => {}, 'pack');
  assert.ok(p.run('gameRules.state.pending'));
  assert.equal(p.nodes.get('demoModeLink').click().prevented, true);
  assert.equal(p.nodes.get('startTrialBtn').click().prevented, true);
  p.run("openModal('trialEntryModal')");
  p.nodes.get('continueNormalBtn').click();
  assert.equal(p.nodes.get('trialEntryModal').classList.contains('open'), true);
  p.nodes.get('demoRewardCancel').onclick();
  await pending;
  assert.equal(p.run('gameRules.state.pending'), null);
  assert.equal(p.run('gameRules.state.packVideosWatched'), 0);
});

test('pending reward blocks sound changes; cancellation restores sound activation', async () => {
  const p = page('?prueba=1');
  const button = p.nodes.get('soundBtn');
  const label = button.textContent;
  const pending = p.sandbox.showRewardedVideoAd(() => assert.fail('cancel must not earn'), 'pack');
  assert.ok(p.run('gameRules.state.pending'));
  button.click();
  assert.equal(p.run('soundOn'), false);
  assert.equal(button.textContent, label);
  p.nodes.get('demoRewardCancel').onclick();
  await pending;
  assert.equal(p.run('gameRules.state.pending'), null);
  assert.equal(p.nodes.get('demoRewardModal').classList.contains('open'), false);
  button.click();
  assert.equal(p.run('soundOn'), true);
  assert.equal(button.textContent, '🔊');
});

for (const [buttonId, modalId] of [
  ['openShopBtn', 'shopModal'], ['morePowersLink', 'shopModal'], ['openGuideBtn', 'guideModal']
]) {
  test(`pending reward blocks ${buttonId}; cancellation restores opening`, async () => {
    const p = page('?prueba=1');
    const pending = p.sandbox.showRewardedVideoAd(() => assert.fail('cancel must not earn'), 'pack');
    assert.ok(p.run('gameRules.state.pending'));
    p.nodes.get(buttonId).click();
    assert.equal(p.nodes.get(modalId).classList.contains('open'), false);
    p.nodes.get('demoRewardCancel').onclick();
    await pending;
    assert.equal(p.run('gameRules.state.pending'), null);
    p.nodes.get(buttonId).click();
    assert.equal(p.nodes.get(modalId).classList.contains('open'), true);
  });
}

test('pending reward blocks every actual data-close button; cancellation restores dismissal', async t => {
  const count = page('?prueba=1').closeButtons.length;
  assert.ok(count > 0, 'must wire actual HTML data-close buttons');
  for (let index = 0; index < count; index++) {
    await t.test(`data-close button ${index}`, async () => {
      const p = page('?prueba=1');
      const button = p.closeButtons[index];
      const modalId = button.getAttribute('data-close');
      p.run(`openModal(${JSON.stringify(modalId)})`);
      const pending = p.sandbox.showRewardedVideoAd(() => assert.fail('cancel must not earn'), 'pack');
      assert.ok(p.run('gameRules.state.pending'));
      button.click();
      assert.equal(p.nodes.get(modalId).classList.contains('open'), true);
      p.nodes.get('demoRewardCancel').onclick();
      await pending;
      assert.equal(p.run('gameRules.state.pending'), null);
      assert.equal(p.nodes.get(modalId).classList.contains('open'), true);
      button.click();
      assert.equal(p.nodes.get(modalId).classList.contains('open'), false);
    });
  }
});

test('demo cancellation earns nothing; two completed steps still grant +2 of each power', async () => {
  const p = page('?prueba=1');
  const before = p.run('JSON.stringify(powers)');
  p.nodes.get('watchPackAdBtn').click();
  p.nodes.get('demoRewardCancel').onclick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(p.run('JSON.stringify(powers)'), before);
  for (let step = 1; step <= 2; step++) {
    p.nodes.get('openShopBtn').click();
    p.nodes.get('watchPackAdBtn').click();
    p.tick(); p.tick();
    assert.ok(p.run('gameRules.state.pending'));
    p.tick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(p.run('gameRules.state.packVideosWatched'), step === 1 ? 1 : 0);
    assert.equal(p.run('gameRules.state.pending'), null);
    assert.equal(p.nodes.get('demoRewardModal').classList.contains('open'), false);
    assert.equal(p.nodes.get('shopModal').classList.contains('open'), step === 1);
  }
  assert.equal(p.run('JSON.stringify(powers)'), '{"shake":4,"small":4,"evolve":4}');
  assert.equal(p.storage.has('fc_economy_v2'), false);
});

test('fresh normal launch explicitly offers a NEW separate trial, without enabling it', () => {
  const p = page();
  assert.ok(p.nodes.get('trialEntryModal')?.classList.contains('open'), 'normal launch must open trial choice');
  assert.equal(p.run('demoMode'), false);
  assert.equal(p.storage.has('fc_economy_demo_v1'), false);
  assert.ok(p.nodes.has('startTrialBtn'));
  assert.ok(p.nodes.has('continueNormalBtn'));
});

test('normal no-provider reward opens the choice without consuming or promising a video', async () => {
  const p = page('?prueba=0');
  assert.equal(p.nodes.get('trialEntryModal').classList.contains('open'), false);
  assert.doesNotMatch(p.nodes.get('watchPackAdBtn').textContent, /video/i);
  p.run('gameRules.lose()');
  const before = p.run('JSON.stringify({state:gameRules.state,powers,score})');
  await p.run('showRewardedVideoAd(() => { throw new Error("must not earn"); })');
  assert.equal(p.run('JSON.stringify({state:gameRules.state,powers,score})'), before);
  assert.match(p.nodes.get('toastBanner').textContent, /No hay anuncios reales/);
  assert.equal(p.nodes.get('trialEntryModal').classList.contains('open'), true);
  p.nodes.get('continueNormalBtn').click();
  assert.equal(p.nodes.get('trialEntryModal').classList.contains('open'), false);
  assert.equal(p.run('JSON.stringify({state:gameRules.state,powers,score})'), before);
});

test('trial choice blocks actual arena and power handlers and continue preserves a live board', () => {
  const p = page();
  p.run('World.add(engine.world, createOrbBody(100, 200, 0)); score = 50; dropTimer = 99');
  const before = p.run('JSON.stringify({bodies:engine.world.bodies,powers,score,dropTimer,canDrop})');
  p.nodes.get('arenaWrapper').dispatch('pointerup');
  p.nodes.get('btnRemoveSmall').click();
  assert.equal(p.run('JSON.stringify({bodies:engine.world.bodies,powers,score,dropTimer,canDrop})'), before);
  p.nodes.get('continueNormalBtn').click();
  assert.equal(p.nodes.get('trialEntryModal').classList.contains('open'), false);
  assert.equal(p.run('JSON.stringify({bodies:engine.world.bodies,powers,score,dropTimer,canDrop})'), before);
});
