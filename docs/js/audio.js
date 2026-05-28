/* PyroSentry — audio
 * Web Audio API alarm + Speech Synthesis voice alerts.
 * No external sample files needed.
 */
(function () {
  let ctx = null;
  let muted = false;
  let alarmInterval = null;

  function ensureCtx() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { return null; }
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function blip(freq, duration = 0.18, type = 'square', gain = 0.08) {
    if (muted) return;
    const ac = ensureCtx();
    if (!ac) return;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, ac.currentTime);
    g.gain.linearRampToValueAtTime(gain, ac.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.connect(g).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + duration);
  }

  function alarm(start) {
    if (start) {
      if (alarmInterval) return;
      let high = true;
      alarmInterval = setInterval(() => {
        blip(high ? 880 : 580, 0.25, 'square', 0.06);
        high = !high;
      }, 280);
    } else {
      if (alarmInterval) { clearInterval(alarmInterval); alarmInterval = null; }
    }
  }

  function speak(text) {
    if (muted) return;
    if (!('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05; u.pitch = 0.9; u.volume = 0.9;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) { /* noop */ }
  }

  function setMuted(v) {
    muted = !!v;
    if (muted) alarm(false);
  }
  function isMuted() { return muted; }

  // Friendly cue sounds for UI events
  const cues = {
    connect:    () => { blip(880, 0.08); setTimeout(() => blip(1320, 0.12), 70); },
    disconnect: () => { blip(420, 0.12); setTimeout(() => blip(220, 0.18), 80); },
    click:      () => blip(660, 0.05, 'triangle', 0.04),
    detect:     () => { blip(1800, 0.08, 'square', 0.1); setTimeout(() => blip(900, 0.18, 'sawtooth', 0.08), 60); },
    clear:      () => { blip(660, 0.08); setTimeout(() => blip(990, 0.14), 70); }
  };

  window.PyroAudio = { alarm, speak, setMuted, isMuted, cues };
})();
