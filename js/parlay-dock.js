/**
 * QUANTBET TERMINAL v2.0 — BOLETO FLOTANTE DE COMBINADAS 3D (BLOQUE 6C)
 * - Regla de negocio: máximo 3 selecciones, sin repetir evento (anti-correlación)
 * - Multiplicador en vivo de cuotas Metabet, cuota Sharp combinada, probabilidad y +EV compuesto
 * - Carga automática de 1 toque en el formulario Operar con Stake conservador sugerido
 */

(function () {
  const MAX_LEGS = 3;
  const UNIT_PCT_BY_PROFILE = { CONSERVADOR: 0.005, MODERADO: 0.0075, AGRESIVO: 0.01 };

  const dockState = {
    legs: [],
    expanded: false,
    bankroll: 0,
    perfil: 'CONSERVADOR',
    rootEl: null
  };

  function ensureDockDom() {
    if (dockState.rootEl) return;
    const el = document.createElement('aside');
    el.id = 'parlay-dock-root';
    el.className = 'parlay-dock';
    el.setAttribute('aria-label', 'Boleto de Combinadas');
    document.body.appendChild(el);
    dockState.rootEl = el;
  }

  function syncContext(dash) {
    if (!dash) return;
    dockState.bankroll = Number((dash.kpis && dash.kpis.activo && dash.kpis.activo.bankroll_actual_bob) || 0);
    dockState.perfil = String((dash.config && dash.config.perfil_riesgo_actual) || 'CONSERVADOR').toUpperCase();
    render();
  }

  function hasPick(pickId) {
    return dockState.legs.some((l) => l.pick_id === pickId);
  }

  function addPick(pick, metabetOdd) {
    if (!pick || !pick.pick_id) return false;

    if (hasPick(pick.pick_id)) {
      notify('Este pick ya está en tu boleto combinado.', 'warn');
      return false;
    }

    if (dockState.legs.length >= MAX_LEGS) {
      notify(`Límite Poka-Yoke: máximo ${MAX_LEGS} selecciones por combinada.`, 'error');
      return false;
    }

    // Candado anti-correlación: no mezclar 2 mercados del mismo partido
    const evKey = String(pick.evento || '').toLowerCase().trim();
    if (evKey && dockState.legs.some((l) => l.evento.toLowerCase().trim() === evKey)) {
      notify('No combines dos selecciones del mismo partido (correlación de riesgo).', 'warn');
      return false;
    }

    const sharp = Math.max(1.02, Number(pick.cuota_sharp_ref || 1.50));
    const oddM = Number(metabetOdd || sharp);

    dockState.legs.push({
      pick_id: pick.pick_id,
      deporte: pick.deporte || 'Futbol',
      liga: pick.liga || '',
      evento: pick.evento || '',
      mercado: pick.mercado || '1X2',
      seleccion: pick.seleccion || '',
      cuota_sharp: sharp,
      cuota_metabet: oddM > 1.01 ? oddM : sharp
    });

    if (dockState.legs.length === 2) dockState.expanded = true;
    emitChange();
    render();
    if (window.QuantMotion) window.QuantMotion.haptic('success');
    notify(`Añadido a Combinada (${dockState.legs.length}/${MAX_LEGS}).`, 'ok');
    return true;
  }

  function removePick(pickId) {
    const before = dockState.legs.length;
    dockState.legs = dockState.legs.filter((l) => l.pick_id !== pickId);
    if (dockState.legs.length !== before) {
      if (dockState.legs.length === 0) dockState.expanded = false;
      emitChange();
      render();
      if (window.QuantMotion) window.QuantMotion.haptic('tick');
    }
  }

  function togglePick(pick, metabetOdd) {
    if (hasPick(pick.pick_id)) {
      removePick(pick.pick_id);
      return false;
    }
    return addPick(pick, metabetOdd);
  }

  function clear() {
    dockState.legs = [];
    dockState.expanded = false;
    emitChange();
    render();
  }

  function calcMetrics() {
    let sharpComb = 1;
    let metabetComb = 1;
    dockState.legs.forEach((l) => {
      sharpComb *= Number(l.cuota_sharp || 1);
      metabetComb *= Number(l.cuota_metabet || 1);
    });

    const probCombPct = sharpComb > 0 ? (1 / sharpComb) * 100 : 0;
    const evCombPct = sharpComb > 0 ? ((metabetComb / sharpComb) - 1) * 100 : 0;
    // Stake conservador reducido por varianza de combinadas (máx 3 para 2 patas, máx 2 para 3 patas)
    const suggestedStake = dockState.legs.length >= 3 ? 1 : 2;
    const unitPct = UNIT_PCT_BY_PROFILE[dockState.perfil] || 0.005;
    const montoSug = dockState.bankroll > 0 ? Math.round(dockState.bankroll * unitPct * suggestedStake * 100) / 100 : 0;

    return {
      sharpComb: Math.round(sharpComb * 100) / 100,
      metabetComb: Math.round(metabetComb * 100) / 100,
      probCombPct,
      evCombPct,
      suggestedStake,
      montoSug
    };
  }

  function render() {
    ensureDockDom();
    const el = dockState.rootEl;
    const n = dockState.legs.length;

    if (n === 0) {
      el.classList.remove('visible', 'expanded');
      document.body.classList.remove('has-parlay-dock');
      el.innerHTML = '';
      return;
    }

    document.body.classList.add('has-parlay-dock');
    el.classList.add('visible');
    el.classList.toggle('expanded', dockState.expanded);

    const m = calcMetrics();
    const evClass = m.evCombPct > 0.05 ? 'green' : (m.evCombPct < -2.5 ? 'red' : 'amber');
    const riskColor = m.probCombPct >= 40 ? '#00E676' : (m.probCombPct >= 26 ? '#FFB300' : '#FF3B30');

    let warnHtml = '';
    if (n < 2) {
      warnHtml = `<div class="parlay-warn">Agrega al menos 1 selección más para activar el multiplicador de Combinada (máx. 3).</div>`;
    } else if (m.evCombPct < -2.5) {
      warnHtml = `<div class="parlay-warn">⚠️ Vig compuesto negativo (${m.evCombPct.toFixed(1)}% EV): Metabet castiga esta combinada. Verifica si alguna cuota paga mejor.</div>`;
    } else if (m.probCombPct < 28) {
      warnHtml = `<div class="parlay-warn">Alta varianza (${m.probCombPct.toFixed(1)}% prob.): Mantén Stake bajo (${m.suggestedStake}/10) para proteger tu capital.</div>`;
    }

    const legsHtml = dockState.legs.map((l, idx) => `
      <div class="parlay-leg">
        <div class="parlay-leg-info">
          <div class="parlay-leg-event">${idx + 1}. ${esc(l.evento)}</div>
          <div class="parlay-leg-sel">${esc(l.mercado)}: ${esc(l.seleccion)} <span class="muted">(Sharp ${l.cuota_sharp.toFixed(2)})</span></div>
        </div>
        <div class="parlay-leg-ctrl">
          <input type="number" step="0.01" min="1.02" class="parlay-odd-input" data-id="${esc(l.pick_id)}" value="${l.cuota_metabet.toFixed(2)}" aria-label="Cuota Metabet" />
          <button type="button" class="parlay-remove-btn" data-id="${esc(l.pick_id)}" title="Quitar">✕</button>
        </div>
      </div>
    `).join('');

    el.innerHTML = `
      <button type="button" id="btn-toggle-parlay-drawer" class="parlay-bar">
        <div class="parlay-bar-left">
          <span class="parlay-count-badge">${n}/${MAX_LEGS}</span>
          <div style="text-align:left;">
            <div class="bold" style="font-size:12px;">BOLETO COMBINADA 3D</div>
            <div class="muted-sm mono">Prob. ${m.probCombPct.toFixed(1)}% · Sug. ${m.montoSug.toFixed(2)} BOB</div>
          </div>
        </div>
        <div class="parlay-bar-right">
          <div style="text-align:right;">
            <div class="mono bold" style="font-size:15px; color:#FFFFFF;">@ ${m.metabetComb.toFixed(2)}</div>
            <div class="mono ${evClass}" style="font-size:10px; font-weight:700;">${m.evCombPct >= 0 ? '+' : ''}${m.evCombPct.toFixed(1)}% EV</div>
          </div>
          <span class="muted" style="font-size:13px;">${dockState.expanded ? '▼' : '▲'}</span>
        </div>
      </button>

      <div class="parlay-drawer">
        <div class="parlay-drawer-body">
          ${legsHtml}

          <div class="parlay-metrics-grid mono">
            <div class="parlay-metric-cell">
              <span class="label-xs">CUOTA COMB.</span>
              <div class="bold" style="font-size:14px;">${m.metabetComb.toFixed(2)}</div>
            </div>
            <div class="parlay-metric-cell">
              <span class="label-xs">PROB. REAL</span>
              <div class="bold" style="font-size:14px; color:${riskColor};">${m.probCombPct.toFixed(1)}%</div>
            </div>
            <div class="parlay-metric-cell">
              <span class="label-xs">EV COMPUESTO</span>
              <div class="bold ${evClass}" style="font-size:14px;">${m.evCombPct >= 0 ? '+' : ''}${m.evCombPct.toFixed(1)}%</div>
            </div>
          </div>

          <div class="parlay-risk-track" title="Probabilidad combinada estimada">
            <div class="parlay-risk-fill" style="width:${Math.min(100, Math.max(6, m.probCombPct))}%; background:${riskColor};"></div>
          </div>

          ${warnHtml}

          <div class="parlay-actions">
            <button type="button" id="btn-parlay-clear" class="btn btn-secondary btn-sm">Limpiar</button>
            <button type="button" id="btn-parlay-send" class="btn btn-primary btn-sm" ${n < 2 ? 'disabled' : ''}>
              ⚡ Cargar Combinada (${n} sel.) en Operar
            </button>
          </div>
        </div>
      </div>
    `;

    el.querySelector('#btn-toggle-parlay-drawer').addEventListener('click', () => {
      dockState.expanded = !dockState.expanded;
      el.classList.toggle('expanded', dockState.expanded);
      if (window.QuantMotion) window.QuantMotion.haptic('tap');
    });

    el.querySelector('#btn-parlay-clear').addEventListener('click', clear);
    el.querySelector('#btn-parlay-send').addEventListener('click', sendToOperar);

    el.querySelectorAll('.parlay-remove-btn').forEach((btn) => {
      btn.addEventListener('click', () => removePick(btn.dataset.id));
    });

    el.querySelectorAll('.parlay-odd-input').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const leg = dockState.legs.find((l) => l.pick_id === e.target.dataset.id);
        const val = Number(e.target.value);
        if (leg && !isNaN(val) && val > 1.01) {
          leg.cuota_metabet = val;
          render();
        }
      });
    });
  }

  function sendToOperar() {
    if (dockState.legs.length < 2) return;
    const m = calcMetrics();
    const deportesUnicos = [...new Set(dockState.legs.map((l) => l.deporte))];
    const payload = {
      deporte: deportesUnicos[0] || 'Futbol',
      liga: `Combinada (${dockState.legs.length} sel.)`,
      mercado: 'Combinada',
      evento: dockState.legs.map((l) => l.evento).join(' + '),
      seleccion: dockState.legs.map((l) => `${l.seleccion} (@${l.cuota_metabet.toFixed(2)})`).join(' + '),
      cuota_sharp_ref: m.sharpComb,
      cuota_metabet: m.metabetComb,
      stake_sugerido: m.suggestedStake,
      pick_ids: dockState.legs.map((l) => l.pick_id),
      notas: `Combinada IA [${dockState.legs.map((l) => l.pick_id).join(', ')}] · Prob. real ${m.probCombPct.toFixed(1)}%`
    };

    if (window.QuantAppBridge && typeof window.QuantAppBridge.loadParlayIntoOperar === 'function') {
      dockState.expanded = false;
      render();
      window.QuantAppBridge.loadParlayIntoOperar(payload);
    }
  }

  function emitChange() {
    window.dispatchEvent(new CustomEvent('quant:parlayChanged', { detail: { count: dockState.legs.length } }));
  }

  function notify(msg, type) {
    if (typeof window.showToast === 'function') window.showToast(msg, type);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  document.addEventListener('DOMContentLoaded', ensureDockDom);

  window.QuantParlay = {
    addPick,
    removePick,
    togglePick,
    hasPick,
    clear,
    syncContext,
    getLegs: () => dockState.legs.slice()
  };
})();