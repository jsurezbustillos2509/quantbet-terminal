/**
 * QUANTBET TERMINAL v2.0 — COREOGRAFÍA FÍSICA (GSAP 3)
 * - Transiciones con inercia elástica entre pestañas
 * - Entrada escalonada fluida de KPIs y tarjetas 3D
 * - Micro-física táctil en botones primarios y dock inferior
 */

(function () {
  function canAnimate() {
    if (typeof window.gsap === 'undefined') return false;
    if (document.body.classList.contains('eco-mode')) return false;
    return true;
  }

  function initGSAP() {
    if (typeof window.gsap === 'undefined') return;
    document.body.classList.add('gsap-ready');

    // Micro-física elástica al presionar botones interactivos
    document.addEventListener('pointerdown', (e) => {
      if (!canAnimate()) return;
      const btn = e.target.closest('.btn, .profile-btn, .turno-btn, .nav-btn');
      if (!btn || btn.disabled) return;
      gsap.to(btn, { scale: 0.94, duration: 0.12, ease: 'power2.out', overwrite: 'auto' });
    }, { passive: true });

    const release = (e) => {
      if (!canAnimate()) return;
      const btn = e.target.closest('.btn, .profile-btn, .turno-btn, .nav-btn');
      if (!btn) return;
      gsap.to(btn, { scale: 1, duration: 0.36, ease: 'back.out(2.2)', overwrite: 'auto' });
    };
    document.addEventListener('pointerup', release, { passive: true });
    document.addEventListener('pointercancel', release, { passive: true });
  }

  function onViewSwitch(viewId) {
    if (!canAnimate()) return;
    const view = document.getElementById(viewId);
    if (!view) return;

    if (window.QuantWebGL) window.QuantWebGL.pulse(0x00E676);

    const blocks = view.querySelectorAll('.card, .kpi-box, .picks-filter-bar');
    if (!blocks.length) return;

    gsap.killTweensOf(blocks);
    gsap.fromTo(
      blocks,
      { y: 20, opacity: 0, scale: 0.975 },
      {
        y: 0,
        opacity: 1,
        scale: 1,
        duration: 0.46,
        stagger: 0.042,
        ease: 'power3.out',
        clearProps: 'transform,opacity'
      }
    );
  }

  function animateCards(selector) {
    if (!canAnimate()) return;
    const cards = document.querySelectorAll(selector);
    if (!cards.length) return;

    gsap.killTweensOf(cards);
    gsap.fromTo(
      cards,
      { y: 24, opacity: 0, rotateX: 8 },
      {
        y: 0,
        opacity: 1,
        rotateX: 0,
        duration: 0.52,
        stagger: 0.06,
        ease: 'power3.out',
        clearProps: 'transform,opacity'
      }
    );
  }

  document.addEventListener('DOMContentLoaded', initGSAP);

  window.QuantGSAP = {
    onViewSwitch,
    animateCards
  };
})();