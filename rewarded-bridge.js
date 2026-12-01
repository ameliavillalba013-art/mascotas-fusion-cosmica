(function (root) {
  'use strict';
  async function showRewarded(host, request, options = {}) {
    const native = host.FusionNativeAds;
    if (!native || typeof native.showRewarded !== 'function') {
      return { earned: false, reason: 'unavailable' };
    }
    // Contract for our Android wrapper, not a fabricated AdMob JavaScript API.
    // The native side emits terminal results only from SDK earned/dismissal callbacks.
    return new Promise(resolve => {
      let done = false;
      const finish = result => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        host.removeEventListener('fusion-ad-result', onResult);
        host.removeEventListener('fusion-ad-opened', onOpened);
        resolve(result);
      };
      const onResult = event => {
        if (event.detail && event.detail.id === request.id) {
          finish({ earned: event.detail.earned === true, reason: event.detail.reason || 'closed' });
        }
      };
      const onOpened = event => {
        if (event.detail && event.detail.id === request.id) clearTimeout(timer);
      };
      const timer = setTimeout(() => {
        try { if (typeof native.cancelRewarded === 'function') native.cancelRewarded(request.id); } catch (_) {}
        finish({ earned: false, reason: 'timeout' });
      }, options.loadTimeoutMs || 45000);
      host.addEventListener('fusion-ad-result', onResult);
      host.addEventListener('fusion-ad-opened', onOpened);
      try { native.showRewarded(request.id, request.placement); }
      catch (_) { finish({ earned: false, reason: 'failed' }); }
    });
  }
  const api = { showRewarded };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FusionRewarded = api;
})(typeof globalThis === 'object' ? globalThis : this);
