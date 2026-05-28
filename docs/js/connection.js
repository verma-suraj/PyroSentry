/* PyroSentry — WebSocket connection
 * Talks to the ESP32 firmware over ws://<ip>:81.
 * Falls back to PyroSim when there's no host.
 */
(function () {
  let ws = null;
  let host = null;        // "192.168.1.42"
  let onState = null;
  let onStatus = null;    // (status: 'demo'|'connecting'|'live'|'lost', detail)
  let reconnectTimer = null;
  let lastPong = 0;
  let pingTimer = null;
  let usingDemo = true;

  function url(h) { return `ws://${h}:81/`; }

  function setOnState(cb)  { onState = cb; }
  function setOnStatus(cb) { onStatus = cb; }

  function status(s, detail) {
    if (onStatus) onStatus(s, detail);
  }

  function startDemo() {
    usingDemo = true;
    if (window.PyroSim) {
      window.PyroSim.start(p => onState && onState(p));
    }
    status('demo');
  }
  function stopDemo() {
    usingDemo = false;
    if (window.PyroSim) window.PyroSim.stop();
  }

  function connect(h) {
    host = (h || '').trim();
    if (!host) { startDemo(); return; }

    stopDemo();
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (ws) { try { ws.close(); } catch (e) {} }

    status('connecting', host);
    try {
      ws = new WebSocket(url(host));
    } catch (e) {
      status('lost', e.message);
      scheduleReconnect();
      return;
    }
    const tStart = performance.now();

    ws.onopen = () => {
      status('live', host);
      lastPong = performance.now();
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (!ws || ws.readyState !== 1) return;
        try { ws.send(JSON.stringify({ cmd: 'ping', t: Date.now() })); } catch (e) {}
        // if nothing in 6s, drop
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
          status('live', host, { latency: Math.round(performance.now() - tStart) });
          return;
        }
        if (onState) onState(data);
      } catch (e) { /* ignore malformed */ }
    };
    ws.onerror = () => {
      // surface on close
    };
    ws.onclose = () => {
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      status('lost', host);
      scheduleReconnect();
    };
  }

  function scheduleReconnect() {
    if (usingDemo || !host) return;
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect(host);
    }, 3000);
  }

  function send(payload) {
    if (usingDemo) {
      // Simulator can only respond to a couple of things
      if (payload.cmd === 'pump' && payload.on && window.PyroSim) {
        window.PyroSim.injectFire();
      }
      return;
    }
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload)); return true; }
    catch (e) { return false; }
  }

  function disconnect() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    if (ws) { try { ws.close(); } catch (e) {} ws = null; }
    startDemo();
  }

  function isDemo() { return usingDemo; }

  window.PyroNet = { connect, disconnect, send, setOnState, setOnStatus, isDemo, startDemo };
})();
