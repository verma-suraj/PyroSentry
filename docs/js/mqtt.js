/* PyroSentry — MQTT transport
 * Connects to broker.emqx.io over secure WebSockets
 * (works from GitHub Pages HTTPS) and bridges the
 * ESP32's MQTT topics to the dashboard.
 */
(function () {
  const BROKER_WSS   = 'wss://broker.emqx.io:8084/mqtt';
  const TOPIC_PREFIX = 'pyrosentry';

  let client = null;
  let deviceKey = null;
  let onState = null;
  let onStatus = null;
  let lastPacketAt = 0;
  let healthTimer = null;

  function topicState(k) { return `${TOPIC_PREFIX}/${k}/state`; }
  function topicCmd(k)   { return `${TOPIC_PREFIX}/${k}/cmd`; }

  function status(s, detail) {
    if (onStatus) onStatus(s, detail);
  }

  function connect(key) {
    deviceKey = (key || '').trim().toUpperCase();
    if (!deviceKey) return;

    if (typeof mqtt === 'undefined') {
      status('lost', 'mqtt.js not loaded');
      return;
    }

    if (client) {
      try { client.end(true); } catch (e) {}
      client = null;
    }

    status('connecting', deviceKey);
    const clientId = `pyro-dash-${Math.random().toString(16).slice(2, 10)}`;
    client = mqtt.connect(BROKER_WSS, {
      clientId,
      reconnectPeriod: 4000,
      connectTimeout: 8000,
      clean: true,
    });

    client.on('connect', () => {
      client.subscribe(topicState(deviceKey), { qos: 0 }, (err) => {
        if (err) status('lost', err.message);
        else status('live', `MQTT · ${deviceKey}`);
      });
      lastPacketAt = performance.now();
      if (healthTimer) clearInterval(healthTimer);
      healthTimer = setInterval(() => {
        // If nothing for 8s, mark stale (ESP32 likely offline)
        if (performance.now() - lastPacketAt > 8000) {
          status('lost', `${deviceKey} · no data`);
        }
      }, 2000);
    });

    client.on('reconnect', () => status('connecting', deviceKey));
    client.on('close', () => status('lost', deviceKey));
    client.on('error', (err) => status('lost', err.message));

    client.on('message', (topic, payload) => {
      const now = performance.now();
      const latency = Math.max(1, Math.round(now - lastPacketAt));
      lastPacketAt = now;
      try {
        const data = JSON.parse(payload.toString());
        if (onState) onState(data);
        // surface latency to the status bar occasionally
        status('live', `MQTT · ${deviceKey}`, { latency });
      } catch (e) { /* malformed */ }
    });
  }

  function send(payload) {
    if (!client || !client.connected || !deviceKey) return false;
    try {
      const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
      client.publish(topicCmd(deviceKey), body, { qos: 0 });
      return true;
    } catch (e) { return false; }
  }

  function disconnect() {
    if (healthTimer) { clearInterval(healthTimer); healthTimer = null; }
    if (client) { try { client.end(true); } catch (e) {} client = null; }
  }

  function isConnected() { return !!(client && client.connected); }

  function setOnState(cb)  { onState = cb; }
  function setOnStatus(cb) { onStatus = cb; }

  window.PyroMqtt = { connect, disconnect, send, isConnected, setOnState, setOnStatus };
})();
