/* PyroSentry — connection
 * Tiny shim that switches between live Firebase mode and
 * the built-in simulator. App.js (an ES module) wires the
 * actual Firebase SDK; this file just exposes a uniform
 * interface for the rest of the dashboard.
 */
(function () {
  let mode = 'demo';        // 'demo' | 'firebase'
  let onState = null;
  let onStatus = null;
  let writeControlFn = null;   // injected by app.js

  function setOnState(cb)  { onState = cb; }
  function setOnStatus(cb) { onStatus = cb; }

  function pushState(p) { if (onState) onState(p); }
  function status(s, d, e) { if (onStatus) onStatus(s, d, e); }

  function startDemo() {
    mode = 'demo';
    if (window.PyroSim) window.PyroSim.start(pushState);
    status('demo');
  }

  function startFirebase(writeFn, host) {
    mode = 'firebase';
    if (window.PyroSim) window.PyroSim.stop();
    writeControlFn = writeFn;
    status('connecting', host);
  }

  function markLive(host, extra)   { status('live',  host, extra); }
  function markStale(host)         { status('lost',  host); }

  function send(payload) {
    if (mode === 'demo') {
      if (payload && payload.cmd === 'pump' && payload.on && window.PyroSim) {
        window.PyroSim.injectFire();
      }
      return false;
    }
    if (writeControlFn) return writeControlFn(payload);
    return false;
  }

  function ingest(packet) { pushState(packet); }

  window.PyroNet = {
    startDemo, startFirebase,
    markLive, markStale,
    send, ingest,
    setOnState, setOnStatus,
    getMode: () => mode
  };
})();
