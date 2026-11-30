/**
 * QUANTBET TERMINAL v2.0 — MODO MAZO TÁCTIL 3D (QUANT SWIPE DECK — BLOQUE 6C)
 * - Física táctil 60 FPS en el celular (arrastra derecha = +Combinada, izquierda = descartar hoy)
 * - Giro 3D 180° integrado dentro del mazo para auditar argumentos y riesgos sin salir
 * - Memoria de descartados por sesión con opción de restaurar al instante
 */

(function () {
  const DISCARD_KEY = 'quantbet_swipe_discarded_v1';
  const UNIT_PCT = { CONSERVADOR: 0.005, MODERADO: 0.0075, AGRESIVO: 0.01 };

  const deck = {
    mode: 'lista', // 'lista' | 'mazo'
    allPicks: [],
    dash: null,
    discarded: loadDiscarded()
  };

  function loadDiscarded() {
    try {
      const raw = sessionStorage.getItem(DISCARD_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveDiscarded() {
    try {
      sessionStorage.setItem(DISCARD_KEY, JSON.stringify(deck.discarded));
    } catch (e) {}
  }

  function getOpenDeckPicks() {
    return (deck.allPicks || []).filter((p) => {
      const est = String(p.estado_pick || 'ABIERTO').toUpperCase();
      const fase = String(p.fase_pick || 'ABIERTO').toUpperCase();
      const openAndActive = est === 'ABIERTO' && fase === 'ABIERTO' && !p.registrado_en_bank;
      return openAndActive && deck.discarded.indexOf(p.pick_id) === -1;
    });
  }

  function setData(filteredPicks, dash) {
    deck.allPicks = Array.isArray(filteredPicks) ? filteredPicks : [];
    deck.dash = dash || deck.dash;
    updateDeckBadge();
    if (deck.mode === 'mazo') render();
  }

  function setMode(newMode) {
    deck.mode = newMode === 'mazo' ? 'mazo' : 'lista';
    const listEl = document.getElementById('picks-list');
    const stageEl = document.getElementById('picks-swipe-stage');
    const btnLista = document.getElementById('btn-mode-lista');
    const btnMazo = document.getElementById('btn-mode-mazo');

    if (btnLista) btnLista.classList.toggle('active', deck.mode === 'lista');
    if (btnMazo) btnMazo.classList.toggle('active', deck.mode === 'mazo');
    if (listEl) listEl.classList.toggle('hidden', deck.mode === 'mazo');
    if (stageEl) stageEl.classList.toggle('hidden', deck.mode !== 'mazo');

    if (window.QuantMotion) window.QuantMotion.haptic('tap');
    if (deck.mode === 'mazo') render();
  }

  function updateDeckBadge() {
    const btnMazo = document.getElementById('btn-mode-mazo');
    if (!btnMazo) return;
    const count = getOpenDeckPicks().length;
    btnMazo.textContent = `🃏 Mazo 3D (${count})`;
  }

  function render() {
    const stage = document.getElementById('picks-swipe-stage');
    if (!stage) return;

    const queue = getOpenDeckPicks();
    updateDeckBadge();

    if (!queue.length) {
      const hasDiscarded = deck.discarded.length > 0;
      stage.innerHTML = `
        <div class="card center" style="width:100%;">
          <div class="brand-badge" style="margin:0 auto 10px;">MAZO COMPLETADO</div>
          <p class="bold">Has revisado todos los picks abiertos</p>
          <p class="muted" style="margin:6px 0 14px;">
            ${hasDiscarded ? `Descartaste ${deck.discarded.length} pick(s) en esta sesión.` : 'Escanea otro deporte o cambia a vista Lista para revisar picks concluidos.'}
          </p>
          <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
            ${hasDiscarded ? '<button type="button" id="btn-deck-restore" class="btn btn-secondary btn-sm">↺ Restaurar descartados</button>' : ''}
            <button type="button" id="btn-deck-to-list" class="btn btn-primary btn-sm">Ver vista Lista</button>
          </div>
        </div>
      `;

      const btnRestore = stage.querySelector('#btn-deck-restore');
      if (btnRestore) {
        btnRestore.addEventListener('click', () => {
          deck.discarded = [];
          saveDiscarded();
          render();
        });
      }
      const btnToList = stage.querySelector('#btn-deck-to-list');
      if (btnToList) btnToList.addEventListener('click', () => setMode('lista'));
      return;
    }

    const top = queue[0];
    const remaining = queue.length;
    const bankroll = Number((deck.dash && deck.dash.kpis && deck.dash.kpis.activo && deck.dash.kpis.activo.bankroll_actual_bob) || 0);
    const perfil = String((deck.dash && deck.dash.config && deck.dash.config.perfil_riesgo_actual) || 'CONSERVADOR').toUpperCase();
    const montoSug = Math.max(1, Math.round(bankroll * (UNIT_PCT[perfil] || 0.005) * (top.stake_sugerido || 1) * 100) / 100);
    const probPct = top.prob_estimada_pct > 1 ? top.prob_estimada_pct : top.prob_estimada_pct * 100;
    const sharpRef = Number(top.cuota_sharp_ref || 1.60);
    const fechaLabel = top.fecha_partido_iso
      ? `${top.fecha_partido_iso.slice(8, 10)}/${top.fecha_partido_iso.slice(5, 7)} ${top.fecha_partido_iso.slice(11, 16)}`
      : (top.hora_partido_gmt4 || '--:--');

    const argsHtml = (top.args_estadisticos || []).map((a) => `<li>${esc(a)}</li>`).join('');
    const riesgosHtml = (top.riesgos_cualitativos || []).map((r) => `<li>${esc(r)}</li>`).join('');
    const inParlay = window.QuantParlay && window.QuantParlay.hasPick(top.pick_id);

    stage.innerHTML = `
      <div class="swipe-deck-stack">
        ${remaining >= 3 ? '<div class="swipe-card-ghost ghost-2"></div>' : ''}
        ${remaining >= 2 ? '<div class="swipe-card-ghost ghost-1"></div>' : ''}

        <div id="active-swipe-card" class="swipe-card-wrap">
          <div class="swipe-stamp swipe-stamp-right">+ COMBINAR</div>
          <div class="swipe-stamp swipe-stamp-left">DESCARTAR</div>

          <div class="pick-flip-scene" id="swipe-flip-scene">
            <div class="pick-flip-inner">
              <div class="pick-face pick-face-front ticket-card">
                <div class="ticket-top">
                  <span class="label-xs">${esc(top.deporte)} · ${esc(top.liga)} · ${esc(fechaLabel)} GMT-4</span>
                  <span class="tag ${top.estado_dato === 'PENDIENTE_CONFIRMACION' ? 'tag-amber' : 'tag-green'}">${top.estado_dato === 'PENDIENTE_CONFIRMACION' ? 'PENDIENTE CONF.' : 'CONFIRMADO'}</span>
                </div>

                <div class="ticket-event" style="font-size:16px; margin-top:4px;">${esc(top.evento)}</div>
                <div class="ticket-sel" style="font-size:14px;">${esc(top.mercado)}: <strong>${esc(top.seleccion)}</strong></div>

                ${top.fecha_partido_iso ? `<div class="pick-countdown-bar" data-kickoff="${esc(top.fecha_partido_iso)}"><span class="cd-dot"></span><span class="cd-label">INICIA EN</span><span class="cd-timer mono">--:--:--</span></div>` : ''}

                <div class="ticket-meta" style="margin-top:6px;">
                  <span class="green bold">STAKE ${top.stake_sugerido}/10</span>
                  <span>Sug: ${montoSug.toFixed(2)} BOB</span>
                  <span>Prob: ${probPct.toFixed(1)}%</span>
                  <span>Ref: ${sharpRef.toFixed(2)}</span>
                </div>

                <div class="stake-bar-track" style="margin:9px 0 12px;">
                  <div class="stake-bar-fill" style="width:${Math.min(100, (top.stake_sugerido || 1) * 10)}%;"></div>
                </div>

                <div class="pick-result-banner mono" style="margin-top:4px;">
                  <span>Mín. +EV Metabet: <strong class="green">${Number(top.cuota_minima_ev || sharpRef).toFixed(2)}</strong></span>
                  <span class="muted">Carta 1 de ${remaining}</span>
                </div>

                <div class="ticket-footer" style="margin-top:12px;">
                  <span class="label-xs mono">${esc(top.pick_id)}</span>
                  <span class="label-xs ${inParlay ? 'amber' : 'muted'}">${inParlay ? '✔ EN BOLETO' : 'DESLIZA ◄ / ►'}</span>
                </div>
              </div>

              <div class="pick-face pick-face-back ticket-card">
                <div>
                  <div class="ticket-top">
                    <span class="label-xs mono">${esc(top.pick_id)} · EXPEDIENTE 3D</span>
                    <button type="button" class="flip-trigger-btn btn-swipe-unflip">↺ Volver</button>
                  </div>
                  <div class="ticket-event" style="margin-bottom:8px;">${esc(top.evento)}</div>
                  <strong class="green" style="font-size:12px;">▲ Argumentos Estadísticos</strong>
                  <ul class="pick-back-list">${argsHtml || '<li>Sin detalle</li>'}</ul>
                  <strong class="amber" style="font-size:12px;">▼ Riesgos Cualitativos</strong>
                  <ul class="pick-back-list">${riesgosHtml || '<li>Sin detalle</li>'}</ul>
                </div>
                <div class="pick-result-banner mono">
                  <span class="label-xs">AUDITORÍA IA</span>
                  <span class="amber">⚡ LIQUIDACIÓN AUTOMÁTICA</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="swipe-controls">
        <button type="button" id="swipe-btn-no" class="swipe-ctrl-btn ctrl-no" title="Descartar hoy">✕</button>
        <button type="button" id="swipe-btn-flip" class="swipe-ctrl-btn ctrl-flip" title="Girar tarjeta 3D">↻</button>
        <button type="button" id="swipe-btn-parlay" class="swipe-ctrl-btn ctrl-parlay" title="Sumar a Combinada">＋</button>
        <button type="button" id="swipe-btn-bet" class="swipe-ctrl-btn ctrl-bet" title="Apostar Simple ahora">⚡</button>
      </div>
      <div class="swipe-hint mono">◄ Descartar · ↻ Girar 180° · ＋ Combinada · ⚡ Apostar Simple ►</div>
    `;

    if (window.QuantLive) window.QuantLive.refreshCountdowns();
    bindTopCardGestures(stage, top);
  }

  function bindTopCardGestures(stage, topPick) {
    const cardEl = stage.querySelector('#active-swipe-card');
    const flipScene = stage.querySelector('#swipe-flip-scene');
    const stampRight = stage.querySelector('.swipe-stamp-right');
    const stampLeft = stage.querySelector('.swipe-stamp-left');

    const flipCard = () => {
      if (!flipScene) return;
      flipScene.classList.toggle('is-flipped');
      if (window.QuantMotion) window.QuantMotion.haptic('flip');
    };

    const flyOut = (direction, onDone) => {
      if (!cardEl) return onDone();
      const xOut = direction === 'right' ? window.innerWidth * 1.15 : -window.innerWidth * 1.15;
      const rot = direction === 'right' ? 18 : -18;
      cardEl.classList.remove('dragging');
      cardEl.style.transform = `translate3d(${xOut}px, -24px, 0) rotate(${rot}deg)`;
      cardEl.style.opacity = '0';
      setTimeout(onDone, 280);
    };

    const handleDiscard = () => {
      if (window.QuantMotion) window.QuantMotion.haptic('tick');
      flyOut('left', () => {
        if (deck.discarded.indexOf(topPick.pick_id) === -1) {
          deck.discarded.push(topPick.pick_id);
          saveDiscarded();
        }
        render();
      });
    };

    const handleAddParlay = () => {
      if (window.QuantWebGL) window.QuantWebGL.pulse(0x00E676);
      if (window.QuantParlay) window.QuantParlay.addPick(topPick, topPick.cuota_sharp_ref);
      flyOut('right', () => {
        if (deck.discarded.indexOf(topPick.pick_id) === -1) {
          deck.discarded.push(topPick.pick_id);
          saveDiscarded();
        }
        render();
      });
    };

    const handleDirectBet = () => {
      if (window.QuantMotion) window.QuantMotion.haptic('success');
      if (window.QuantAppBridge && typeof window.QuantAppBridge.loadSinglePickIntoOperar === 'function') {
        window.QuantAppBridge.loadSinglePickIntoOperar(topPick, topPick.cuota_sharp_ref);
      }
    };

    stage.querySelector('#swipe-btn-no').addEventListener('click', handleDiscard);
    stage.querySelector('#swipe-btn-flip').addEventListener('click', flipCard);
    stage.querySelector('#swipe-btn-parlay').addEventListener('click', handleAddParlay);
    stage.querySelector('#swipe-btn-bet').addEventListener('click', handleDirectBet);

    const btnUnflip = stage.querySelector('.btn-swipe-unflip');
    if (btnUnflip) btnUnflip.addEventListener('click', flipCard);

    // Física táctil de arrastre (Pointer Events: funciona en celular y laptop)
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let isDragging = false;

    cardEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, input')) return;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      dx = 0;
      cardEl.classList.add('dragging');
      try { cardEl.setPointerCapture(e.pointerId); } catch (err) {}
    });

    cardEl.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      dx = e.clientX - startX;
      const dy = (e.clientY - startY) * 0.18;
      const rot = Math.max(-16, Math.min(16, dx * 0.065));
      cardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg)`;

      const progress = Math.min(1, Math.abs(dx) / 95);
      if (dx > 12) {
        stampRight.style.opacity = progress.toFixed(2);
        stampLeft.style.opacity = '0';
      } else if (dx < -12) {
        stampLeft.style.opacity = progress.toFixed(2);
        stampRight.style.opacity = '0';
      } else {
        stampRight.style.opacity = '0';
        stampLeft.style.opacity = '0';
      }
    });

    const endDrag = () => {
      if (!isDragging) return;
      isDragging = false;
      cardEl.classList.remove('dragging');
      stampRight.style.opacity = '0';
      stampLeft.style.opacity = '0';

      if (dx > 85) {
        handleAddParlay();
      } else if (dx < -85) {
        handleDiscard();
      } else {
        cardEl.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
      }
    };

    cardEl.addEventListener('pointerup', endDrag);
    cardEl.addEventListener('pointercancel', endDrag);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  document.addEventListener('DOMContentLoaded', () => {
    const btnLista = document.getElementById('btn-mode-lista');
    const btnMazo = document.getElementById('btn-mode-mazo');
    if (btnLista) btnLista.addEventListener('click', () => setMode('lista'));
    if (btnMazo) btnMazo.addEventListener('click', () => setMode('mazo'));
  });

  window.QuantSwipeDeck = {
    setData,
    setMode,
    getMode: () => deck.mode,
    render
  };
})();