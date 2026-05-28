/* PyroSentry — demo simulator
 * Generates realistic telemetry when no ESP32 is connected.
 * Same shape as a real state packet so app.js can't tell
 * the difference.
 */
(function () {
  let timer = null;
  let onUpdate = null;
  let bootAt = Date.now();

  let angle = 0;
  let dir = 1;
  let fire = false;
  let fireAngle = -1;
  let pump = false;
  let pumpStartedAt = 0;
  let totalFires = 0;
  let pumpRuns = 0;
  let totalPumpMs = 0;
  let fireUntil = 0;
  let nextFireAt = Date.now() + randBetween(8000, 20000);

  function randBetween(a, b) { return a + Math.random() * (b - a); }

  function tick() {
    const now = Date.now();

    // schedule a fake fire event
    if (!fire && now >= nextFireAt) {
      fire = true;
      fireAngle = Math.round(angle);
      totalFires++;
      fireUntil = now + randBetween(2500, 5500);
      if (!pump) { pump = true; pumpRuns++; pumpStartedAt = now; }
    }
    if (fire && now >= fireUntil) {
      fire = false;
      fireAngle = -1;
      if (pump) { totalPumpMs += now - pumpStartedAt; pump = false; }
      nextFireAt = now + randBetween(8000, 22000);
    }

    if (!fire) {
      angle += dir;
      if (angle >= 180) { angle = 180; dir = -1; }
      if (angle <= 0)   { angle = 0;   dir = 1;  }
    }

    const packet = {
      type: 'state',
      angle,
      fire,
      fireAngle,
      pump,
      buzzer: fire,
      mode: 'auto',
      uptime: Math.floor((now - bootAt) / 1000),
      totalFires,
      totalPumpRuns: pumpRuns,
      pumpRuntimeMs: totalPumpMs + (pump ? now - pumpStartedAt : 0),
      rssi: -50 + Math.sin(now / 4000) * 12 + (Math.random() - 0.5) * 4,
      freeHeap: 215000 + Math.sin(now / 3000) * 10000 + Math.random() * 4000,
      ip: 'simulated'
    };
    if (onUpdate) onUpdate(packet);
  }

  function start(cb) {
    onUpdate = cb;
    if (timer) clearInterval(timer);
    timer = setInterval(tick, 60);
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }
  function injectFire() {
    if (!fire) {
      fire = true;
      fireAngle = Math.round(angle);
      totalFires++;
      fireUntil = Date.now() + 3500;
      if (!pump) { pump = true; pumpRuns++; pumpStartedAt = Date.now(); }
    }
  }

  window.PyroSim = { start, stop, injectFire };
})();
