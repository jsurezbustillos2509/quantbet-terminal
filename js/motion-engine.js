/**
 * QUANTBET TERMINAL v1.5 — MOTOR DE FÍSICAS 3D, GIROSCOPIO Y HÁPTICA
 * - 60 FPS acelerado por GPU con interpolación suave (lerp)
 * - Auto-calibración de ángulo natural en celular (Android + iOS)
 * - Modo ECO persistente para ahorro de batería
 */

(function () {
  const MOTION_STORAGE_KEY = 'quantbet_motion_mode_v1';

  const engine = {
    ecoMode: localStorage.getItem(MOTION_STORAGE_KEY) === 'eco',
    gyroActive: false,
    gyroPermissionAsked: false,
    baseBeta: null,
    baseGamma: null,
    rafId: null,
    heroEl: null,
    targetRx: 0,
    targetRy: 0,
    targetMx: 50,
    targetMy: 30,
    currRx: 0,
    currRy: 0,
    currMx: 50,
    currMy: 30,
    lastSliderVal: null
  };

  /* ==========================================================================
   * 1. FEEDBACK HÁPTICO SILENCIOSO (ANDROID / DISPOSITIVOS COMPATIBLES)
   * ======================================================================== */
  function haptic(type) {
    if (engine.ecoMode) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;

    const patterns = {
      tap: 7,
      tick: 5,
      flip: 12,
      success: [10, 32, 16],
      warn: [16, 28, 16],
      error: [22, 30, 22, 30, 22]
    };

    try {
      navigator.vibrate(patterns[type] || 7);
    } catch (e) {}
  }

  /* ==========================================================================
   * 2. BUCLE 60 FPS DE INTERPOLACIÓN SUAVE PARA LA TARJETA HERO 3D
   * ======================================================================== */
  function startRenderLoop() {
    if (engine.rafId || engine.ecoMode || document.hidden) return;

    const tick = () => {
      if (engine.ecoMode || document.hidden) {
        engine.rafId = null;
        return;
      }

      const ease = 0.12;
      engine.currRx += (engine.targetRx - engine.currRx) * ease;
      engine.currRy += (engine.targetRy - engine.currRy) * ease;
      engine.currMx += (engine.targetMx - engine.currMx) * ease;
      engine.currMy += (engine.targetMy - engine.currMy) * ease;

      if (engine.heroEl) {
        engine.heroEl.style.setProperty('--rx', engine.currRx.toFixed(2) + 'deg');
        engine.heroEl.style.setProperty('--ry', engine.currRy.toFixed(2) + 'deg');
        engine.heroEl.style.setProperty('--mx', engine.currMx.toFixed(1) + '%');
        engine.heroEl.style.setProperty('--my', engine.currMy.toFixed(1) + '%');
      }

      engine.rafId = requestAnimationFrame(tick);
    };

    engine.rafId = requestAnimationFrame(tick);
  }

  function stopRenderLoop() {
    if (engine.rafId) {
      cancelAnimationFrame(engine.rafId);
      engine.rafId = null;
    }
    if (engine.heroEl) {
      engine.heroEl.style.setProperty('--rx', '0deg');
      engine.heroEl.style.setProperty('--ry', '0deg');
    }
  }

  /* ==========================================================================
   * 3. GIROSCOPIO MÓVIL (CON AUTO-CALIBRACIÓN) Y POINTER TILT (LAPTOP)
   * ======================================================================== */
  function onDeviceOrientation(e) {
    if (engine.ecoMode) return;
    if (e.beta === null || e.gamma === null) return;

    // Primera lectura define el ángulo natural con el que sostienes el celular
    if (engine.baseBeta === null || engine.baseGamma === null) {
      engine.baseBeta = e.beta;
      engine.baseGamma = e.gamma;
    }

    const dBeta = clamp(e.beta - engine.baseBeta, -28, 28);
    const dGamma = clamp(e.gamma - engine.baseGamma, -28, 28);

    // Suave recalibración lenta si cambias de postura
    engine.baseBeta += (e.beta - engine.baseBeta) * 0.008;
    engine.baseGamma += (e.gamma - engine.baseGamma) * 0.008;

    engine.targetRx = clamp(-dBeta * 0.30, -8.5, 8.5);
    engine.targetRy = clamp(dGamma * 0.34, -9.5, 9.5);
    engine.targetMx = clamp(50 + dGamma * 1.65, 8, 92);
    engine.targetMy = clamp(38 + dBeta * 1.45, 8, 92);
  }

  function bindGyroscope(fromUserGesture) {
    if (engine.ecoMode || engine.gyroActive) return;
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;

    // iOS 13+ exige permiso explícito iniciado por un toque del usuario
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      if (!fromUserGesture || engine.gyroPermissionAsked) return;
      engine.gyroPermissionAsked = true;
      DeviceOrientationEvent.requestPermission()
        .then((res) => {
          if (res === 'granted') {
            window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true });
            engine.gyroActive = true;
          }
        })
        .catch(() => {});
      return;
    }

    // Android y navegadores estándar: activación directa
    window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true });
    engine.gyroActive = true;
  }

  function unbindGyroscope() {
    if (!engine.gyroActive) return;
    window.removeEventListener('deviceorientation', onDeviceOrientation);
    engine.gyroActive = false;
    engine.baseBeta = null;
    engine.baseGamma = null;
  }

  function bindPointerTilt() {
    if (!engine.heroEl) return;

    const handleMove = (clientX, clientY) => {
      if (engine.ecoMode || !engine.heroEl) return;
      const rect = engine.heroEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const relX = clamp((clientX - rect.left) / rect.width, 0, 1);
      const relY = clamp((clientY - rect.top) / rect.height, 0, 1);

      engine.targetRy = (relX - 0.5) * 14;
      engine.targetRx = (0.5 - relY) * 11;
      engine.targetMx = relX * 100;
      engine.targetMy = relY * 100;
    };

    engine.heroEl.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
        handleMove(e.clientX, e.clientY);
      }
    });

    engine.heroEl.addEventListener('pointerleave', () => {
      if (!engine.gyroActive) {
        engine.targetRx = 0;
        engine.targetRy = 0;
        engine.targetMx = 50;
        engine.targetMy = 30;
      }
    });

    engine.heroEl.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches[0]) {
        handleMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });
  }

  /* ==========================================================================
   * 4. ENTRADA ESCALONADA DE TARJETAS Y MODO 3D / ECO
   * ======================================================================== */
  function animateView(viewId) {
    if (engine.ecoMode) return;
    const view = document.getElementById(viewId);
    if (!view) return;

    const items = view.querySelectorAll('.card, .kpi-box, .pick-flip-scene');
    items.forEach((el, idx) => {
      el.classList.remove('stagger-ready');
      el.style.setProperty('--stagger-i', Math.min(idx, 9));
      void el.offsetWidth; // Reinicia la animación suavemente
      el.classList.add('stagger-ready');
    });
  }

  function applyEcoState() {
    document.body.classList.toggle('eco-mode', engine.ecoMode);
    const btn = document.getElementById('btn-motion-toggle');
    if (btn) {
      btn.textContent = engine.ecoMode ? 'ECO' : '3D';
      btn.classList.toggle('active', !engine.ecoMode);
      btn.title = engine.ecoMode
        ? 'Modo Eco activo (toca para activar 3D + Giroscopio)'
        : 'Modo 3D + Giroscopio activo (toca para Modo Eco)';
    }

    if (engine.ecoMode) {
      stopRenderLoop();
      unbindGyroscope();
    } else {
      startRenderLoop();
      bindGyroscope(false);
    }
  }

  function toggleMode() {
    engine.ecoMode = !engine.ecoMode;
    localStorage.setItem(MOTION_STORAGE_KEY, engine.ecoMode ? 'eco' : 'full');
    applyEcoState();
    if (!engine.ecoMode) {
      engine.baseBeta = null;
      engine.baseGamma = null;
      bindGyroscope(true);
      haptic('success');
    }
    return engine.ecoMode;
  }

  /* ==========================================================================
   * 5. INICIALIZACIÓN AUTOMÁTICA
   * ======================================================================== */
  function init() {
    engine.heroEl = document.getElementById('hero-bankroll-card');

    // Botón 3D / ECO en barra superior
    const toggleBtn = document.getElementById('btn-motion-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        const isEco = toggleMode();
        if (typeof showToast === 'function') {
          showToast(isEco ? 'Modo ECO activado (ahorro de batería).' : 'Modo 3D + Giroscopio activado.', 'ok');
        }
      });
    }

    // Háptica sutil en slider de Stake (1 a 10) sin tocar app.js
    const stakeSlider = document.getElementById('bet-stake-range');
    if (stakeSlider) {
      stakeSlider.addEventListener('input', () => {
        if (stakeSlider.value !== engine.lastSliderVal) {
          engine.lastSliderVal = stakeSlider.value;
          haptic('tick');
        }
      });
    }

    // Pausar el bucle GPU si cambias de app en el celular
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopRenderLoop();
      } else if (!engine.ecoMode) {
        engine.baseBeta = null;
        engine.baseGamma = null;
        startRenderLoop();
      }
    });

    bindPointerTilt();
    applyEcoState();
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  document.addEventListener('DOMContentLoaded', init);

  // API pública limpia para js/app.js y js/effects-ui.js
  window.QuantMotion = {
    haptic,
    onViewSwitch: (viewId) => {
      haptic('tap');
      animateView(viewId);
    },
    isEco: () => engine.ecoMode
  };
})();