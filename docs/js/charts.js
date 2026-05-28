/* PyroSentry — charts
 * Heatmap (canvas, custom) + telemetry (Chart.js).
 */
(function () {
  // ---------- Heatmap ----------
  const heatCanvas = document.getElementById('heatmap');
  const heatCtx = heatCanvas && heatCanvas.getContext('2d');
  const BUCKETS = 36;          // 180deg / 5deg
  const bucketHits = new Array(BUCKETS).fill(0);

  function heatResize() {
    if (!heatCanvas) return;
    const r = heatCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    heatCanvas.width = r.width * dpr;
    heatCanvas.height = r.height * dpr;
  }
  window.addEventListener('resize', heatResize);

  function drawHeat() {
    if (!heatCtx) return;
    const W = heatCanvas.width, H = heatCanvas.height;
    heatCtx.clearRect(0, 0, W, H);

    const max = Math.max(1, ...bucketHits);
    const bw = W / BUCKETS;

    for (let i = 0; i < BUCKETS; i++) {
      const v = bucketHits[i] / max;
      const h = v * H * 0.9;
      const x = i * bw;
      const grad = heatCtx.createLinearGradient(0, H - h, 0, H);
      grad.addColorStop(0, `rgba(255, 23, 68, ${0.85 * v + 0.15})`);
      grad.addColorStop(1, `rgba(255, 184, 0, ${0.15 + 0.6 * v})`);
      heatCtx.fillStyle = v > 0 ? grad : 'rgba(255,255,255,0.04)';
      heatCtx.fillRect(x + 1, H - h, bw - 2, h);
    }

    // baseline
    heatCtx.strokeStyle = 'rgba(0, 212, 255, 0.25)';
    heatCtx.lineWidth = 1;
    heatCtx.beginPath();
    heatCtx.moveTo(0, H - 0.5);
    heatCtx.lineTo(W, H - 0.5);
    heatCtx.stroke();
  }

  function recordHit(angle) {
    const i = Math.min(BUCKETS - 1, Math.max(0, Math.floor(angle / (180 / BUCKETS))));
    bucketHits[i] += 1;
    drawHeat();
  }
  function resetHeat() {
    for (let i = 0; i < BUCKETS; i++) bucketHits[i] = 0;
    drawHeat();
  }

  heatResize();
  drawHeat();

  // ---------- Telemetry line chart ----------
  let teleChart = null;
  const TELE_LEN = 40;
  const labels = Array(TELE_LEN).fill('');
  const rssiData = Array(TELE_LEN).fill(null);
  const heapData = Array(TELE_LEN).fill(null);

  function initTele() {
    const el = document.getElementById('teleChart');
    if (!el || typeof Chart === 'undefined') return;
    teleChart = new Chart(el, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'RSSI',
            data: rssiData,
            borderColor: '#00d4ff',
            backgroundColor: 'rgba(0, 212, 255, 0.12)',
            borderWidth: 2,
            tension: 0.35,
            pointRadius: 0,
            fill: true,
            yAxisID: 'y'
          },
          {
            label: 'Heap',
            data: heapData,
            borderColor: '#8b5cf6',
            backgroundColor: 'rgba(139, 92, 246, 0.10)',
            borderWidth: 2,
            tension: 0.35,
            pointRadius: 0,
            fill: true,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 250 },
        plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } },
        scales: {
          x: { display: false },
          y:  {
            position: 'left',
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#5a6781', font: { family: 'JetBrains Mono', size: 10 } },
            min: -100, max: -30
          },
          y1: {
            position: 'right',
            grid: { display: false },
            ticks: { color: '#5a6781', font: { family: 'JetBrains Mono', size: 10 } },
            min: 0, max: 320
          }
        }
      }
    });
  }

  function pushTele(rssi, heapKB) {
    rssiData.shift(); rssiData.push(rssi);
    heapData.shift(); heapData.push(heapKB);
    if (teleChart) teleChart.update('none');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTele);
  } else {
    initTele();
  }

  window.PyroCharts = { recordHit, resetHeat, pushTele };
})();
