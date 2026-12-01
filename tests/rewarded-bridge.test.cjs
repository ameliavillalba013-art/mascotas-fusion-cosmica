'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const file = path.join(__dirname, '..', 'rewarded-bridge.js');
const showRewarded = fs.existsSync(file) ? require(file).showRewarded : undefined;

test('the load deadline stops once the SDK reports the ad is on screen', async () => {
  const host = new EventTarget();
  host.FusionNativeAds = { showRewarded(id) {
    const opened = new Event('fusion-ad-opened'); opened.detail = { id };
    host.dispatchEvent(opened);
    setTimeout(() => {
      const earned = new Event('fusion-ad-result'); earned.detail = { id, earned: true };
      host.dispatchEvent(earned);
    }, 25);
  } };
  const result = await showRewarded(host, { id: 'long-video', placement: 'revive' }, { loadTimeoutMs: 5 });
  assert.equal(result.earned, true, 'a valid long video must not lose its promised reward');
});

test('an unresponsive native provider cannot freeze the game indefinitely', async () => {
  const host = new EventTarget();
  let cancelledId;
  host.FusionNativeAds = { showRewarded() {}, cancelRewarded(id) { cancelledId = id; } };
  let resultCount = 0;
  const result = await Promise.race([
    showRewarded(host, { id: 'timeout', placement: 'pack' }, { loadTimeoutMs: 5 }).then(value => { resultCount++; return value; }),
    new Promise(resolve => setTimeout(() => resolve({ reason: 'hung' }), 50))
  ]);
  assert.equal(result.reason, 'timeout');
  assert.equal(result.earned, false);
  assert.equal(cancelledId, 'timeout');
  const late = new Event('fusion-ad-result');
  late.detail = { id: 'timeout', earned: true };
  host.dispatchEvent(late);
  await Promise.resolve();
  assert.equal(resultCount, 1, 'a late event must not change the completed result');
});

test('native loading exceptions fail closed rather than generating a reward', async () => {
  const host = new EventTarget();
  host.FusionNativeAds = { showRewarded() { throw new Error('no fill'); } };
  const result = await showRewarded(host, { id: 'failed', placement: 'pack' });
  assert.equal(result.earned, false);
  assert.equal(result.reason, 'failed');
});

test('a dismissed native ad is not an earned ad', async () => {
  const host = new EventTarget();
  host.FusionNativeAds = { showRewarded(id) {
    const event = new Event('fusion-ad-result');
    event.detail = { id, earned: false, reason: 'dismissed' };
    host.dispatchEvent(event);
  } };
  assert.equal((await showRewarded(host, { id: 'skip', placement: 'revive' })).earned, false);
});

test('only the matching terminal earned callback can grant a reward, not show() returning', async () => {
  const host = new EventTarget();
  let sent;
  host.FusionNativeAds = { showRewarded(id, placement) { sent = { id, placement }; return true; } };
  let finished = false;
  const pending = showRewarded(host, { id: 'current', placement: 'revive' }).then(result => { finished = true; return result; });
  await Promise.resolve();
  assert.deepEqual(sent, { id: 'current', placement: 'revive' });
  assert.equal(finished, false, 'display initiation is not an earned reward');
  function event(detail) { const e = new Event('fusion-ad-result'); e.detail = detail; host.dispatchEvent(e); }
  event({ id: 'old', earned: true });
  await Promise.resolve();
  assert.equal(finished, false, 'ignore callbacks from an old ad');
  event({ id: 'current', earned: true });
  assert.equal((await pending).earned, true);
});

test('without the native Android ad provider there is no invented video or reward', async () => {
  assert.equal(typeof showRewarded, 'function', 'missing fail-closed native-ad boundary');
  const result = await showRewarded({}, { id: 'one', placement: 'revive' });
  assert.equal(result.earned, false);
  assert.equal(result.reason, 'unavailable');
});
