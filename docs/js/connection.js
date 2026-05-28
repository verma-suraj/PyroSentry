/* PyroSentry — connection orchestrator
 * Three modes:
 *   - 'mqtt': stream via public broker (default, works on GitHub Pages)
 *   - 'ws'  : direct ws://<esp-ip>:81 (only on same WiFi)
 *   - 'demo': built-in simulator (no node required)
 * App code just calls connect(mode, target) and listens.
 */
(function () {
  let mode = 'demo';
  let target = null;
  let onState = null;
  let onStatus = null;

  // Direct-WS state
  let ws = null;
  let reconnectTimer = null;
  let pingTimer = null;
  let lastPong = 0;

  function setOnState(cb)  {
    onState = cb;
    if (window.PyroMqtt) PyroMqtt.setOnState(cb);
  }
  function setOnStatus(cb) {
    onStatus = cb;
    if (window.PyroMqtt) PyroMqtt.setOnStatus(cb);
  }

  function status(s, detail, extra) { if (onStatus) onStatus(s, detail, extra); }

  function stopAll() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (pingTimer)      { clearInterval(pingTimer);    pingTimer = null;      }
    if (ws) { try { ws.close(); } catch (e) {} ws = null; }
    if (window.PyroMqtt) PyroMqtt.disconnect();
    if (window.PyroSim)  PyroSim.stop();
  }

  // ---------- demo ----------
  function startDemo() {
    stopAll();
    mode = 'demo'; target = null;
    if (window.PyroSim) {
      window.PyroSim.start(p => onState && onState(p));
    }
    status('demo');
  }

  // ---------- mqtt ----------
  function startMqtt(key) {
    stopAll();
    if (!key) { startDemo(); return; }
    mode = 'mqtt'; target = key;
    if (!window.PyroMqtt) { status('lost', 'mqtt unavailable'); startDemo(); return; }
    PyroMqtt.setOnState((p) => onState && onState(p));
    PyroMqtt.setOnStatus((s, d, e) => status(s, d, e));
    PyroMqtt.connect(key);
  }

  // ---------- direct ws ----------
  function startWs(host) {
    stopAll();
    if (!host) { startDemo(); return; }
    mode = 'ws'; target = host;
    connectWs();
  }
  function connectWs() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    status('connecting', target);
    try { ws = new WebSocket(`ws://${target}:81/`); }
    catch (e) { status('lost', e.message); scheduleReconnect(); return; }

    const tStart = performance.now();
    ws.onopen = () => {
      status('live', `WS · ${target}`);
      lastPong = performance.now();
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (!ws || ws.readyState !== 1) return;
        try { ws.send(JSON.stringify({ cmd: 'ping', t: Date.now() })); } catch (e) {}
        if (performance.now() - lastPong > 6000) {
          try { ws.close(); } catch (e) {}
        }
      }, 2500);
    };
    ws.onmessage = (ev) => {
      lastPong = performance.now();
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'pong') {
          status('live', `WS · ${target}`, { latency: Math.round(performance.now() - tStart) });
          return;
        }
        if (onState) onState(data);
      } catch (e) {}
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      status('lost', target);
      scheduleReconnect();
    };
  }
  function scheduleReconnect() {
    if (mode !== 'ws' || !target) return;
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => { reconnectTimer = null; connectWs(); }, 3000);
  }

  // ---------- send ----------
  function send(payload) {
    if (mode === 'mqtt') {
      return PyroMqtt && PyroMqtt.send(payload);
    }
    if (mode === 'ws') {
      if (!ws || ws.readyState !== 1) return false;
      try { ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload)); return true; }
      catch (e) { return false; }
    }
    // demo - simulator can react to a pump-on command for fun
    if (payload && payload.cmd === 'pump' && payload.on && window.PyroSim) {
      window.PyroSim.injectFire();
    }
    return false;
  }

  function getMode() { return mode; }
  function disconnect() { startDemo(); }

  window.PyroNet = {
    startDemo, startMqtt, startWs,
    send, disconnect,
    setOnState, setOnStatus,
    getMode
  };
})();
