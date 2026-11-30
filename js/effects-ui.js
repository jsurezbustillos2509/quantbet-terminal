/**
 * QUANTBET TERMINAL v1.5 — MOTOR DE EFECTOS FINTECH (BLOQUE 5C)
 * - Odómetros numéricos suaves sin parpadeo (WeakMap frame-safe)
 * - Radar Cuántico con telemetría progresiva al escanear
 * - Ritual de desbloqueo rápido (0.85 s) y micro-destello en victorias
 */

(function () {
  const activeFrames = new WeakMap();
  let radarTimer = null;
  let radarOverlay = null;
  let unlockOverlay = null;

  const RADAR_STEPS = [
    'Conectando flujo de cuotas Sharp globales...',
    'Eliminando margen de casa (Devig matemático)...',
    'Filtrando zona dulce conservadora (1.42 – 2.15)...',
    'Auditando contexto y sesgos con Gemini IA...',
    'Sincronizando picks +EV en tu Terminal...'
  ];

  /* ==========================================================================
   * 1. AUTO-INYECCIÓN LIMPIA DEL DOM (MANTIENE index.html LIGERO)
   * ======================================================================== */
  function ensureOverlays() {
    if (!radarOverlay) {
      radarOverlay = document.createElement('div');
      radarOverlay.id = 'quantum-radar-overlay';
      radarOverlay.className = 'quantum-overlay';
      radarOverlay.innerHTML = `
        <div class="quantum-box">
          <div class="radar-scope" aria-hidden="true">
            <div class="radar-ring"></div>
            <div class="radar-ring r2"></div>
            <div class="radar-crosshair"></div>
            <div class="radar-sweep"></div>
            <div class="radar-blip b1"></div>
            <div class="radar-blip b2"></div>
            <div class="radar-blip b3"></div>
            <div class="radar-core"></div>
          </div>
          <div id="quantum-sport-pill" class="quantum-sport-pill">FUTBOL · RADAR +EV</div>
          <div id="quantum-status-text" class="quantum-status">Iniciando escaneo...</div>
          <div class="quantum-sub">QUANTBET QUANT ENGINE · GMT-4</div>
        </div>
      `;
      document.body.appendChild(radarOverlay);
    }

    if (!unlockOverlay) {
      unlockOverlay = document.createElement('div');
      unlockOverlay.id = 'unlock-splash-overlay';
      unlockOverlay.className = 'quantum-overlay';
      unlockOverlay.innerHTML = `
        <div class="quantum-box" style="max-width:290px;">
          <div class="unlock-ring"><span class="unlock-check">✓</span></div>
          <div class="quantum-sport-pill">ACCESO AUTORIZADO</div>
          <div class="quantum-status">QUANTBET TERMINAL</div>
          <div class="quantum-sub">Bóveda sincronizada</div>
        </div>
      `;
      document.body.appendChild(unlockOverlay);
    }
  }

  /* ==========================================================================
   * 2. ODÓMETRO NUMÉRICO A 60 FPS (ANTI-PARPADEO)
   * ======================================================================== */
  function animateValue(el, targetVal, formatter, duration = 680) {
    if (!el) return;
    const target = Number(targetVal || 0);
    const isEco = window.QuantMotion && window.QuantMotion.isEco();

    // Cancelar animación previa en el mismo elemento si llega una actualización rápida
    const prevId = activeFrames.get(el);
    if (prevId) cancelAnimationFrame(prevId);

    const hasPrev = el.dataset.odoVal !== undefined;
    const startVal = hasPrev ? Number(el.dataset.odoVal) : 0;

    if (isEco || (hasPrev && Math.abs(target - startVal) < 0.0001)) {
      el.textContent = formatter(target);
      el.dataset.odoVal = String(target);
      return;
    }

    const startTime = performance.now();
    const step = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Ease-out cúbico suave estilo tablero bursátil
      const eased = 1 - Math.pow(1 - t, 3);
      const current = startVal + (target - startVal) * eased;
      el.textContent = formatter(current);

      if (t < 1) {
        activeFrames.set(el, requestAnimationFrame(step));
      } else {
        el.textContent = formatter(target);
        el.dataset.odoVal = String(target);
        activeFrames.delete(el);
      }
    };

    activeFrames.set(el, requestAnimationFrame(step));
  }

  /* ==========================================================================
   * 3. RADAR CUÁNTICO (APERTURA Y CIERRE)
   * ======================================================================== */
  function openRadar(deporte) {
    ensureOverlays();
    const pill = document.getElementById('quantum-sport-pill');
    const statusEl = document.getElementById('quantum-status-text');
    if (pill) pill.textContent = `${String(deporte || 'FUTBOL').toUpperCase()} · RADAR +EV`;

    let idx = 0;
    if (statusEl) statusEl.textContent = RADAR_STEPS[0];

    clearInterval(radarTimer);
    radarTimer = setInterval(() => {
      idx = (idx + 1) % RADAR_STEPS.length;
      if (statusEl) statusEl.textContent = RADAR_STEPS[idx];
    }, 1700);

    radarOverlay.classList.add('visible');
    if (window.QuantMotion) window.QuantMotion.haptic('tap');
  }

  function closeRadar() {
    clearInterval(radarTimer);
    radarTimer = null;
    if (radarOverlay) radarOverlay.classList.remove('visible');
  }

  /* ==========================================================================
   * 4. RITUAL DE DESBLOQUEO (0.85 s) Y DESTELLO DE VICTORIA
   * ======================================================================== */
  function playUnlockSplash() {
    if (window.QuantMotion && window.QuantMotion.isEco()) return;
    ensureOverlays();
    unlockOverlay.classList.add('visible');
    if (window.QuantMotion) window.QuantMotion.haptic('success');

    setTimeout(() => {
      if (unlockOverlay) unlockOverlay.classList.remove('visible');
    }, 850);
  }

  function celebrateWin() {
    if (window.QuantMotion && window.QuantMotion.isEco()) return;
    if (window.QuantMotion) window.QuantMotion.haptic('success');

    const hero = document.getElementById('hero-bankroll-card');
    if (hero) {
      hero.classList.remove('hero-win-flash');
      void hero.offsetWidth;
      hero.classList.add('hero-win-flash');
    }

    const layer = document.createElement('div');
    layer.className = 'win-burst-layer';
    const colors = ['#00E676', '#DFC066', '#5CFFAD', '#F6E299'];

    for (let i = 0; i < 18; i++) {
      const spark = document.createElement('span');
      spark.className = 'win-spark';
      const angle = (Math.PI * 2 * i) / 18 + (Math.random() * 0.25);
      const dist = 68 + Math.random() * 95;
      spark.style.setProperty('--tx', `${Math.cos(angle) * dist}px`);
      spark.style.setProperty('--ty', `${Math.sin(angle) * dist}px`);
      spark.style.setProperty('--spark-color', colors[i % colors.length]);
      layer.appendChild(spark);
    }

    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 1050);
  }

  window.QuantEffects = {
    animateValue,
    openRadar,
    closeRadar,
    playUnlockSplash,
    celebrateWin
  };
})();