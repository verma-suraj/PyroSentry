/* PyroSentry — main controller
 * Wires the DOM, the radar, the simulator and the
 * WebSocket together. Keep this file as the only
 * place that touches the DOM directly.
 */
(function () {
  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);
  function fmtUptime(s) {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    if (h) return `${h}h ${m}m`;
    if (m) return `${m}m ${x}s`;
    return `${x}s`;
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  // ---------- boot sequence ----------
  const bootLines = [
    'Bringing up power rails  [ OK ]',
    'Linking servo @ GPIO13   [ OK ]',
    'Probing TB6612FNG driver [ OK ]',
    'Calibrating IR sensor    [ OK ]',
    'Mounting telemetry pipe  [ OK ]'
  ];
  function runBoot() {
    const target = $('bootLines');
    if (!target) return;
    bootLines.forEach((line, i) => {
      const el = document.createElement('div');
      el.textContent = '> ' + line;
      el.style.animationDelay = (0.25 + i * 0.18) + 's';
      target.appendChild(el);
    });
    setTimeout(() => $('bootOverlay').classList.add('gone'), 1600);
  }

  // ---------- clock / footer ----------
  function tickClock() {
    const d = new Date();
    const t = d.toTimeString().slice(0, 8);
    if ($('clock')) $('clock').textContent = t;
    if ($('footerStamp')) $('footerStamp').textContent = d.toISOString();
  }
  setInterval(tickClock, 1000);
  tickClock();

  // ---------- state from packets ----------
  const ui = {
    prevFire: false,
    prevPump: false,
    prevMode: 'auto',
    lastAngle: 0,
    detectCount: 0,
    pumpRuns: 0,
    autoMode: true
  };

  function setThreat(level) {
    const el = $('statThreat');
    const val = $('threatValue');
    const fill = $('threatFill');
    el.dataset.level = level;
    if (level === 'safe')   { val.textContent = 'SAFE';     fill.style.width = '20%'; }
    if (level === 'watch')  { val.textContent = 'WATCH';    fill.style.width = '55%'; }
    if (level === 'active') { val.textContent = 'CRITICAL'; fill.style.width = '100%'; }
  }

  function setAlert(on, fireAngle) {
    const bar = $('alertBar');
    if (on) {
      bar.hidden = false;
      $('alertSub').textContent =
        `Bearing ${String(fireAngle ?? '--').padStart(3, '0')}° · Engaging suppression`;
    } else {
      bar.hidden = true;
    }
  }

  function applyState(s) {
    // angle
    const angle = clamp(s.angle | 0, 0, 180);
    ui.lastAngle = angle;
    if ($('angleValue')) $('angleValue').textContent = angle;
    if ($('angleFill')) $('angleFill').style.width = ((angle / 180) * 100) + '%';
    if ($('bearing')) $('bearing').textContent = String(angle).padStart(3, '0') + '°';
    if (window.PyroRadar) PyroRadar.setAngle(angle);

    // fire
    const fire = !!s.fire;
    if (window.PyroRadar) PyroRadar.setFireActive(fire);
    setThreat(fire ? 'active' : 'safe');
    setAlert(fire, s.fireAngle);
    if (fire && !ui.prevFire) {
      const fa = (s.fireAngle != null && s.fireAngle >= 0) ? s.fireAngle : angle;
      ui.detectCount = (s.totalFires != null) ? s.totalFires : (ui.detectCount + 1);
      PyroLog.add('fire', `Flame detected at ${fa}°`);
      PyroRadar.pingTarget(fa);
      PyroCharts.recordHit(fa);
      PyroAudio.alarm(true);
      PyroAudio.cues.detect();
      PyroAudio.speak(`Warning. Fire detected at ${fa} degrees.`);
    } else if (!fire && ui.prevFire) {
      PyroLog.add('clear', 'Area clear — sweep resumed');
      PyroAudio.alarm(false);
      PyroAudio.cues.clear();
    }
    ui.prevFire = fire;

    // pump
    const pump = !!s.pump;
    $('statPump').dataset.on = String(pump);
    $('pumpValue').textContent = pump ? 'ACTIVE' : 'IDLE';
    if (pump && !ui.prevPump) PyroLog.add('pump', 'Pump engaged');
    if (!pump && ui.prevPump) PyroLog.add('info', 'Pump disengaged');
    ui.prevPump = pump;

    // stats
    if ($('detectCount')) $('detectCount').textContent = s.totalFires ?? ui.detectCount;
    if ($('pumpRuns'))   $('pumpRuns').textContent   = s.totalPumpRuns ?? '0';
    if ($('uptime'))     $('uptime').textContent     = fmtUptime(s.uptime ?? 0);

    // info
    if ($('infoIp'))       $('infoIp').textContent       = s.ip ?? '--';
    if ($('infoRssi'))     $('infoRssi').textContent     = (s.rssi != null ? Math.round(s.rssi) : '--') + ' dBm';
    if ($('infoHeap'))     $('infoHeap').textContent     = (s.freeHeap != null ? Math.round(s.freeHeap / 1024) : '--') + ' KB';
    if ($('infoPumpTime')) $('infoPumpTime').textContent = fmtUptime((s.pumpRuntimeMs || 0) / 1000);
    if ($('targets'))      $('targets').textContent      = String(PyroRadar.targetCount());

    // mode chip
    const m = s.mode || 'auto';
    if (m !== ui.prevMode) {
      $('modeChip').textContent = m.toUpperCase();
      $('modeAuto').classList.toggle('active', m === 'auto');
      $('modeManual').classList.toggle('active', m === 'manual');
      setManualEnabled(m === 'manual');
      ui.autoMode = (m === 'auto');
      ui.prevMode = m;
    }
    $('sweepChip').textContent = fire ? 'TARGETING' : (ui.autoMode ? 'SWEEPING' : 'MANUAL');

    // telemetry chart
    if (s.rssi != null && s.freeHeap != null) {
      PyroCharts.pushTele(s.rssi, s.freeHeap / 1024);
    }
  }

  // ---------- connection status pill ----------
  function setConnStatus(state, detail) {
    const pill = $('connPill');
    const text = $('connText');
    pill.classList.remove('pill-quiet');
    const dot = pill.querySelector('.dot');
    dot.classList.remove('dot-ok', 'dot-warn', 'dot-err');
    if (state === 'demo')        { dot.classList.add('dot-warn'); text.textContent = 'Demo Mode'; }
    else if (state === 'connecting') { dot.classList.add('dot-warn'); text.textContent = `Connecting…`; }
    else if (state === 'live')   { dot.classList.add('dot-ok');   text.textContent = `LIVE · ${detail}`; }
    else if (state === 'lost')   { dot.classList.add('dot-err');  text.textContent = `Lost · retrying`; }
    if ($('infoLatency') && detail && detail.latency != null) {
      $('infoLatency').textContent = detail.latency + ' ms';
    }
  }

  // ---------- controls ----------
  function setManualEnabled(on) {
    $('manualAngle').disabled = !on;
    $('pumpToggle').disabled = !on;
    $('buzzerToggle').disabled = !on;
  }

  function bindControls() {
    $('modeAuto').addEventListener('click', () => {
      PyroAudio.cues.click();
      PyroNet.send({ cmd: 'mode', auto: true });
      $('modeAuto').classList.add('active');
      $('modeManual').classList.remove('active');
      setManualEnabled(false);
    });
    $('modeManual').addEventListener('click', () => {
      PyroAudio.cues.click();
      PyroNet.send({ cmd: 'mode', auto: false });
      $('modeManual').classList.add('active');
      $('modeAuto').classList.remove('active');
      setManualEnabled(true);
    });

    const slider = $('manualAngle');
    slider.addEventListener('input', () => {
      const v = +slider.value;
      $('manualAngleLabel').textContent = `${v}°`;
      PyroNet.send({ cmd: 'angle', value: v });
    });

    let pumpOn = false;
    $('pumpToggle').addEventListener('click', () => {
      pumpOn = !pumpOn;
      PyroAudio.cues.click();
      PyroNet.send({ cmd: 'pump', on: pumpOn });
    });
    let buzzerOn = false;
    $('buzzerToggle').addEventListener('click', () => {
      buzzerOn = !buzzerOn;
      PyroAudio.cues.click();
      PyroNet.send({ cmd: 'buzzer', on: buzzerOn });
    });
    $('resetStats').addEventListener('click', () => {
      PyroAudio.cues.click();
      PyroNet.send({ cmd: 'reset' });
      PyroCharts.resetHeat();
      PyroRadar.clearTargets();
      PyroLog.add('info', 'Stats cleared');
    });

    // Audio mute
    $('muteBtn').addEventListener('click', () => {
      const muted = !PyroAudio.isMuted();
      PyroAudio.setMuted(muted);
      $('muteBtn').style.opacity = muted ? '0.5' : '1';
      PyroLog.add('info', muted ? 'Audio muted' : 'Audio enabled');
    });

    // Connect modal
    $('settingsBtn').addEventListener('click', () => openModal());
    $('closeModal').addEventListener('click', () => closeModal());
    $('useDemo').addEventListener('click', () => {
      closeModal();
      PyroNet.startDemo();
      PyroLog.add('info', 'Demo mode resumed');
    });
    $('connMqtt').addEventListener('click', () => setConnTab('mqtt'));
    $('connWs').addEventListener('click',   () => setConnTab('ws'));

    $('doConnect').addEventListener('click', () => {
      const tab = currentConnTab();
      if (tab === 'mqtt') {
        const k = $('mqttKey').value.trim().toUpperCase();
        if (!k) return;
        localStorage.setItem('pyro:mode', 'mqtt');
        localStorage.setItem('pyro:key', k);
        closeModal();
        PyroLog.add('info', `Connecting via MQTT to ${k}`);
        PyroNet.startMqtt(k);
      } else {
        const h = $('wsHost').value.trim();
        if (!h) return;
        localStorage.setItem('pyro:mode', 'ws');
        localStorage.setItem('pyro:host', h);
        closeModal();
        PyroLog.add('info', `Connecting via WS to ${h}`);
        PyroNet.startWs(h);
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'a' || e.key === 'A') $('modeAuto').click();
      if (e.key === 'm' || e.key === 'M') $('modeManual').click();
      if (e.key === 'p' || e.key === 'P') $('pumpToggle').click();
      if (e.key === 'ArrowLeft' && !$('manualAngle').disabled) {
        $('manualAngle').value = clamp(+$('manualAngle').value - 5, 0, 180);
        $('manualAngle').dispatchEvent(new Event('input'));
      }
      if (e.key === 'ArrowRight' && !$('manualAngle').disabled) {
        $('manualAngle').value = clamp(+$('manualAngle').value + 5, 0, 180);
        $('manualAngle').dispatchEvent(new Event('input'));
      }
    });
  }

  function setConnTab(tab) {
    $('connMqtt').classList.toggle('active', tab === 'mqtt');
    $('connWs').classList.toggle('active',   tab === 'ws');
    $('connFieldMqtt').hidden = (tab !== 'mqtt');
    $('connFieldWs').hidden   = (tab !== 'ws');
  }
  function currentConnTab() {
    return $('connMqtt').classList.contains('active') ? 'mqtt' : 'ws';
  }
  function openModal() {
    $('connectModal').hidden = false;
    const savedKey  = localStorage.getItem('pyro:key');
    const savedHost = localStorage.getItem('pyro:host');
    const savedMode = localStorage.getItem('pyro:mode') || 'mqtt';
    if (savedKey)  $('mqttKey').value = savedKey;
    if (savedHost) $('wsHost').value  = savedHost;
    setConnTab(savedMode);
    setTimeout(() => {
      const el = savedMode === 'ws' ? $('wsHost') : $('mqttKey');
      el && el.focus();
    }, 50);
  }
  function closeModal() { $('connectModal').hidden = true; }

  // ---------- bootstrap ----------
  function start() {
    runBoot();
    bindControls();

    PyroNet.setOnState(applyState);
    PyroNet.setOnStatus(setConnStatus);

    PyroLog.add('info', 'Command center online');
    PyroLog.add('info', 'Awaiting node — running simulation');

    const savedMode = localStorage.getItem('pyro:mode');
    const savedKey  = localStorage.getItem('pyro:key');
    const savedHost = localStorage.getItem('pyro:host');

    PyroNet.startDemo();
    if (savedMode === 'mqtt' && savedKey) {
      setTimeout(() => PyroNet.startMqtt(savedKey), 600);
    } else if (savedMode === 'ws' && savedHost) {
      setTimeout(() => PyroNet.startWs(savedHost), 600);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
