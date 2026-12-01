'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Test the production rules, not a substitute implementation.
const rulesPath = path.join(__dirname, '..', 'game-rules.js');
const createRules = fs.existsSync(rulesPath) ? require(rulesPath).createRules : undefined;

for (const earned of [false, undefined, null, 1, 'true']) {
  test(`an unearned/cancelled ad (${String(earned)}) never revives or spends an opportunity`, () => {
    const rules = createRules();
    rules.lose();
    const request = rules.requestReward('revive');
    assert.equal(rules.finishReward(request.id, earned).ok, false);
    assert.equal(rules.state.revivesUsed, 0);
    assert.equal(rules.state.phase, 'lost');
  });
}

test('a duplicated earned callback grants a pack video only once', () => {
  const rules = createRules();
  const request = rules.requestReward('pack');
  assert.equal(rules.finishReward(request.id, true).reward, 'pack-progress');
  assert.equal(rules.finishReward(request.id, true).ok, false);
  assert.equal(rules.state.packVideosWatched, 1);
});

test('concurrent ad requests and unknown placements are rejected', () => {
  const rules = createRules();
  assert.equal(rules.requestReward('unknown').ok, false);
  const request = rules.requestReward('pack');
  assert.equal(rules.requestReward('pack').ok, false);
  assert.equal(rules.finishReward('wrong-id', true).ok, false);
  assert.equal(rules.state.pending.id, request.id);
});

test('ad request ids cannot collide between two page instances', () => {
  const a = createRules();
  const b = createRules();
  const requestA = a.requestReward('pack');
  const requestB = b.requestReward('pack');
  assert.notEqual(requestA.id, requestB.id);
  assert.equal(b.finishReward(requestA.id, true).ok, false);
});

test('two level-ten figures merge into a giant and win; no other merge wins', () => {
  const rules = createRules();
  assert.equal(rules.merge(8, 8), 9);
  assert.equal(rules.state.phase, 'playing');
  assert.equal(rules.merge(9, 8), null);
  assert.equal(rules.merge(9, 9), 10);
  assert.equal(rules.state.phase, 'won');
  assert.equal(rules.merge(10, 10), null);
  assert.equal(rules.requestReward('revive').ok, false);
});

test('restart invalidates an old ad result without losing partial pack credit', () => {
  const rules = createRules({ packVideosWatched: 1 });
  rules.lose();
  const oldRequest = rules.requestReward('revive');
  rules.restart();
  assert.equal(rules.finishReward(oldRequest.id, true).ok, false);
  assert.equal(rules.state.revivesUsed, 0);
  assert.equal(rules.state.packVideosWatched, 1);
  assert.equal(rules.state.phase, 'playing');
});

test('a power pack requires two separate earned videos and keeps partial progress', () => {
  const rules = createRules();
  const first = rules.requestReward('pack');
  assert.equal(first.ok, true);
  assert.equal(rules.finishReward(first.id, true).reward, 'pack-progress');
  assert.equal(rules.state.packVideosWatched, 1);
  const second = rules.requestReward('pack');
  assert.equal(second.ok, true);
  assert.equal(rules.finishReward(second.id, true).reward, 'pack');
  assert.equal(rules.state.packVideosWatched, 0);
});

test('a lost run permits two separately earned revives, not a third', () => {
  assert.equal(typeof createRules, 'function', 'the game needs a real reward-state controller');
  const rules = createRules();
  for (let n = 0; n < 2; n++) {
    rules.lose();
    const request = rules.requestReward('revive');
    assert.equal(request.ok, true);
    assert.equal(rules.state.phase, 'lost', 'requesting an ad does not grant a revive');
    assert.equal(rules.finishReward(request.id, true).reward, 'revive');
    assert.equal(rules.state.phase, 'playing');
  }
  rules.lose();
  assert.equal(rules.requestReward('revive').ok, false);
  assert.equal(rules.state.revivesUsed, 2);
});
