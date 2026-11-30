/**
 * QUANTBET TERMINAL v2.0 — PULSO EN VIVO (BLOQUE 6A)
 * - Cinta bursátil continua (Live Ticker) con tus métricas y próximo pick
 * - Cronómetros regresivos segundo a segundo con alerta < 30 min y bloqueo automático al inicio
 */

(function () {
  let tickerWrap = null;
  let lastDashboard = null;
  let countdownInterval = null;

  function ensureTickerDom() {
    if (tickerWrap) return;
    const topbar = document.querySelector('.topbar');
    if (!topbar) return;

    tickerWrap = document.createElement('div');
    tickerWrap.className = 'live-ticker-wrap';
    tickerWrap.innerHTML = '<div id="live-ticker-track" class="live-ticker-track"><span class="ticker-item"><span class="ticker-live-dot"></span>QUANTBET QUANT FEED · SINCRONIZANDO...</span></div>';
    topbar.insertAdjacentElement('afterend', tickerWrap);
  }

  function onDashboardUpdate(dash) {
    lastDashboard = dash;
    ensureTickerDom();
    renderTicker(dash);
    refreshCountdowns();
    startClock();
  }

  function renderTicker(dash) {
    const track = document.getElementById('live-ticker-track');
    if (!track || !dash) return;

    const cfg = dash.config || {};
    const kpi = (dash.kpis && dash.kpis.activo) || {};
    const ia = dash.auditoria_ia || {};
    const picks = dash.picks || [];

    const bank = Number(kpi.bankroll_actual_bob || 0).toFixed(2);
    const pnlHoy = Number(kpi.pnl_hoy_bob || 0);
    const yieldPct = (Number(kpi.yield_pct || 0) * 100).toFixed(1);
    const iaWr = (Number(ia.win_rate_pct || 0) * 100).toFixed(1);
    const iaYield = (Number(ia.yield_1u_pct || 0) * 100).toFixed(1);

    // Buscar el próximo pick abierto más cercano en el tiempo
    const nowMs = Date.now();
    const proxPick = picks
      .filter((p) => String(p.estado_pick || 'ABIERTO').toUpperCase() === 'ABIERTO' && p.fecha_partido_iso)
      .map((p) => ({ p, ms: new Date(p.fecha_partido_iso).getTime() }))
      .filter((x) => !isNaN(x.ms) && x.ms > nowMs)
      .sort((a, b) => a.ms - b.ms)[0];

    const items = [
      `<span class="ticker-item"><span class="ticker-live-dot"></span>MODO <strong class="${cfg.modo_operacion === 'REAL' ? 'green' : 'amber'}">${esc(cfg.modo_operacion || 'SIMULACION')}</strong></span>`,
      `<span class="ticker-item">BANK <strong class="green">${bank} BOB</strong></span>`,
      `<span class="ticker-item">P&amp;L HOY <strong class="${pnlHoy > 0 ? 'green' : pnlHoy < 0 ? 'red' : ''}">${pnlHoy > 0 ? '+' : ''}${pnlHoy.toFixed(2)} BOB</strong></span>`,
      `<span class="ticker-item">YIELD <strong class="${Number(kpi.yield_pct) >= 0 ? 'green' : 'red'}">${yieldPct}%</strong></span>`,
      `<span class="ticker-item">PERFIL <strong class="amber">${esc(cfg.perfil_riesgo_actual || 'CONSERVADOR')}</strong></span>`,
      `<span class="ticker-item">AUDITORÍA IA: WR <strong>${iaWr}%</strong> · YIELD <strong class="${Number(ia.yield_1u_pct) >= 0 ? 'green' : 'red'}">${iaYield}%</strong></span>`
    ];

    if (proxPick) {
      const diffTxt = formatDuration(proxPick.ms - nowMs);
      items.push(
        `<span class="ticker-item">PRÓXIMO PICK: <strong class="green">${esc(proxPick.p.evento)}</strong> (${diffTxt})</span>`
      );
    }

    const joined = items.join('<span class="ticker-sep">◆</span>');
    // Duplicamos el contenido para scroll continuo sin saltos
    track.innerHTML = joined + '<span class="ticker-sep">◆</span>' + joined + '<span class="ticker-sep">◆</span>';
  }

  function startClock() {
    if (countdownInterval) return;
    countdownInterval = setInterval(() => {
      if (document.hidden) return;
      refreshCountdowns();
    }, 1000);
  }

  function refreshCountdowns() {
    const bars = document.querySelectorAll('.pick-countdown-bar[data-kickoff]');
    if (!bars.length) return;
    const nowMs = Date.now();

    bars.forEach((bar) => {
      const iso = bar.dataset.kickoff;
      const kickoffMs = iso ? new Date(iso).getTime() : NaN;
      if (isNaN(kickoffMs)) return;

      const diffMs = kickoffMs - nowMs;
      const timerEl = bar.querySelector('.cd-timer');
      const labelEl = bar.querySelector('.cd-label');

      if (diffMs <= 0) {
        bar.classList.remove('cd-urgent');
        bar.classList.add('cd-live');
        if (labelEl) labelEl.textContent = 'ESTADO';
        if (timerEl) timerEl.textContent = 'PARTIDO INICIADO';

        // Bloqueo Poka-Yoke en vivo si el reloj llega a 00:00:00 mientras miras la tarjeta
        const scene = bar.closest('.pick-flip-scene');
        if (scene) {
          const btnUse = scene.querySelector('.btn-use-pick');
          if (btnUse && !btnUse.disabled) {
            btnUse.disabled = true;
            btnUse.classList.remove('btn-primary');
            btnUse.classList.add('btn-secondary');
            btnUse.textContent = '🔒 Partido Iniciado';
          }
        }
        return;
      }

      if (timerEl) timerEl.textContent = formatDuration(diffMs);
      const isUrgent = diffMs <= 30 * 60 * 1000;
      bar.classList.toggle('cd-urgent', isUrgent);
    });
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const hms = [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
    return days > 0 ? `${days}d ${hms}` : hms;
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  document.addEventListener('DOMContentLoaded', ensureTickerDom);

  window.QuantLive = {
    onDashboardUpdate,
    refreshCountdowns
  };
})();