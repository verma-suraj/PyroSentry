/* PyroSentry — main controller (ES module)
 * Wires the DOM + the Canvas widgets + Firebase Realtime DB.
 * All visual modules (radar, charts, audio, log, simulator)
 * are loaded as classic scripts and live on window.PyroXxx.
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase, ref, onValue, set, update, push, serverTimestamp, query, limitToLast
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig, DB_PREFIX } from "./firebase-config.js";

const P = (path) => `${DB_PREFIX || ''}${DB_PREFIX ? '/' : ''}${path}`;

const $ = (id) => document.getElementById(id);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
function fmtUptime(s) {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${x}s`;
  return `${x}s`;
}

// ---------- boot sequence ----------
const bootLines = [
  'Bringing up power rails  [ OK ]',
  'Linking servo @ GPIO13   [ OK ]',
  'Probing TB6612FNG driver [ OK ]',
  'Calibrating IR sensor    [ OK ]',
  'Connecting to Firebase   [ OK ]'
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
  if ($('clock'))       $('clock').textContent = d.toTimeString().slice(0, 8);
  if ($('footerStamp')) $('footerStamp').textContent = d.toISOString();
}
setInterval(tickClock, 1000);
tickClock();

// ---------- UI state ----------
const ui = {
  prevFire: false,
  prevPump: false,
  prevMode: 'auto',
  detectCount: 0,
  autoMode: true,
  // local optimistic copy of /control we write back
  control: { autoMode: true, manualAngle: 90, manualPump: false, manualBuzzer: false }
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
  if (!s) return;
  const angle = clamp(parseInt(s.angle, 10) || 0, 0, 180);
  if ($('angleValue')) $('angleValue').textContent = angle;
  if ($('angleFill'))  $('angleFill').style.width = ((angle / 180) * 100) + '%';
  if ($('bearing'))    $('bearing').textContent = String(angle).padStart(3, '0') + '°';
  if (window.PyroRadar) PyroRadar.setAngle(angle);

  const fire = !!s.fire;
  if (window.PyroRadar) PyroRadar.setFireActive(fire);
  setThreat(fire ? 'active' : 'safe');
  setAlert(fire, s.fireAngle);
  if (fire && !ui.prevFire) {
    const fa = (s.fireAngle != null && s.fireAngle >= 0) ? s.fireAngle : angle;
    PyroRadar.pingTarget(fa);
    PyroCharts.recordHit(fa);
    PyroAudio.alarm(true);
    PyroAudio.cues.detect();
    PyroAudio.speak(`Warning. Fire detected at ${fa} degrees.`);
  } else if (!fire && ui.prevFire) {
    PyroAudio.alarm(false);
    PyroAudio.cues.clear();
  }
  ui.prevFire = fire;

  const pump = !!s.pump;
  $('statPump').dataset.on = String(pump);
  $('pumpValue').textContent = pump ? 'ACTIVE' : 'IDLE';
  ui.prevPump = pump;

  if ($('detectCount'))  $('detectCount').textContent  = s.totalFires ?? '0';
  if ($('pumpRuns'))     $('pumpRuns').textContent     = s.totalPumpRuns ?? '0';
  if ($('uptime'))       $('uptime').textContent       = fmtUptime(s.uptime ?? 0);
  if ($('infoIp'))       $('infoIp').textContent       = s.ip ?? '--';
  if ($('infoRssi'))     $('infoRssi').textContent     = (s.rssi != null ? Math.round(s.rssi) : '--') + ' dBm';
  if ($('infoHeap'))     $('infoHeap').textContent     = (s.freeHeap != null ? Math.round(s.freeHeap / 1024) : '--') + ' KB';
  if ($('infoPumpTime')) $('infoPumpTime').textContent = fmtUptime((s.pumpRuntimeMs || 0) / 1000);
  if ($('targets'))      $('targets').textContent      = String(PyroRadar.targetCount());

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

  if (s.rssi != null && s.freeHeap != null) {
    PyroCharts.pushTele(s.rssi, s.freeHeap / 1024);
  }
}

// ---------- connection status pill ----------
function setConnStatus(state, detail, extra) {
  const pill = $('connPill');
  const text = $('connText');
  pill.classList.remove('pill-quiet');
  const dot = pill.querySelector('.dot');
  dot.classList.remove('dot-ok', 'dot-warn', 'dot-err');
  if (state === 'demo')       { dot.classList.add('dot-warn'); text.textContent = 'Demo Mode'; }
  else if (state === 'connecting') { dot.classList.add('dot-warn'); text.textContent = 'Connecting…'; }
  else if (state === 'live')  { dot.classList.add('dot-ok');   text.textContent = `LIVE · ${detail || 'Firebase'}`; }
  else if (state === 'lost')  { dot.classList.add('dot-err');  text.textContent = `Offline · ${detail || ''}`; }
  if ($('infoLatency') && extra && extra.latency != null) {
    $('infoLatency').textContent = extra.latency + ' ms';
  }
}

// ---------- controls ----------
function setManualEnabled(on) {
  $('manualAngle').disabled = !on;
  $('pumpToggle').disabled = !on;
  $('buzzerToggle').disabled = !on;
}

// ---------- Firebase setup ----------
function isConfigured() {
  return firebaseConfig && firebaseConfig.databaseURL &&
         !/YOUR_PROJECT|YOUR_API_KEY/.test(firebaseConfig.databaseURL + firebaseConfig.apiKey);
}

let db = null;
let liveTimer = null;
let lastPacketAt = 0;

function startFirebase() {
  const app = initializeApp(firebaseConfig);
  db  = getDatabase(app);
  const host = (firebaseConfig.databaseURL || '').replace('https://', '').split('.')[0];

  PyroNet.startFirebase(writeControl, host);

  // Subscribe to /status (telemetry)
  onValue(ref(db, P("status")), (snap) => {
    const v = snap.val();
    if (!v) return;
    const now = performance.now();
    const latency = lastPacketAt ? Math.max(1, Math.round(now - lastPacketAt)) : null;
    lastPacketAt = now;
    PyroNet.markLive(host, latency ? { latency } : null);
    PyroNet.ingest(v);
  });

  // Subscribe to /logs (last 60)
  onValue(query(ref(db, P("logs")), limitToLast(60)), (snap) => {
    const v = snap.val() || {};
    const entries = Object.values(v)
      .filter(Boolean)
      .sort((a, b) => (a.t || 0) - (b.t || 0));
    // re-render via PyroLog
    PyroLog.clear();
    entries.forEach(e => PyroLog.add(e.lvl || 'info', e.msg || '', e.t ? new Date(e.t) : undefined));
  });

  // Stale detection
  if (liveTimer) clearInterval(liveTimer);
  liveTimer = setInterval(() => {
    if (!lastPacketAt) return;
    const age = performance.now() - lastPacketAt;
    if (age > 8000) PyroNet.markStale('node offline');
  }, 2000);
}

// dashboard → /control
let writeBusy = false;
async function writeControl(payload) {
  if (!db || !payload) return false;
  try {
    // local optimistic update
    if (payload.cmd === 'mode')   ui.control.autoMode    = !!payload.auto;
    if (payload.cmd === 'angle')  ui.control.manualAngle = parseInt(payload.value, 10) || 0;
    if (payload.cmd === 'pump')   ui.control.manualPump  = !!payload.on;
    if (payload.cmd === 'buzzer') ui.control.manualBuzzer= !!payload.on;
    if (payload.cmd === 'reset')  { await update(ref(db, P("control")), { resetAt: serverTimestamp() }); return true; }

    await update(ref(db, P("control")), {
      autoMode:      ui.control.autoMode,
      manualAngle:   ui.control.manualAngle,
      manualPump:    ui.control.manualPump,
      manualBuzzer:  ui.control.manualBuzzer,
      requestedAt:   serverTimestamp()
    });
    return true;
  } catch (e) {
    console.error('control write failed', e);
    return false;
  }
}

// ---------- bindings ----------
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
  let pendingAngle = null;
  slider.addEventListener('input', () => {
    const v = +slider.value;
    $('manualAngleLabel').textContent = `${v}°`;
    pendingAngle = v;
  });
  // throttle writes to avoid hammering Firebase while dragging
  setInterval(() => {
    if (pendingAngle != null) {
      PyroNet.send({ cmd: 'angle', value: pendingAngle });
      pendingAngle = null;
    }
  }, 150);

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
  });

  $('muteBtn').addEventListener('click', () => {
    const muted = !PyroAudio.isMuted();
    PyroAudio.setMuted(muted);
    $('muteBtn').style.opacity = muted ? '0.5' : '1';
    PyroLog.add('info', muted ? 'Audio muted' : 'Audio enabled');
  });

  // Settings button shows Firebase bridge info
  $('settingsBtn').addEventListener('click', () => openModal());
  $('closeModal').addEventListener('click', () => closeModal());
  const cb = $('closeModalBtn'); if (cb) cb.addEventListener('click', () => closeModal());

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

function openModal() {
  $('connectModal').hidden = false;
  const f = $('fbProjectField');
  if (f) f.value = firebaseConfig.projectId || '(not configured)';
  const link = $('fbConsoleLink');
  if (link) link.href = firebaseConfig.projectId
    ? `https://console.firebase.google.com/project/${firebaseConfig.projectId}/database`
    : 'https://console.firebase.google.com';
}
function closeModal(){ $('connectModal').hidden = true; }

// ---------- bootstrap ----------
function start() {
  runBoot();
  bindControls();

  PyroNet.setOnState(applyState);
  PyroNet.setOnStatus(setConnStatus);

  PyroLog.add('info', 'Command center online');

  if (isConfigured()) {
    PyroLog.add('info', 'Connecting to Firebase…');
    try { startFirebase(); }
    catch (e) {
      console.error(e);
      PyroLog.add('info', 'Firebase init failed — demo mode');
      PyroNet.startDemo();
    }
  } else {
    PyroLog.add('info', 'No Firebase config — demo mode');
    PyroNet.startDemo();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
