/**
 * QUANTBET TERMINAL — FRONTEND ENGINE (SPRINT 1)
 * Arquitectura: Mobile-First SPA + Google Apps Script JSON Proxy
 */

const FIXED_API_URL = 'https://script.google.com/macros/s/AKfycbyDn_8LTDE9y4o_gTcqa-vJ8oCER0kawjE_l7MyawdBFBsdTBMSdozK_fBI4l16ltKU/exec';

const STORAGE_KEYS = {
  API_PIN: 'quantbet_api_pin_v1'
};

const PERFIL_META = {
  CONSERVADOR: { rank: 1, unitPct: 0.005, maxPct: 0.05, defaultSl: 0.08, tagClass: 'tag-green' },
  MODERADO:    { rank: 2, unitPct: 0.0075, maxPct: 0.075, defaultSl: 0.12, tagClass: 'tag-amber' },
  AGRESIVO:    { rank: 3, unitPct: 0.01, maxPct: 0.10, defaultSl: 0.15, tagClass: 'tag-red' }
};

const state = {
  apiUrl: FIXED_API_URL,
  apiPin: localStorage.getItem(STORAGE_KEYS.API_PIN) || '',
  dashboard: null,
  chartMode: 'bankroll',   // 'bankroll' | 'drawdown'
  histFilter: 'PENDIENTE', // 'PENDIENTE' | 'CERRADA' | 'TODAS'
  chartInstance: null,
  picksStatusFilter: 'ABIERTOS', // 'ABIERTOS' | 'CONCLUIDOS' | 'TODOS'
  picksSportFilter: 'TODOS',
  activePickOrigenId: 'MANUAL',
  busy: false
};

const $ = (id) => document.getElementById(id);

/* ============================================================================
 * INICIALIZACIÓN Y EVENTOS
 * ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();

  if (!state.apiUrl || !state.apiUrl.endsWith('/exec') || !state.apiPin) {
    openAuthOverlay();
  } else {
    loadDashboard();
  }
});

function bindEvents() {
  // Autenticación
  $('btn-connect').addEventListener('click', handleConnect);
  $('input-api-pin').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleConnect();
  });

  // Topbar
  $('btn-refresh').addEventListener('click', () => loadDashboard(true));
  $('btn-mode-toggle').addEventListener('click', handleToggleMode);

  // Navegación inferior Mobile-First
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Gráfico: Bankroll vs Drawdown
  $('btn-chart-bankroll').addEventListener('click', () => {
    state.chartMode = 'bankroll';
    $('btn-chart-bankroll').classList.add('active');
    $('btn-chart-drawdown').classList.remove('active');
    renderChart();
  });

  $('btn-chart-drawdown').addEventListener('click', () => {
    state.chartMode = 'drawdown';
    $('btn-chart-drawdown').classList.add('active');
    $('btn-chart-bankroll').classList.remove('active');
    renderChart();
  });

  // Perfiles de Riesgo (Poka-Yoke Anti-Tilt)
  document.querySelectorAll('.profile-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleChangeProfile(btn.dataset.perfil));
  });

  // Selector de Turno Semanal
  document.querySelectorAll('.turno-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleChangeTurno(btn.dataset.turno));
  });

  // Escaneo Multi-Deporte + Actualización de Resultados IA + Filtros
  $('btn-scan-now').addEventListener('click', handleScanDeporte);
  $('btn-update-results').addEventListener('click', handleUpdateResultadosIA);
  $('btn-picks-abiertos').addEventListener('click', () => setPicksStatusFilter('ABIERTOS', 'btn-picks-abiertos'));
  $('btn-picks-concluidos').addEventListener('click', () => setPicksStatusFilter('CONCLUIDOS', 'btn-picks-concluidos'));
  $('btn-picks-todos').addEventListener('click', () => setPicksStatusFilter('TODOS', 'btn-picks-todos'));
  $('picks-filter-sport').addEventListener('change', (e) => {
    state.picksSportFilter = e.target.value;
    renderPicksList();
  });

  // Formulario Operar + Calculadora Metabet +EV + Medidor Stake
  $('bet-cuota-sharp').addEventListener('input', updateLiveEvCalculator);
  $('bet-cuota-metabet').addEventListener('input', () => {
    updateLiveEvCalculator();
    updatePotentialProfit();
  });
  $('bet-stake-range').addEventListener('input', () => updateStakeCalculator(true));
  $('bet-monto-bob').addEventListener('input', () => updateStakeCalculator(false));
  $('form-nueva-apuesta').addEventListener('submit', handleSubmitBet);

  // Filtros de Historial
  $('btn-hist-pendientes').addEventListener('click', () => setHistFilter('PENDIENTE', 'btn-hist-pendientes'));
  $('btn-hist-cerradas').addEventListener('click', () => setHistFilter('CERRADA', 'btn-hist-cerradas'));
  $('btn-hist-todas').addEventListener('click', () => setHistFilter('TODAS', 'btn-hist-todas'));

  // Modal Liquidación
  $('btn-close-liq').addEventListener('click', closeLiquidarModal);
  $('btn-liq-ganada').addEventListener('click', () => submitLiquidacion('GANADA'));
  $('btn-liq-perdida').addEventListener('click', () => submitLiquidacion('PERDIDA'));
  $('btn-liq-void').addEventListener('click', () => submitLiquidacion('VOID'));

  // Modal Movimiento de Caja (Depósito / Retiro)
  $('btn-open-mov-modal').addEventListener('click', openMovModal);
  $('btn-close-mov').addEventListener('click', closeMovModal);
  $('btn-submit-mov').addEventListener('click', handleSubmitMovimiento);

  // System Prompt y Desconexión
  $('btn-save-prompt').addEventListener('click', handleSavePrompt);
  $('btn-reset-connection').addEventListener('click', handleResetConnection);
}

/* ============================================================================
 * COMUNICACIÓN CON BACKEND (APPS SCRIPT PROXY)
 * ========================================================================== */

async function apiCall(action, data = {}) {
  if (!state.apiUrl || !state.apiPin) {
    openAuthOverlay();
    throw new Error('Configura tu URL y PIN primero.');
  }

  setLoading(true);
  try {
    // Se envía como text/plain para evitar bloqueos CORS en Apps Script
    const response = await fetch(state.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        pin: state.apiPin,
        action: action,
        data: data
      })
    });

    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw new Error('El servidor no devolvió JSON válido. Verifica que la URL termine en /exec y el acceso sea "Cualquier persona".');
    }

    if (!json.ok) {
      throw new Error(json.error || 'Error desconocido en el backend.');
    }

    return json;
  } finally {
    setLoading(false);
  }
}

async function handleConnect() {
  const pin = $('input-api-pin').value.trim();
  const errBox = $('auth-error');

  errBox.classList.add('hidden');

  if (!FIXED_API_URL.startsWith('https://script.google.com/') || !FIXED_API_URL.endsWith('/exec')) {
    errBox.textContent = 'Falta pegar tu URL real en FIXED_API_URL dentro de app.js.';
    errBox.classList.remove('hidden');
    return;
  }

  if (!pin) {
    errBox.textContent = 'Ingresa tu PIN de seguridad.';
    errBox.classList.remove('hidden');
    return;
  }

  state.apiUrl = FIXED_API_URL;
  state.apiPin = pin;

  try {
    const res = await apiCall('getDashboard');
    localStorage.setItem(STORAGE_KEYS.API_PIN, pin);
    $('auth-overlay').classList.add('hidden');
    if (window.QuantEffects) window.QuantEffects.playUnlockSplash();
    applyDashboard(res);
    showToast('Terminal desbloqueada.', 'ok');
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
}

async function loadDashboard(showConfirmToast = false) {
  try {
    const res = await apiCall('getDashboard');
    applyDashboard(res);
    if (showConfirmToast) showToast('Datos sincronizados con Google Sheets.', 'ok');
  } catch (err) {
    showToast(err.message, 'error');
    if (err.message.toLowerCase().includes('pin')) {
      openAuthOverlay(err.message);
    }
  }
}

async function handleScanDeporte() {
  if (state.busy) return;
  const deporte = $('scan-sport-select').value || 'Futbol';
  const btn = $('btn-scan-now');
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ Escaneando...';

  try {
    if (window.QuantEffects) window.QuantEffects.openRadar(deporte);
    const res = await apiCall('escanearDeporte', { deporte });
    if (res.dashboard) applyDashboard(res.dashboard);
    if (res.picks_creados > 0 && window.QuantEffects) window.QuantEffects.celebrateWin();
    showToast(res.mensaje || 'Escaneo completado.', res.picks_creados > 0 ? 'ok' : 'warn');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (window.QuantEffects) window.QuantEffects.closeRadar();
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function handleUpdateResultadosIA() {
  if (state.busy) return;
  const btn = $('btn-update-results');
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ Buscando...';

  try {
    const res = await apiCall('actualizarResultadosIA');
    if (res.dashboard) applyDashboard(res.dashboard);
    showToast(res.mensaje || 'Resultados actualizados.', res.liquidados > 0 ? 'ok' : 'warn');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function handleLiquidarPickManual(pickId, estado_pick) {
  if (state.busy) return;
  let marcador_final = '';
  if (estado_pick !== 'ABIERTO') {
    const input = window.prompt(`Marcador final opcional para ${pickId} (${estado_pick}) — ej: 2-1 (deja vacío si no aplica):`, '');
    if (input === null) return; // Usuario canceló
    marcador_final = input.trim();
  }

  try {
    const res = await apiCall('liquidarPickManual', { pick_id: pickId, estado_pick, marcador_final });
    if (res.dashboard) applyDashboard(res.dashboard);
    showToast(res.mensaje, estado_pick === 'PERDIDA' ? 'warn' : 'ok');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function setPicksStatusFilter(status, activeBtnId) {
  state.picksStatusFilter = status;
  ['btn-picks-abiertos', 'btn-picks-concluidos', 'btn-picks-todos'].forEach((id) => {
    $(id).classList.toggle('active', id === activeBtnId);
  });
  renderPicksList();
}

/* ============================================================================
 * RENDERIZADO GLOBAL DEL DASHBOARD
 * ========================================================================== */

function applyDashboard(dash) {
  state.dashboard = dash;

  renderTopbar();
  renderAlerts();
  renderHeroAndKpis();
  renderProfilesAndTurnos();
  renderChart();
  renderCategoriasTable();
  renderAuditoriaIA();
  renderPicksList();
  renderApuestasList();
  updateStakeCalculator(true);

  if (window.QuantLive) window.QuantLive.onDashboardUpdate(dash);
  if (window.QuantCharts) window.QuantCharts.onDashboardUpdate(dash);
  if (window.QuantParlay) window.QuantParlay.syncContext(dash);
  if (window.QuantLab) window.QuantLab.onDashboardUpdate(dash);
  const promptVal = dash.config.system_prompt_gemini || '';
  if ($('textarea-system-prompt') && document.activeElement !== $('textarea-system-prompt')) {
    $('textarea-system-prompt').value = promptVal;
  }
}

function renderTopbar() {
  const { config, timestamp } = state.dashboard;
  const modo = String(config.modo_operacion || 'SIMULACION').toUpperCase();
  const pill = $('btn-mode-toggle');
  const badgeText = $('mode-badge-text');

  badgeText.textContent = modo;
  pill.classList.toggle('mode-real', modo === 'REAL');
  pill.classList.toggle('mode-sim', modo !== 'REAL');

  const hora = timestamp ? timestamp.slice(11, 16) : '--:--';
  $('last-sync-text').textContent = `SYNC ${hora} GMT-4`;
}

function renderAlerts() {
  const { alertas, config } = state.dashboard;
  const container = $('alerts-container');
  const html = [];

  if (alertas.stop_loss) {
    html.push(`
      <div class="alert-banner alert-red">
        <strong>STOP-LOSS DIARIO ALCANZADO:</strong> El registro de nuevas apuestas está bloqueado hoy por protección de capital (${escapeHtml(config.perfil_riesgo_actual)}).
      </div>
    `);
  }

  if (alertas.racha_negativa_alerta) {
    html.push(`
      <div class="alert-banner alert-amber">
        <strong>ALERTA ANTI-TILT:</strong> Llevas 3 o más pérdidas consecutivas. Respeta tu stake plano y evita forzar cuotas para recuperar.
      </div>
    `);
  }

  if (alertas.stop_win_domingo) {
    html.push(`
      <div class="alert-banner alert-green">
        <strong>STOP-WIN DOMINICAL:</strong> Cerraste la semana en +${fmtMoney(alertas.pnl_semanal_bob)} BOB. Retiro sugerido (30%): <strong>${fmtMoney(alertas.retiro_sugerido_bob)} BOB</strong>.
      </div>
    `);
  }

  container.innerHTML = html.join('');
}

function renderHeroAndKpis() {
  const { config, kpis, alertas } = state.dashboard;
  const activo = kpis.activo;
  const perfil = String(config.perfil_riesgo_actual || 'CONSERVADOR').toUpperCase();
  const meta = PERFIL_META[perfil] || PERFIL_META.CONSERVADOR;

  // Hero Bankroll con Odómetro 60 FPS
  const odo = (el, val, fmt) => window.QuantEffects
    ? window.QuantEffects.animateValue(el, val, fmt)
    : (el.textContent = fmt(val));

  odo($('kpi-bankroll'), activo.bankroll_actual_bob, (v) => fmtMoney(v));

  const perfilTag = $('kpi-perfil-tag');
  perfilTag.textContent = perfil;
  perfilTag.className = `tag ${meta.tagClass}`;

  const pnlHoyEl = $('kpi-pnl-hoy');
  pnlHoyEl.className = `mono bold ${colorClass(activo.pnl_hoy_bob)}`;
  odo(pnlHoyEl, activo.pnl_hoy_bob, (v) => `${v > 0 ? '+' : ''}${fmtMoney(v)} BOB`);

  // Cálculo informativo del límite Stop-Loss diario en BOB
  const slKey = `stop_loss_${perfil.toLowerCase()}_pct`;
  const slPct = normalizePct(config[slKey], meta.defaultSl);
  const slBob = activo.bankroll_actual_bob * slPct;
  $('kpi-stop-loss-info').textContent = `${(slPct * 100).toFixed(0)}% (-${fmtMoney(slBob)} BOB)`;

  // 6 KPIs Financieros con Odómetro
  setKpiMetric('kpi-yield', fmtPct(activo.yield_pct), activo.yield_pct, true);
  setKpiMetric('kpi-roi', fmtPct(activo.roi_pct), activo.roi_pct, true);
  setKpiMetric('kpi-winrate', fmtPct(activo.win_rate_pct, false), activo.win_rate_pct >= 0.5 ? 1 : 0, false, activo.win_rate_pct);
  setKpiMetric('kpi-clv', fmtPct(activo.clv_medio_pct), activo.clv_medio_pct, true);

  const ddVal = Math.abs(Number(activo.drawdown_max_pct || 0));
  const ddEl = $('kpi-drawdown');
  ddEl.textContent = ddVal > 0 ? `-${(ddVal * 100).toFixed(1)}%` : '0.0%';
  ddEl.className = `kpi-val mono ${ddVal >= 0.10 ? 'red' : ddVal > 0 ? 'amber' : ''}`;

  const racha = Number(activo.racha_actual || 0);
  const rachaEl = $('kpi-racha');
  rachaEl.textContent = racha > 0 ? `+${racha}W` : racha < 0 ? `${racha}L` : '0';
  rachaEl.className = `kpi-val mono ${colorClass(racha)}`;

  // Bloqueo del botón de registro si Stop-Loss está activo
  const submitBtn = $('btn-submit-bet');
  if (alertas.stop_loss) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'BLOQUEADO POR STOP-LOSS DIARIO';
  } else {
    submitBtn.disabled = false;
    submitBtn.textContent = 'REGISTRAR APUESTA EN BANK';
  }
}

function renderProfilesAndTurnos() {
  const { config, alertas, kpis } = state.dashboard;
  const perfilActual = String(config.perfil_riesgo_actual || 'CONSERVADOR').toUpperCase();
  const rankActual = (PERFIL_META[perfilActual] || PERFIL_META.CONSERVADOR).rank;
  const turnoActual = String(config.turno_semanal || 'MANANA').toUpperCase();

  document.querySelectorAll('.profile-btn').forEach((btn) => {
    const p = btn.dataset.perfil;
    const rankP = (PERFIL_META[p] || PERFIL_META.CONSERVADOR).rank;
    btn.classList.toggle('active', p === perfilActual);
    const blockedUp = rankP > rankActual && !alertas.puede_subir_perfil;
    btn.classList.toggle('locked', blockedUp);
  });

  const noteEl = $('cooldown-status-text');
  if (kpis.activo.pnl_hoy_bob < 0) {
    noteEl.textContent = 'Candado Anti-Tilt ACTIVO: P&L diario negativo. Solo puedes mantener o bajar tu perfil.';
    noteEl.className = 'helper-note red';
  } else if (alertas.cooldown_horas_restantes > 0) {
    noteEl.textContent = `Candado 24h ACTIVO: Faltan ${alertas.cooldown_horas_restantes} h para poder subir de perfil.`;
    noteEl.className = 'helper-note amber';
  } else {
    noteEl.textContent = 'Candado Anti-Tilt libre: Puedes ajustar tu perfil según tu plan de riesgo.';
    noteEl.className = 'helper-note green';
  }

  document.querySelectorAll('.turno-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.turno === turnoActual);
  });
}

function renderChart() {
  const curva = (state.dashboard && state.dashboard.curva) || [];
  if (window.QuantCharts && window.QuantCharts.renderMainChart(curva, state.chartMode)) {
    return;
  }
  const canvas = $('main-chart');
  if (!canvas || typeof Chart === 'undefined') return;

  if (state.chartInstance) {
    state.chartInstance.destroy();
    state.chartInstance = null;
  }

  const isBank = state.chartMode === 'bankroll';
  const labels = curva.length
    ? curva.map((p) => (p.fecha_iso ? p.fecha_iso.slice(5, 16).replace('T', ' ') : p.mov_id))
    : ['Inicio'];

  const values = curva.length
    ? curva.map((p) => (isBank ? p.saldo_bob : p.drawdown_pct))
    : [0];

  const ctx = canvas.getContext('2d');
  const strokeColor = isBank ? '#00E676' : '#FF3B30';
  const grad = ctx.createLinearGradient(0, 0, 0, 195);
  if (isBank) {
    grad.addColorStop(0, 'rgba(0, 230, 118, 0.34)');
    grad.addColorStop(0.65, 'rgba(212, 175, 55, 0.08)');
    grad.addColorStop(1, 'rgba(6, 8, 11, 0.0)');
  } else {
    grad.addColorStop(0, 'rgba(255, 59, 48, 0.34)');
    grad.addColorStop(1, 'rgba(6, 8, 11, 0.0)');
  }

  const isEco = window.QuantMotion && window.QuantMotion.isEco();
  state.chartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: isBank ? 'Bankroll (BOB)' : 'Drawdown (%)',
        data: values,
        borderColor: strokeColor,
        backgroundColor: grad,
        borderWidth: 2.5,
        pointRadius: curva.length <= 15 ? 4 : 1.5,
        pointHoverRadius: 6,
        pointBackgroundColor: isBank ? '#DFC066' : '#FF3B30',
        pointBorderColor: strokeColor,
        pointBorderWidth: 1.5,
        fill: true,
        tension: 0.32
      }]
    },
    options: {
      animation: isEco ? false : { duration: 750, easing: 'easeOutQuart' },
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1E2329',
          borderColor: '#2B3139',
          borderWidth: 1,
          titleColor: '#EAECEF',
          bodyColor: strokeColor,
          callbacks: {
            label: (ctx) => isBank
              ? ` ${fmtMoney(ctx.parsed.y)} BOB`
              : ` ${Number(ctx.parsed.y).toFixed(2)}%`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: '#848E9C', maxTicksLimit: 5, font: { size: 10 } },
          grid: { color: 'rgba(43, 49, 57, 0.35)' }
        },
        y: {
          ticks: {
            color: '#848E9C',
            font: { size: 10 },
            callback: (v) => isBank ? `${v}` : `${v}%`
          },
          grid: { color: 'rgba(43, 49, 57, 0.35)' }
        }
      }
    }
  });
}

function renderCategoriasTable() {
  const cats = (state.dashboard && state.dashboard.categorias) || [];
  const tbody = $('cat-table-body');

  if (!cats.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="muted center">Sin datos aún.</td></tr>';
    return;
  }

  tbody.innerHTML = cats.map((c, idx) => {
    const dividerClass = idx === 5 ? 'cat-divider' : '';
    const pnlColor = colorClass(c.pnl_bob);
    const yieldColor = colorClass(c.yield_pct);
    return `
      <tr class="${dividerClass}">
        <td>${escapeHtml(c.categoria)}</td>
        <td>${c.apuestas}</td>
        <td>${(Number(c.win_rate_pct || 0) * 100).toFixed(0)}%</td>
        <td class="${pnlColor}">${c.pnl_bob > 0 ? '+' : ''}${fmtMoney(c.pnl_bob)}</td>
        <td class="${yieldColor}">${fmtPct(c.yield_pct)}</td>
      </tr>
    `;
  }).join('');
}

/* ============================================================================
 * VISTA 2: PICKS DEL DÍA (LISTA PREPARADA PARA SPRINT 2)
 * ========================================================================== */

function renderAuditoriaIA() {
  const a = (state.dashboard && state.dashboard.auditoria_ia) || {
    total_emitidos: 0, abiertos: 0, en_juego: 0, pendientes_resultado: 0,
    cerrados: 0, ganadas: 0, perdidas: 0, voids: 0,
    win_rate_pct: 0, pnl_1u: 0, yield_1u_pct: 0,
    pnl_stake_u: 0, yield_stake_pct: 0, racha_ia: 0, calibracion_stake: []
  };

  $('ia-record-sub').textContent = `${a.ganadas}G - ${a.perdidas}P - ${a.voids}V · ${a.cerrados} liquidados`;

  const rachaEl = $('ia-racha-badge');
  rachaEl.textContent = a.racha_ia > 0 ? `Racha: +${a.racha_ia}W` : a.racha_ia < 0 ? `Racha: ${a.racha_ia}L` : 'Racha: 0';
  rachaEl.className = `tag mono ${a.racha_ia > 0 ? 'tag-green' : a.racha_ia < 0 ? 'tag-red' : ''}`;

  const wrEl = $('ia-winrate');
  wrEl.textContent = `${(Number(a.win_rate_pct || 0) * 100).toFixed(1)}%`;
  wrEl.className = `kpi-val mono ${a.win_rate_pct >= 0.55 ? 'green' : a.cerrados > 0 && a.win_rate_pct < 0.45 ? 'red' : ''}`;
  $('ia-pendientes-sub').textContent = `${a.pendientes_resultado} por liquidar`;

  const p1El = $('ia-pnl-1u');
  p1El.textContent = `${a.pnl_1u > 0 ? '+' : ''}${Number(a.pnl_1u || 0).toFixed(2)}u`;
  p1El.className = `kpi-val mono ${colorClass(a.pnl_1u)}`;
  $('ia-yield-1u').textContent = `Yield ${fmtPct(a.yield_1u_pct)}`;

  const pSEl = $('ia-pnl-stake');
  pSEl.textContent = `${a.pnl_stake_u > 0 ? '+' : ''}${Number(a.pnl_stake_u || 0).toFixed(2)}u`;
  pSEl.className = `kpi-val mono ${colorClass(a.pnl_stake_u)}`;
  $('ia-yield-stake').textContent = `Yield ${fmtPct(a.yield_stake_pct)}`;

  $('ia-total-emitidos').textContent = `${a.total_emitidos} picks`;

  // Contadores en pestañas de filtro
  const totalAbiertos = a.abiertos + a.en_juego + a.pendientes_resultado;
  $('btn-picks-abiertos').textContent = `Abiertos (${totalAbiertos})`;
  $('btn-picks-concluidos').textContent = `Concluidos (${a.cerrados})`;

  // Tabla de calibración por nivel de Stake
  const calBody = $('ia-calibracion-body');
  const cal = a.calibracion_stake || [];
  if (!cal.length || a.cerrados === 0) {
    calBody.innerHTML = '<tr><td colspan="5" class="muted center">Sin picks liquidados aún.</td></tr>';
  } else {
    calBody.innerHTML = cal.map((c) => `
      <tr>
        <td>${escapeHtml(c.rango)}</td>
        <td>${c.apuestas}</td>
        <td>${(Number(c.win_rate_pct || 0) * 100).toFixed(0)}%</td>
        <td class="${colorClass(c.pnl_stake_u)}">${c.pnl_stake_u > 0 ? '+' : ''}${Number(c.pnl_stake_u || 0).toFixed(2)}u</td>
        <td class="${colorClass(c.yield_stake_pct)}">${fmtPct(c.yield_stake_pct)}</td>
      </tr>
    `).join('');
  }
}

function renderPicksList() {
  const allPicks = (state.dashboard && state.dashboard.picks) || [];
  const container = $('picks-list');

  const picks = allPicks.filter((p) => {
    const est = String(p.estado_pick || 'ABIERTO').toUpperCase();
    const passStatus =
      state.picksStatusFilter === 'TODOS' ||
      (state.picksStatusFilter === 'ABIERTOS' && est === 'ABIERTO') ||
      (state.picksStatusFilter === 'CONCLUIDOS' && est !== 'ABIERTO');
    const passSport =
      state.picksSportFilter === 'TODOS' ||
      String(p.deporte || '').toLowerCase() === state.picksSportFilter.toLowerCase();
    return passStatus && passSport;
  });

  if (!picks.length) {
    container.innerHTML = `
      <div class="card center">
        <p class="bold">Sin picks en esta vista</p>
        <p class="muted" style="margin-top:6px;">
          Cambia el filtro superior o selecciona un deporte y toca <strong>⚡ Escanear</strong> para analizar la jornada.
        </p>
      </div>
    `;
    return;
  }

  const bankroll = Number(state.dashboard.kpis.activo.bankroll_actual_bob || 0);
  const perfil = String(state.dashboard.config.perfil_riesgo_actual || 'CONSERVADOR').toUpperCase();
  const unitPct = (PERFIL_META[perfil] || PERFIL_META.CONSERVADOR).unitPct;

  container.innerHTML = picks.map((p) => {
    const est = String(p.estado_pick || 'ABIERTO').toUpperCase();
    const fase = String(p.fase_pick || 'ABIERTO').toUpperCase();
    const isConcluido = est !== 'ABIERTO';
    const isStarted = isConcluido || fase === 'EN_JUEGO' || fase === 'PENDIENTE_RESULTADO';

    let badgeClass = 'tag-green';
    let badgeText = 'CONFIRMADO';
    let cardClass = '';

    if (est === 'GANADA') {
      badgeClass = 'tag-green';
      badgeText = p.marcador_final ? `✔ GANADA (${p.marcador_final})` : '✔ GANADA';
      cardClass = 'pick-card-ganada';
    } else if (est === 'PERDIDA') {
      badgeClass = 'tag-red';
      badgeText = p.marcador_final ? `✖ PERDIDA (${p.marcador_final})` : '✖ PERDIDA';
      cardClass = 'pick-card-perdida';
    } else if (est === 'VOID') {
      badgeClass = 'tag';
      badgeText = '↺ VOID';
      cardClass = 'pick-card-void';
    } else if (fase === 'EN_JUEGO') {
      badgeClass = 'tag-blue';
      badgeText = '⏱ EN JUEGO';
      cardClass = 'pick-card-locked';
    } else if (fase === 'PENDIENTE_RESULTADO') {
      badgeClass = 'tag-amber';
      badgeText = '⏳ POR LIQUIDAR';
      cardClass = 'pick-card-locked';
    } else if (p.estado_dato === 'PENDIENTE_CONFIRMACION') {
      badgeClass = 'tag-amber';
      badgeText = 'PENDIENTE CONF.';
    }

    const fechaLabel = p.fecha_partido_iso
      ? `${p.fecha_partido_iso.slice(8, 10)}/${p.fecha_partido_iso.slice(5, 7)} ${p.fecha_partido_iso.slice(11, 16)}`
      : (p.hora_partido_gmt4 || '--:--');

    const montoSug = Math.max(1, round2(bankroll * unitPct * p.stake_sugerido));
    const probPct = p.prob_estimada_pct > 1 ? p.prob_estimada_pct : p.prob_estimada_pct * 100;

    const argsHtml = (p.args_estadisticos || []).map((a) => `<li>${escapeHtml(a)}</li>`).join('');
    const riesgosHtml = (p.riesgos_cualitativos || []).map((r) => `<li>${escapeHtml(r)}</li>`).join('');

    // Bloque central: Calculadora Metabet si está abierto; Banner de Resultado IA si concluyó
    let middleBlock = '';
    if (isConcluido) {
      const p1 = Number(p.pnl_ia_1u || 0);
      const pS = Number(p.pnl_ia_stake || 0);
      middleBlock = `
        <div class="pick-result-banner mono">
          <span>Marcador: <strong>${escapeHtml(p.marcador_final || '--')}</strong></span>
          <span class="${colorClass(p1)}">1u: <strong>${p1 > 0 ? '+' : ''}${p1.toFixed(2)}u</strong></span>
          <span class="${colorClass(pS)}">Stake: <strong>${pS > 0 ? '+' : ''}${pS.toFixed(2)}u</strong></span>
        </div>
      `;
    } else if (!isStarted) {
      const sharpRef = Number(p.cuota_sharp_ref || 1.60);
      const minOdd = Math.max(1.05, round2(sharpRef - 0.25));
      const maxOdd = round2(sharpRef + 0.35);
      const fairPct = Math.max(8, Math.min(92, ((sharpRef - minOdd) / (maxOdd - minOdd)) * 100));

      middleBlock = `
        <div class="ev-thermo-box" data-sharp="${sharpRef}" data-monto="${montoSug}" style="--fair-pct:${fairPct.toFixed(1)}%;">
          <div class="ev-thermo-top">
            <span class="label-xs">TERMÓMETRO CUOTA METABET</span>
            <div class="ev-thermo-input-wrap">
              <span class="label-xs">@</span>
              <input type="number" step="0.01" min="1.02" class="pick-metabet-input" data-sharp="${sharpRef}" value="${sharpRef.toFixed(2)}" />
            </div>
          </div>
          <div class="ev-thermo-slider-wrap">
            <div class="ev-fair-marker" title="Cuota justa Sharp: ${sharpRef.toFixed(2)}"></div>
            <input type="range" class="ev-thermo-range" min="${minOdd.toFixed(2)}" max="${maxOdd.toFixed(2)}" step="0.01" value="${sharpRef.toFixed(2)}" />
          </div>
          <div class="ev-thermo-scale mono">
            <span>${minOdd.toFixed(2)} (-EV)</span>
            <span>Justa ${sharpRef.toFixed(2)}</span>
            <span>${maxOdd.toFixed(2)} (+EV)</span>
          </div>
          <div class="ev-thermo-readout">
            <span class="mono bold pick-ev-out">0.00% NEUTRO</span>
            <span class="mono pick-net-out">+${fmtMoney(montoSug * (sharpRef - 1))} BOB netos</span>
          </div>
        </div>
      `;
    }

    const manualLiqBlock = '';

    // Estado del botón de registro en Bank (bloqueado automáticamente al iniciar el partido)
    let actionBtnHtml = '';
    if (p.registrado_en_bank) {
      actionBtnHtml = `<button class="btn btn-secondary btn-sm" disabled>✔ En tu Bank</button>`;
    } else if (isConcluido) {
      actionBtnHtml = `<button class="btn btn-secondary btn-sm" disabled>Concluido</button>`;
    } else if (isStarted) {
      actionBtnHtml = `<button class="btn btn-secondary btn-sm" disabled>🔒 Partido Iniciado</button>`;
    } else {
      const inParlay = window.QuantParlay && window.QuantParlay.hasPick(p.pick_id);
      actionBtnHtml = `
        <div class="pick-cta-group">
          <button type="button" class="btn ${inParlay ? 'btn-gold-outline' : 'btn-secondary'} btn-sm btn-add-parlay" data-pick-id="${escapeHtml(p.pick_id)}">${inParlay ? '✔ Comb.' : '+ Comb.'}</button>
          <button type="button" class="btn btn-primary btn-sm btn-use-pick" data-pick-id="${escapeHtml(p.pick_id)}">Apostar</button>
        </div>
      `;
    }

    return `
      <div class="pick-flip-scene" data-pick-id="${escapeHtml(p.pick_id)}">
        <div class="pick-flip-inner">
          <!-- CARA FRONTAL: OPERACIÓN RÁPIDA + METABET +EV -->
          <div class="pick-face pick-face-front ticket-card ${cardClass}">
            <div class="ticket-top">
              <span class="label-xs">${escapeHtml(p.deporte)} · ${escapeHtml(p.liga)} · ${escapeHtml(fechaLabel)} GMT-4</span>
              <span class="tag ${badgeClass}">${escapeHtml(badgeText)}</span>
            </div>
            <div class="ticket-event">${escapeHtml(p.evento)}</div>
            <div class="ticket-sel">${escapeHtml(p.mercado)}: <strong>${escapeHtml(p.seleccion)}</strong></div>
            ${(!isStarted && p.fecha_partido_iso) ? `<div class="pick-countdown-bar" data-kickoff="${escapeHtml(p.fecha_partido_iso)}"><span class="cd-dot"></span><span class="cd-label">INICIA EN</span><span class="cd-timer mono">--:--:--</span></div>` : ''}

            <div class="ticket-meta">
              <span class="green bold">STAKE ${p.stake_sugerido}/10</span>
              <span>Sug: ${fmtMoney(montoSug)} BOB</span>
              <span>Prob: ${probPct.toFixed(1)}%</span>
              <span>Ref: ${Number(p.cuota_sharp_ref || 0).toFixed(2)}</span>
              <span>Min +EV: ${Number(p.cuota_minima_ev || 0).toFixed(2)}</span>
            </div>
            <div class="stake-bar-track" style="margin:8px 0 2px;">
              <div class="stake-bar-fill" style="width:${Math.min(100, p.stake_sugerido * 10)}%;"></div>
            </div>

            ${middleBlock}
            ${manualLiqBlock}

            <div class="ticket-footer">
              <button type="button" class="flip-trigger-btn btn-flip-pick">↻ Análisis 3D</button>
              ${actionBtnHtml}
            </div>
          </div>

          <!-- REVERSO 3D: AUDITORÍA ESTADÍSTICA, RIESGOS Y CONTROL MANUAL -->
          <div class="pick-face pick-face-back ticket-card ${cardClass}">
            <div>
              <div class="ticket-top">
                <span class="label-xs mono">${escapeHtml(p.pick_id)} · EXPEDIENTE IA</span>
                <button type="button" class="flip-trigger-btn btn-flip-pick">↺ Volver</button>
              </div>
              <div class="ticket-event" style="margin-bottom:8px;">${escapeHtml(p.evento)}</div>

              <strong class="green" style="font-size:12px;">▲ Argumentos Estadísticos</strong>
              <ul class="pick-back-list">${argsHtml || '<li>Sin detalle estadístico</li>'}</ul>

              <strong class="amber" style="font-size:12px;">▼ Riesgos Cualitativos</strong>
              <ul class="pick-back-list">${riesgosHtml || '<li>Sin detalle cualitativo</li>'}</ul>

              ${p.fuentes_grounding ? `<div class="pick-back-sources">Fuentes: ${escapeHtml(p.fuentes_grounding)}</div>` : ''}
            </div>

            <div class="pick-result-banner mono" style="margin-top:6px;">
              <span class="label-xs">AUDITORÍA IA</span>
              <span class="${isConcluido ? 'green' : 'amber'}">${isConcluido ? '✔ CERRADO VÍA /SCORES' : '⚡ LIQUIDACIÓN AUTOMÁTICA'}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  // Enlazar Termómetro Deslizante Metabet (+EV Slider + aura dinámica)
  if (window.QuantCharts) window.QuantCharts.bindThermoSliders(container);

  // Botón de 1 clic: precarga el formulario Operar con los datos del Pick abierto
  container.querySelectorAll('.btn-use-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pick = allPicks.find((x) => x.pick_id === btn.dataset.pickId);
      if (!pick) return;
      const card = btn.closest('.ticket-card');
      const metabetInput = card.querySelector('.pick-metabet-input');
      const metabetTyped = metabetInput ? metabetInput.value : '';

      state.activePickOrigenId = pick.pick_id;
      $('bet-tipo').value = 'SIMPLE';
      $('bet-deporte').value = pick.deporte || 'Futbol';
      $('bet-liga').value = pick.liga || '';
      $('bet-mercado').value = pick.mercado || '1X2';
      $('bet-evento').value = pick.evento || '';
      $('bet-seleccion').value = pick.seleccion || '';
      $('bet-cuota-sharp').value = pick.cuota_sharp_ref || '';
      $('bet-cuota-metabet').value = metabetTyped || pick.cuota_sharp_ref || '';
      $('bet-stake-range').value = Math.min(10, Math.max(1, pick.stake_sugerido || 2));

      updateLiveEvCalculator();
      updateStakeCalculator(true);
      switchView('view-operar');
      showToast(`Pick ${pick.pick_id} cargado. Verifica la cuota en Metabet y confirma.`, 'ok');
    });
  });

  // Botones de giro 3D 180° (Frente <-> Reverso)
  container.querySelectorAll('.btn-flip-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      const scene = btn.closest('.pick-flip-scene');
      if (scene) {
        scene.classList.toggle('is-flipped');
        if (window.QuantMotion) window.QuantMotion.haptic('flip');
      }
    });
  });

  if (window.QuantLive) window.QuantLive.refreshCountdowns();
// Botones + Combinar (toma la cuota exacta ajustada en el Termómetro Metabet)
  container.querySelectorAll('.btn-add-parlay').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pick = allPicks.find((x) => x.pick_id === btn.dataset.pickId);
      if (!pick || !window.QuantParlay) return;
      const scene = btn.closest('.pick-flip-scene');
      const metabetInput = scene ? scene.querySelector('.pick-metabet-input') : null;
      const oddVal = metabetInput ? Number(metabetInput.value) : Number(pick.cuota_sharp_ref || 1.50);
      window.QuantParlay.togglePick(pick, oddVal);
    });
  });

  if (window.QuantSwipeDeck) window.QuantSwipeDeck.setData(picks, state.dashboard);
  if (window.QuantLive) window.QuantLive.refreshCountdowns();
  if (window.QuantGSAP) window.QuantGSAP.animateCards('#picks-list .pick-flip-scene');
}

// Sincronizar estado visual de botones "+ Comb." cuando cambia el Boleto Flotante
window.addEventListener('quant:parlayChanged', () => {
  if (!window.QuantParlay) return;
  document.querySelectorAll('.btn-add-parlay').forEach((btn) => {
    const active = window.QuantParlay.hasPick(btn.dataset.pickId);
    btn.textContent = active ? '✔ Comb.' : '+ Comb.';
    btn.classList.toggle('btn-gold-outline', active);
    btn.classList.toggle('btn-secondary', !active);
  });
});

// Puente limpio para que Parlay Dock y Mazo 3D carguen tickets directo en Operar
window.QuantAppBridge = {
  loadSinglePickIntoOperar: (pick, metabetOdd) => {
    if (!pick) return;
    state.activePickOrigenId = pick.pick_id;
    $('bet-tipo').value = 'SIMPLE';
    $('bet-deporte').value = pick.deporte || 'Futbol';
    $('bet-liga').value = pick.liga || '';
    $('bet-mercado').value = pick.mercado || '1X2';
    $('bet-evento').value = pick.evento || '';
    $('bet-seleccion').value = pick.seleccion || '';
    $('bet-cuota-sharp').value = pick.cuota_sharp_ref || '';
    $('bet-cuota-metabet').value = metabetOdd || pick.cuota_sharp_ref || '';
    $('bet-stake-range').value = Math.min(10, Math.max(1, pick.stake_sugerido || 2));
    updateLiveEvCalculator();
    updateStakeCalculator(true);
    switchView('view-operar');
    showToast(`Pick ${pick.pick_id} cargado desde el Mazo 3D.`, 'ok');
  },
  loadParlayIntoOperar: (p) => {
    state.activePickOrigenId = (p.pick_ids && p.pick_ids.length) ? p.pick_ids.join(',') : 'MANUAL';
    $('bet-tipo').value = 'COMBINADA';
    $('bet-deporte').value = p.deporte || 'Futbol';
    $('bet-liga').value = p.liga || 'Combinada';
    $('bet-mercado').value = 'Combinada';
    $('bet-evento').value = p.evento || '';
    $('bet-seleccion').value = p.seleccion || '';
    $('bet-cuota-sharp').value = p.cuota_sharp_ref || '';
    $('bet-cuota-metabet').value = p.cuota_metabet || '';
    $('bet-stake-range').value = Math.min(10, Math.max(1, p.stake_sugerido || 2));
    $('bet-notas').value = p.notas || '';
    updateLiveEvCalculator();
    updateStakeCalculator(true);
    switchView('view-operar');
    showToast('Combinada cargada con Stake conservador sugerido. Revisa y confirma.', 'ok');
  }
};

/* ============================================================================
 * VISTA 3: OPERAR, CALCULADORA +EV Y MEDIDOR DE STAKE
 * ========================================================================== */

function updateLiveEvCalculator() {
  const sharp = Number($('bet-cuota-sharp').value || 0);
  const metabet = Number($('bet-cuota-metabet').value || 0);
  const badge = $('ev-live-badge');
  const detail = $('ev-live-detail');

  if (sharp > 1.01 && metabet > 1.01) {
    const evPct = ((metabet / sharp) - 1) * 100;
    const probJusta = (1 / sharp) * 100;

    if (evPct > 0) {
      badge.textContent = `+${evPct.toFixed(2)}% +EV`;
      badge.className = 'tag tag-green';
      detail.textContent = `VALOR POSITIVO: Prob. justa ${probJusta.toFixed(1)}%. Metabet paga por encima del mercado sharp.`;
      detail.className = 'ev-detail mono green';
    } else if (evPct > -2.5) {
      badge.textContent = `${evPct.toFixed(2)}% NEUTRO`;
      badge.className = 'tag tag-amber';
      detail.textContent = `Margen ajustado (Prob. justa ${probJusta.toFixed(1)}%). Solo operar si el análisis cualitativo es muy fuerte.`;
      detail.className = 'ev-detail mono amber';
    } else {
      badge.textContent = `${evPct.toFixed(2)}% -EV`;
      badge.className = 'tag tag-red';
      detail.textContent = `ALERTA -EV: Metabet castiga demasiado esta cuota frente a referencia (${sharp.toFixed(2)}). Evalúa descartar.`;
      detail.className = 'ev-detail mono red';
    }
  } else {
    badge.textContent = 'Ingresa cuotas';
    badge.className = 'tag';
    detail.textContent = 'Compara la cuota justa global contra lo que paga Metabet.';
    detail.className = 'ev-detail mono';
  }
}

function updateStakeCalculator(recalcMontoFromSlider) {
  const stake = Number($('bet-stake-range').value || 1);
  $('stake-value-display').textContent = `STAKE ${stake} / 10`;
  $('stake-bar-fill').style.width = `${stake * 10}%`;

  const bankroll = state.dashboard ? Number(state.dashboard.kpis.activo.bankroll_actual_bob || 0) : 0;
  const perfil = state.dashboard ? String(state.dashboard.config.perfil_riesgo_actual || 'CONSERVADOR').toUpperCase() : 'CONSERVADOR';
  const unitPct = (PERFIL_META[perfil] || PERFIL_META.CONSERVADOR).unitPct;

  if (recalcMontoFromSlider && bankroll > 0) {
    const sugerido = round2(bankroll * unitPct * stake);
    $('bet-monto-bob').value = sugerido > 0 ? sugerido.toFixed(2) : '';
  }

  const monto = Number($('bet-monto-bob').value || 0);
  const pctReal = bankroll > 0 ? (monto / bankroll) * 100 : (stake * unitPct * 100);
  $('stake-pct-display').textContent = `${pctReal.toFixed(2)}% del bank (${perfil})`;

  updatePotentialProfit();
}

function updatePotentialProfit() {
  const monto = Number($('bet-monto-bob').value || 0);
  const cuota = Number($('bet-cuota-metabet').value || 0);
  const profit = (monto > 0 && cuota > 1) ? monto * (cuota - 1) : 0;
  $('potential-profit-bob').textContent = `+${fmtMoney(profit)} BOB netos`;
}

async function handleSubmitBet(e) {
  e.preventDefault();
  if (state.busy) return;

  const payload = {
    tipo_ticket: $('bet-tipo').value,
    deporte: $('bet-deporte').value,
    liga: $('bet-liga').value.trim(),
    mercado: $('bet-mercado').value,
    evento: $('bet-evento').value.trim(),
    seleccion: $('bet-seleccion').value.trim(),
    cuota_sharp_ref: $('bet-cuota-sharp').value ? Number($('bet-cuota-sharp').value) : '',
    cuota_metabet: Number($('bet-cuota-metabet').value),
    stake_nivel: Number($('bet-stake-range').value),
    monto_bob: Number($('bet-monto-bob').value),
    pick_origen_id: state.activePickOrigenId || 'MANUAL',
    notas: $('bet-notas').value.trim()
  };

  try {
    const res = await apiCall('registrarApuesta', payload);
    applyDashboard(res.dashboard);
    $('form-nueva-apuesta').reset();
    state.activePickOrigenId = 'MANUAL';
    $('bet-stake-range').value = 2;
    updateLiveEvCalculator();
    updateStakeCalculator(true);
    showToast(res.mensaje, 'ok');
    switchView('view-historial');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ============================================================================
 * VISTA 4: HISTORIAL, LIQUIDACIÓN Y AJUSTES
 * ========================================================================== */

function setHistFilter(filter, activeBtnId) {
  state.histFilter = filter;
  ['btn-hist-pendientes', 'btn-hist-cerradas', 'btn-hist-todas'].forEach((id) => {
    $(id).classList.toggle('active', id === activeBtnId);
  });
  renderApuestasList();
}

function renderApuestasList() {
  const apuestas = (state.dashboard && state.dashboard.apuestas) || [];
  const pendientesCount = apuestas.filter((a) => a.estado === 'PENDIENTE').length;

  const badge = $('badge-pendientes');
  if (pendientesCount > 0) {
    badge.textContent = pendientesCount;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }

  const filtradas = apuestas.filter((a) => {
    if (state.histFilter === 'PENDIENTE') return a.estado === 'PENDIENTE';
    if (state.histFilter === 'CERRADA') return a.estado !== 'PENDIENTE';
    return true;
  });

  const container = $('bets-list');
  if (!filtradas.length) {
    container.innerHTML = `<p class="muted center" style="padding:18px 0;">No hay tickets en esta vista.</p>`;
    return;
  }

  container.innerHTML = filtradas.map((a) => {
    const estadoTag = a.estado === 'GANADA' ? 'tag-green'
      : a.estado === 'PERDIDA' ? 'tag-red'
      : a.estado === 'VOID' ? 'tag'
      : 'tag-amber';

    const fechaCorta = a.fecha_hora_iso ? a.fecha_hora_iso.slice(5, 16).replace('T', ' ') : '';
    const evText = a.ev_estimado_pct !== null ? `EV ${fmtPct(a.ev_estimado_pct)}` : 'EV --';
    const clvText = a.clv_pct !== null ? `CLV ${fmtPct(a.clv_pct)}` : '';

    const footerRight = a.estado === 'PENDIENTE'
      ? `<button class="btn btn-primary btn-sm btn-open-liq" data-id="${escapeHtml(a.apuesta_id)}">Liquidar</button>`
      : `<span class="mono bold ${colorClass(a.pnl_bob)}">${a.pnl_bob > 0 ? '+' : ''}${fmtMoney(a.pnl_bob)} BOB</span>`;

    return `
      <div class="ticket-card">
        <div class="ticket-top">
          <span class="label-xs">${escapeHtml(a.apuesta_id)} · ${escapeHtml(a.deporte)} · ${escapeHtml(fechaCorta)}</span>
          <span class="tag ${estadoTag}">${escapeHtml(a.estado)}</span>
        </div>
        <div class="ticket-event">${escapeHtml(a.evento)} <span class="muted">(${escapeHtml(a.liga)})</span></div>
        <div class="ticket-sel">${escapeHtml(a.mercado)}: <strong>${escapeHtml(a.seleccion)}</strong></div>
        <div class="ticket-meta">
          <span>Stake ${a.stake_nivel}/10</span>
          <span>${fmtMoney(a.monto_bob)} BOB</span>
          <span>@ ${Number(a.cuota_metabet).toFixed(2)}</span>
          <span>${evText}</span>
          ${clvText ? `<span>${clvText}</span>` : ''}
        </div>
        <div class="ticket-footer">
          <span class="label-xs">${escapeHtml(a.tipo_ticket)} · ${escapeHtml(a.perfil_usado)}</span>
          ${footerRight}
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.btn-open-liq').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bet = apuestas.find((x) => x.apuesta_id === btn.dataset.id);
      if (bet) openLiquidarModal(bet);
    });
  });
}

/* ============================================================================
 * ACCIONES DE CONFIGURACIÓN Y MODALES
 * ========================================================================== */

async function handleToggleMode() {
  if (!state.dashboard || state.busy) return;
  const actual = String(state.dashboard.config.modo_operacion || 'SIMULACION').toUpperCase();
  const nuevo = actual === 'SIMULACION' ? 'REAL' : 'SIMULACION';

  if (nuevo === 'REAL') {
    const ok = window.confirm('¿Cambiar a modo REAL (dinero real en BOB)? Confirma que ya calibraste tu estrategia.');
    if (!ok) return;
  }

  try {
    const res = await apiCall('cambiarModo', { modo: nuevo });
    applyDashboard(res.dashboard);
    showToast(res.mensaje, nuevo === 'REAL' ? 'ok' : 'warn');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleChangeProfile(perfil) {
  if (!state.dashboard || state.busy) return;
  const actual = String(state.dashboard.config.perfil_riesgo_actual || 'CONSERVADOR').toUpperCase();
  if (perfil === actual) return;

  try {
    const res = await apiCall('cambiarPerfil', { perfil });
    applyDashboard(res.dashboard);
    showToast(res.mensaje, 'ok');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleChangeTurno(turno) {
  if (!state.dashboard || state.busy) return;
  try {
    const res = await apiCall('cambiarTurno', { turno });
    applyDashboard(res.dashboard);
    showToast(res.mensaje, 'ok');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openLiquidarModal(bet) {
  $('liq-apuesta-id').value = bet.apuesta_id;
  $('liq-evento-label').textContent = `${bet.evento} — ${bet.seleccion} (${fmtMoney(bet.monto_bob)} BOB @ ${Number(bet.cuota_metabet).toFixed(2)})`;
  $('liq-cuota-cierre').value = '';
  $('modal-liquidar').classList.remove('hidden');
}

function closeLiquidarModal() {
  $('modal-liquidar').classList.add('hidden');
}

async function submitLiquidacion(estado) {
  if (state.busy) return;
  const apuesta_id = $('liq-apuesta-id').value;
  const cierreRaw = $('liq-cuota-cierre').value;
  const cuota_cierre_sharp = cierreRaw ? Number(cierreRaw) : '';

  try {
    const res = await apiCall('liquidarApuesta', { apuesta_id, estado, cuota_cierre_sharp });
    closeLiquidarModal();
    applyDashboard(res.dashboard);
    if (estado === 'GANADA' && window.QuantEffects) window.QuantEffects.celebrateWin();
    showToast(res.mensaje, estado === 'PERDIDA' ? 'warn' : 'ok');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openMovModal() {
  $('mov-monto').value = '';
  $('mov-notas').value = '';
  $('modal-movimiento').classList.remove('hidden');
}

function closeMovModal() {
  $('modal-movimiento').classList.add('hidden');
}

async function handleSubmitMovimiento() {
  if (state.busy) return;
  const tipo = $('mov-tipo').value;
  const monto_bob = Number($('mov-monto').value || 0);
  const notas = $('mov-notas').value.trim();

  if (monto_bob <= 0) {
    showToast('Ingresa un monto mayor a 0 BOB.', 'error');
    return;
  }

  try {
    const res = await apiCall('registrarMovimiento', { tipo, monto_bob, notas });
    closeMovModal();
    applyDashboard(res.dashboard);
    showToast(res.mensaje, 'ok');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleSavePrompt() {
  if (state.busy) return;
  const texto = $('textarea-system-prompt').value.trim();
  try {
    const res = await apiCall('guardarPrompt', { system_prompt_gemini: texto });
    applyDashboard(res.dashboard);
    showToast(res.mensaje, 'ok');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function handleResetConnection() {
  const ok = window.confirm('¿Cerrar sesión en este dispositivo?');
  if (!ok) return;
  localStorage.removeItem(STORAGE_KEYS.API_PIN);
  state.apiPin = '';
  openAuthOverlay();
}

/* ============================================================================
 * HELPERS DE UI Y FORMATO
 * ========================================================================== */

function switchView(viewId) {
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === viewId);
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  });
  if (window.QuantMotion) window.QuantMotion.onViewSwitch(viewId);
  if (window.QuantGSAP) window.QuantGSAP.onViewSwitch(viewId);
  if (viewId === 'view-lab' && window.QuantLab) window.QuantLab.onViewActivated();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openAuthOverlay(errorMsg = '') {
  $('input-api-pin').value = '';
  const errBox = $('auth-error');
  if (errorMsg) {
    errBox.textContent = errorMsg;
    errBox.classList.remove('hidden');
  } else {
    errBox.classList.add('hidden');
  }
  $('auth-overlay').classList.remove('hidden');
  setTimeout(() => $('input-api-pin').focus(), 100);
}

function setLoading(isLoading) {
  state.busy = isLoading;
  $('global-loader').classList.toggle('hidden', !isLoading);
  $('btn-refresh').classList.toggle('spinning', isLoading);
}

function showToast(msg, type = 'ok') {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'toast-error' : type === 'warn' ? 'toast-warn' : ''}`;
  el.textContent = msg;
  container.appendChild(el);
  if (window.QuantMotion) {
    window.QuantMotion.haptic(type === 'error' ? 'error' : type === 'warn' ? 'warn' : 'success');
  }
  setTimeout(() => el.remove(), 4200);
}

function setKpiMetric(id, text, numVal, withSign = true, rawOverride = null) {
  const el = $(id);
  el.className = `kpi-val mono ${colorClass(numVal)}`;
  const target = rawOverride !== null ? Number(rawOverride || 0) : Number(numVal || 0);
  if (window.QuantEffects) {
    window.QuantEffects.animateValue(el, target, (v) => fmtPct(v, withSign));
  } else {
    el.textContent = text;
  }
}

function colorClass(val) {
  const n = Number(val || 0);
  if (n > 0) return 'green';
  if (n < 0) return 'red';
  return '';
}

function fmtMoney(n) {
  return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPct(ratio, withSign = true) {
  const pct = Number(ratio || 0) * 100;
  const sign = withSign && pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function normalizePct(val, fallback) {
  const n = Number(val);
  if (isNaN(n) || n <= 0) return fallback;
  return n > 1 ? n / 100 : n;
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}