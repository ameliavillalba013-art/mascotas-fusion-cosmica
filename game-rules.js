(function (root) {
  'use strict';
  function createRules(initial = {}) {
    let sequence = 0;
    const instanceId = globalThis.crypto.randomUUID();
    const state = {
      phase: 'playing', revivesUsed: 0,
      packVideosWatched: initial.packVideosWatched === 1 ? 1 : 0,
      pending: null
    };
    function restart() {
      state.pending = null;
      state.revivesUsed = 0;
      state.phase = 'playing';
    }
    function lose() { if (state.phase === 'playing') state.phase = 'lost'; }
    function merge(a, b) {
      if (state.phase !== 'playing' || !Number.isInteger(a) || a < 0 || a !== b || a > 9) return null;
      if (a === 9) state.phase = 'won';
      return a + 1;
    }
    function requestReward(placement) {
      if (state.pending || !['revive', 'pack'].includes(placement)) {
        return { ok: false };
      }
      if (placement === 'revive' && (state.phase !== 'lost' || state.revivesUsed >= 2)) {
        return { ok: false };
      }
      const id = instanceId + ':' + (++sequence);
      state.pending = { id, placement };
      return { ok: true, id, placement };
    }
    function finishReward(id, earned) {
      if (!state.pending || state.pending.id !== id) return { ok: false };
      const pending = state.pending;
      state.pending = null;
      if (earned !== true) return { ok: false };
      if (pending.placement === 'revive') {
        state.revivesUsed++;
        state.phase = 'playing';
        return { ok: true, reward: 'revive' };
      }
      if (pending.placement === 'pack') {
        state.packVideosWatched++;
        if (state.packVideosWatched < 2) return { ok: true, reward: 'pack-progress' };
        state.packVideosWatched = 0;
        return { ok: true, reward: 'pack' };
      }
      return { ok: false };
    }
    return { state, restart, lose, merge, requestReward, finishReward };
  }
  const api = { createRules };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FusionRules = api;
})(typeof globalThis === 'object' ? globalThis : this);
