/* PyroSentry — animated 180-degree radar
 * Renders the servo bearing as a sweeping line and
 * keeps fading dots wherever fire was last seen.
 */
(function () {
  const canvas = document.getElementById('radar');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let DPR = Math.min(window.devicePixelRatio || 1, 2);
  let W = 0, H = 0, CX = 0, CY = 0, R = 0;

  // External state hooked up by app.js
  const state = {
    angle: 0,         // 0-180
    fireActive: false,
    targets: []       // {angle, intensity, born}
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = rect.width * DPR;
    canvas.height = rect.height * DPR;
    W = canvas.width; H = canvas.height;
    CX = W / 2;
    CY = H * 0.92;
    R  = Math.min(W * 0.46, H * 0.92);
  }
  window.addEventListener('resize', resize);

  function deg2rad(d) { return (d - 90) * Math.PI / 180; }

  function drawBg() {
    ctx.clearRect(0, 0, W, H);

    // soft gradient
    const grad = ctx.createRadialGradient(CX, CY, 0, CX, CY, R);
    grad.addColorStop(0, 'rgba(0, 212, 255, 0.10)');
    grad.addColorStop(0.6, 'rgba(0, 212, 255, 0.03)');
    grad.addColorStop(1, 'rgba(0, 212, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(CX, CY);
    ctx.arc(CX, CY, R, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();

    // range rings
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.18)';
    ctx.lineWidth = 1 * DPR;
    for (let i = 1; i <= 4; i++) {
      const r = (R / 4) * i;
      ctx.beginPath();
      ctx.arc(CX, CY, r, Math.PI, 0, false);
      ctx.stroke();
    }

    // bearing spokes every 15deg
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.10)';
    for (let a = 0; a <= 180; a += 15) {
      ctx.beginPath();
      ctx.moveTo(CX, CY);
      const ang = deg2rad(a);
      ctx.lineTo(CX + Math.cos(ang) * R, CY + Math.sin(ang) * R);
      ctx.stroke();
    }

    // base line
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.45)';
    ctx.lineWidth = 1.5 * DPR;
    ctx.beginPath();
    ctx.moveTo(CX - R, CY);
    ctx.lineTo(CX + R, CY);
    ctx.stroke();

    // labels
    ctx.fillStyle = 'rgba(140, 160, 200, 0.65)';
    ctx.font = `${10 * DPR}px 'JetBrains Mono', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let a = 0; a <= 180; a += 45) {
      const ang = deg2rad(a);
      const lx = CX + Math.cos(ang) * (R + 14 * DPR);
      const ly = CY + Math.sin(ang) * (R + 14 * DPR);
      ctx.fillText(a + '°', lx, ly);
    }
  }

  function drawSweep() {
    const ang = deg2rad(state.angle);
    const hx = CX + Math.cos(ang) * R;
    const hy = CY + Math.sin(ang) * R;

    // Cone wedge that trails behind the head
    const wedgeWidth = 35 * Math.PI / 180;
    const wedgeColor = state.fireActive
      ? ctx.createRadialGradient(CX, CY, 0, CX, CY, R)
      : ctx.createRadialGradient(CX, CY, 0, CX, CY, R);
    if (state.fireActive) {
      wedgeColor.addColorStop(0, 'rgba(255, 59, 59, 0.30)');
      wedgeColor.addColorStop(1, 'rgba(255, 59, 59, 0)');
    } else {
      wedgeColor.addColorStop(0, 'rgba(0, 212, 255, 0.30)');
      wedgeColor.addColorStop(1, 'rgba(0, 212, 255, 0)');
    }
    ctx.fillStyle = wedgeColor;
    ctx.beginPath();
    ctx.moveTo(CX, CY);
    ctx.arc(CX, CY, R, ang - wedgeWidth, ang + wedgeWidth);
    ctx.closePath();
    ctx.fill();

    // sweep line
    ctx.strokeStyle = state.fireActive ? 'rgba(255, 70, 70, 0.95)' : 'rgba(0, 212, 255, 0.95)';
    ctx.lineWidth = 2 * DPR;
    ctx.shadowBlur = 14;
    ctx.shadowColor = state.fireActive ? '#ff3b3b' : '#00d4ff';
    ctx.beginPath();
    ctx.moveTo(CX, CY);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // head dot
    ctx.fillStyle = state.fireActive ? '#ff3b3b' : '#00d4ff';
    ctx.beginPath();
    ctx.arc(hx, hy, 4 * DPR, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTargets(now) {
    const lifespan = 6000;
    state.targets = state.targets.filter(t => now - t.born < lifespan);

    for (const t of state.targets) {
      const age = (now - t.born) / lifespan;
      const ang = deg2rad(t.angle);
      const dist = R * (0.55 + 0.1 * Math.sin(t.born / 200));
      const x = CX + Math.cos(ang) * dist;
      const y = CY + Math.sin(ang) * dist;

      // pulse rings
      for (let r = 0; r < 3; r++) {
        const p = (age + r / 3) % 1;
        const radius = 6 * DPR + p * 30 * DPR;
        ctx.strokeStyle = `rgba(255, 59, 59, ${0.5 * (1 - p)})`;
        ctx.lineWidth = 1.5 * DPR;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // marker
      ctx.fillStyle = `rgba(255, 92, 53, ${1 - age * 0.6})`;
      ctx.shadowBlur = 12; ctx.shadowColor = '#ff6b35';
      ctx.beginPath();
      ctx.arc(x, y, 5 * DPR, 0, Math.PI * 2);
      ctx.fill();

      // crosshair
      ctx.strokeStyle = `rgba(255, 70, 70, ${1 - age})`;
      ctx.lineWidth = 1 * DPR;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(x - 10*DPR, y); ctx.lineTo(x + 10*DPR, y);
      ctx.moveTo(x, y - 10*DPR); ctx.lineTo(x, y + 10*DPR);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  function tick() {
    const now = performance.now();
    drawBg();
    drawTargets(now);
    drawSweep();
    requestAnimationFrame(tick);
  }

  function setAngle(a)        { state.angle = Math.max(0, Math.min(180, a)); }
  function setFireActive(f)   { state.fireActive = !!f; }
  function pingTarget(angle)  { state.targets.push({ angle, intensity: 1, born: performance.now() }); }
  function clearTargets()     { state.targets.length = 0; }
  function targetCount()      { return state.targets.length; }

  resize();
  requestAnimationFrame(tick);

  window.PyroRadar = { setAngle, setFireActive, pingTarget, clearTargets, targetCount };
})();
