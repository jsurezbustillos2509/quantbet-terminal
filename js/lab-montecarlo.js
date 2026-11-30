/**
 * QUANTBET TERMINAL v2.0 — LABORATORIO CUANTITATIVO (BLOQUE 6D)
 * - B1: Simulador Monte Carlo en vivo (150 escenarios a 90 días, P10 / P50 / P90 + Drawdown)
 * - B2: Duelo Animado "IA vs. Tú" (Radar de Alfa en unidades 1u equivalentes y Yield pp)
 * - Render inteligente solo cuando la pestaña Lab está visible (evita ancho 0 en ApexCharts)
 */

(function () {
  const UNIT_PCT = { CONSERVADOR: 0.005, MODERADO: 0.0075, AGRESIVO: 0.01 };
  const SIM_COUNT = 150;
  const HORIZON_DAYS = 90;
  const SAMPLE_STEP = 5; // 19 puntos (D0 .. D90) para máxima fluidez 60 FPS en móvil

  const lab = {
    dash: null,
    duelChart: null,
    mcChart: null,
    profile: 'CONSERVADOR',
    debounceTimer: null,
    initialized: false
  };

  function $(id) {
    return document.getElementById(id);
  }

  function isEco() {
    return document.body.classList.contains('eco-mode') ||
      (window.QuantMotion && window.QuantMotion.isEco());
  }

  function isLabVisible() {
    const sec = $('view-lab');
    return Boolean(sec && sec.classList.contains('active'));
  }

  function destroyChart(key) {
    if (lab[key]) {
      try { lab[key].destroy(); } catch (e) {}
      lab[key] = null;
    }
  }

  /* ==========================================================================
   * 1. B2 — DUELO ANIMADO "IA vs. TÚ" (RADAR DE ALFA)
   * ======================================================================== */
  function renderDuel() {
    const dash = lab.dash;
    if (!dash) return;

    const kpiUser = (dash.kpis && dash.kpis.activo) || {};
    const ia = dash.auditoria_ia || {};
    const apuestas = (dash.apuestas || []).slice().reverse(); // cronológico antiguo -> reciente
    const picks = (dash.picks || []).slice().reverse();

    // Curva acumulada en unidades planas 1u (misma escala para comparar 100% imparcial)
    const userSeries = [0];
    let uCum = 0;
    let uClosed = 0;
    apuestas.forEach((a) => {
      const est = String(a.estado || '').toUpperCase();
      if (est !== 'GANADA' && est !== 'PERDIDA' && est !== 'VOID') return;
      uClosed++;
      const odd = Number(a.cuota_metabet || a.cuota_sharp_ref || 1.50);
      if (est === 'GANADA') uCum += (odd - 1);
      else if (est === 'PERDIDA') uCum -= 1;
      userSeries.push(round2(uCum));
    });

    const iaSeries = [0];
    let iaCum = 0;
    let iaClosed = 0;
    picks.forEach((p) => {
      const est = String(p.estado_pick || 'ABIERTO').toUpperCase();
      if (est !== 'GANADA' && est !== 'PERDIDA' && est !== 'VOID') return;
      iaClosed++;
      const odd = Number(p.cuota_sharp_ref || 1.50);
      const p1 = (p.pnl_ia_1u !== null && p.pnl_ia_1u !== '' && !isNaN(Number(p.pnl_ia_1u)))
        ? Number(p.pnl_ia_1u)
        : (est === 'GANADA' ? (odd - 1) : (est === 'PERDIDA' ? -1 : 0));
      iaCum += p1;
      iaSeries.push(round2(iaCum));
    });

    // Actualizar marcador Tú vs. IA
    const uWr = Number(kpiUser.win_rate_pct || 0) * 100;
    const uYield = Number(kpiUser.yield_pct || 0) * 100;
    const iaWr = Number(ia.win_rate_pct || 0) * 100;
    const iaYield = Number(ia.yield_1u_pct || 0) * 100;
    const alfaPp = uYield - iaYield;

    setText('lab-duel-user-wr', `${uWr.toFixed(1)}%`);
    setText('lab-duel-user-yield', `${uYield >= 0 ? '+' : ''}${uYield.toFixed(1)}%`, colorCls(uYield));
    setText('lab-duel-user-u', `${uCum >= 0 ? '+' : ''}${uCum.toFixed(2)}u`, colorCls(uCum));

    setText('lab-duel-ia-wr', `${iaWr.toFixed(1)}%`);
    setText('lab-duel-ia-yield', `${iaYield >= 0 ? '+' : ''}${iaYield.toFixed(1)}%`, colorCls(iaYield));
    setText('lab-duel-ia-u', `${iaCum >= 0 ? '+' : ''}${iaCum.toFixed(2)}u`, colorCls(iaCum));

    const alfaBadge = $('lab-duel-alfa-badge');
    if (alfaBadge) {
      if (uClosed === 0 && iaClosed === 0) {
        alfaBadge.textContent = 'ALFA: EN CALIBRACIÓN';
        alfaBadge.className = 'tag mono';
      } else {
        alfaBadge.textContent = `TU ALFA: ${alfaPp >= 0 ? '+' : ''}${alfaPp.toFixed(1)} pp`;
        alfaBadge.className = `tag mono ${alfaPp > 0.5 ? 'tag-green' : alfaPp < -0.5 ? 'tag-red' : 'tag-amber'}`;
      }
    }

    const verdictEl = $('lab-duel-verdict');
    if (verdictEl) {
      if (uClosed < 3 || iaClosed < 3) {
        verdictEl.innerHTML =
          `<strong>Fase de muestra inicial</strong> (${uClosed} ticket(s) tuyos vs. ${iaClosed} pick(s) IA liquidados). ` +
          `Completa al menos 20 operaciones para medir con precisión estadística si tu filtro en Metabet genera Alfa positivo frente al modelo.`;
      } else if (alfaPp > 1.0) {
        verdictEl.innerHTML =
          `<strong class="green">Alfa Humano Positivo (+${alfaPp.toFixed(1)} pp):</strong> Tu selección manual y filtro de cuota Metabet superan a seguir ciegamente todos los picks de la IA.`;
      } else if (alfaPp < -1.0) {
        verdictEl.innerHTML =
          `<strong class="amber">Ventaja del Modelo IA (${alfaPp.toFixed(1)} pp):</strong> La IA rinde mejor en bruto; revisa si el margen de Metabet está castigando tus cuotas o si estás filtrando picks ganadores.`;
      } else {
        verdictEl.innerHTML =
          `<strong>Empate Técnico (${alfaPp >= 0 ? '+' : ''}${alfaPp.toFixed(1)} pp):</strong> Tu ejecución está alineada con el modelo cuantitativo. Mantén la disciplina de +EV.`;
      }
    }

    // Gráfico de carrera ApexCharts (solo si el tab Lab está visible)
    if (!isLabVisible() || typeof window.ApexCharts === 'undefined') return;
    const host = $('apex-duel-chart');
    if (!host) return;

    destroyChart('duelChart');

    const maxLen = Math.max(userSeries.length, iaSeries.length, 2);
    const categories = [];
    for (let i = 0; i < maxLen; i++) categories.push(i === 0 ? 'Inicio' : `#${i}`);

    // Rellenar con null el tramo no alcanzado para que cada curva llegue hasta su conteo real
    const padTo = (arr) => {
      const out = arr.slice();
      while (out.length < maxLen) out.push(null);
      return out;
    };

    const options = {
      series: [
        { name: 'Tu Ejecución (1u)', data: padTo(userSeries) },
        { name: 'Modelo IA 100% (1u)', data: padTo(iaSeries) }
      ],
      chart: {
        type: 'line',
        height: 220,
        background: 'transparent',
        toolbar: { show: false },
        zoom: { enabled: false },
        animations: { enabled: !isEco(), easing: 'easeinout', speed: 700 },
        fontFamily: "'JetBrains Mono', monospace"
      },
      theme: { mode: 'dark' },
      colors: ['#00E676', '#DFC066'],
      stroke: { width: [2.8, 2.4], curve: 'smooth', dashArray: [0, 4] },
      markers: { size: maxLen <= 14 ? 4 : 0, hover: { size: 6 } },
      grid: {
        borderColor: 'rgba(255, 255, 255, 0.06)',
        strokeDashArray: 3
      },
      annotations: {
        yaxis: [{
          y: 0,
          borderColor: 'rgba(255, 255, 255, 0.22)',
          strokeDashArray: 4
        }]
      },
      xaxis: {
        categories: categories,
        labels: { style: { colors: '#848E9C', fontSize: '10px' } },
        axisBorder: { show: false },
        axisTicks: { show: false }
      },
      yaxis: {
        labels: {
          style: { colors: '#848E9C', fontSize: '10px' },
          formatter: (v) => (v === null || v === undefined) ? '' : `${v > 0 ? '+' : ''}${Number(v).toFixed(1)}u`
        }
      },
      legend: {
        position: 'top',
        horizontalAlign: 'left',
        fontSize: '11px',
        labels: { colors: '#D5DCE4' }
      },
      tooltip: {
        theme: 'dark',
        y: {
          formatter: (v) => (v === null || v === undefined) ? '--' : `${v > 0 ? '+' : ''}${Number(v).toFixed(2)}u`
        }
      }
    };

    lab.duelChart = new ApexCharts(host, options);
    lab.duelChart.render();
  }

  /* ==========================================================================
   * 2. B1 — SIMULADOR MONTE CARLO EN VIVO (150 ESCENARIOS A 90 DÍAS)
   * ======================================================================== */
  function getInitialBankroll() {
    const activeBank = Number((lab.dash && lab.dash.kpis && lab.dash.kpis.activo && lab.dash.kpis.activo.bankroll_actual_bob) || 0);
    return activeBank >= 50 ? activeBank : 1000;
  }

  function runMonteCarlo(withPulse) {
    const odds = Number(($('lab-mc-odds') && $('lab-mc-odds').value) || 1.65);
    const wrPct = Number(($('lab-mc-wr') && $('lab-mc-wr').value) || 62);
    const picksDay = Number(($('lab-mc-picks') && $('lab-mc-picks').value) || 2);
    const stakeLvl = Number(($('lab-mc-stake') && $('lab-mc-stake').value) || 3);

    const bank0 = getInitialBankroll();
    const wr = wrPct / 100;
    const unitPct = UNIT_PCT[lab.profile] || 0.005;
    const stakePct = unitPct * stakeLvl;

    // Etiquetas en vivo de los sliders
    setText('lab-mc-odds-val', odds.toFixed(2));
    setText('lab-mc-wr-val', `${wrPct}%`);
    setText('lab-mc-picks-val', `${picksDay}/día`);
    setText('lab-mc-stake-val', `${stakeLvl}/10 (${(stakePct * 100).toFixed(2)}%)`);
    setText('lab-mc-bank-label', `Base: ${bank0.toFixed(0)} BOB · ${picksDay * HORIZON_DAYS} apuestas`);

    // Valor Esperado teórico (+EV) y Win Rate de equilibrio
    const evPct = ((wr * odds) - 1) * 100;
    const breakevenPct = (1 / odds) * 100;

    const evBadge = $('lab-mc-ev-badge');
    if (evBadge) {
      evBadge.textContent = `${evPct >= 0 ? '+' : ''}${evPct.toFixed(2)}% EV`;
      evBadge.className = `tag mono ${evPct > 0.2 ? 'tag-green' : evPct < -0.2 ? 'tag-red' : 'tag-amber'}`;
    }
    setText('lab-mc-breakeven', `Equilibrio: ${breakevenPct.toFixed(1)}% WR`);

    // Ejecutar 150 trayectorias aleatorias día a día (compounding sobre bankroll)
    const sampleCount = Math.floor(HORIZON_DAYS / SAMPLE_STEP) + 1; // 19 puntos
    const matrixByStep = Array.from({ length: sampleCount }, () => []);
    const finalBanks = [];
    const maxDrawdowns = [];
    let positiveCount = 0;

    for (let s = 0; s < SIM_COUNT; s++) {
      let b = bank0;
      let peak = bank0;
      let maxDd = 0;
      matrixByStep[0].push(b);

      for (let d = 1; d <= HORIZON_DAYS; d++) {
        for (let k = 0; k < picksDay; k++) {
          if (b <= 1) break;
          const wager = b * stakePct;
          if (Math.random() < wr) {
            b += wager * (odds - 1);
          } else {
            b -= wager;
          }
          if (b > peak) peak = b;
          const dd = peak > 0 ? ((peak - b) / peak) * 100 : 0;
          if (dd > maxDd) maxDd = dd;
        }
        if (d % SAMPLE_STEP === 0) {
          matrixByStep[d / SAMPLE_STEP].push(b);
        }
      }

      finalBanks.push(b);
      maxDrawdowns.push(maxDd);
      if (b > bank0) positiveCount++;
    }

    const categories = [];
    const p90Series = [];
    const p50Series = [];
    const p10Series = [];

    for (let i = 0; i < sampleCount; i++) {
      categories.push(`D${i * SAMPLE_STEP}`);
      const sorted = matrixByStep[i].slice().sort((a, b) => a - b);
      p10Series.push(round2(percentile(sorted, 0.10)));
      p50Series.push(round2(percentile(sorted, 0.50)));
      p90Series.push(round2(percentile(sorted, 0.90)));
    }

    const p90End = p90Series[p90Series.length - 1];
    const p50End = p50Series[p50Series.length - 1];
    const p10End = p10Series[p10Series.length - 1];
    const probPos = (positiveCount / SIM_COUNT) * 100;
    const sortedDd = maxDrawdowns.slice().sort((a, b) => a - b);
    const medianDd = percentile(sortedDd, 0.50);

    setText('lab-mc-p90', `${p90End.toFixed(0)} BOB`, p90End >= bank0 ? 'green' : 'red');
    setText('lab-mc-p50', `${p50End.toFixed(0)} BOB`, p50End >= bank0 ? 'green' : 'red');
    setText('lab-mc-p10', `${p10End.toFixed(0)} BOB`, p10End >= bank0 ? 'green' : 'red');
    setText('lab-mc-prob-pos', `${probPos.toFixed(0)}%`, probPos >= 60 ? 'green' : probPos >= 45 ? 'amber' : 'red');
    setText('lab-mc-mdd', `-${medianDd.toFixed(1)}%`, medianDd <= 15 ? 'green' : medianDd <= 25 ? 'amber' : 'red');

    const verdictEl = $('lab-mc-verdict');
    if (verdictEl) {
      if (evPct < 0) {
        verdictEl.innerHTML =
          `<strong class="red">Estrategia con Esperanza Negativa (${evPct.toFixed(2)}% EV):</strong> ` +
          `A cuota ${odds.toFixed(2)} necesitas superar el <strong>${breakevenPct.toFixed(1)}%</strong> de acierto para no erosionar tu capital a 90 días.`;
      } else if (medianDd > 25) {
        verdictEl.innerHTML =
          `<strong class="amber">Alta Exposición a Drawdown (-${medianDd.toFixed(1)}% mediano):</strong> ` +
          `Aunque tienes +EV, este Stake/Perfil genera caídas fuertes. Prueba bajar a <strong>CONSERVADOR</strong> o Stake 2–3.`;
      } else {
        verdictEl.innerHTML =
          `<strong class="green">Zona Cuantitativa Saludable (+${evPct.toFixed(2)}% EV):</strong> ` +
          `En <strong>${probPos.toFixed(0)}%</strong> de los 150 futuros terminas ganando, con un retroceso típico manejable (-${medianDd.toFixed(1)}%).`;
      }
    }

    if (withPulse) {
      if (window.QuantMotion) window.QuantMotion.haptic('tap');
      if (window.QuantWebGL) window.QuantWebGL.pulse(evPct >= 0 ? 0x00E676 : 0xFF3B30);
    }

    if (!isLabVisible() || typeof window.ApexCharts === 'undefined') return;
    const host = $('apex-mc-chart');
    if (!host) return;

    destroyChart('mcChart');

    const options = {
      series: [
        { name: 'P90 Optimista', data: p90Series },
        { name: 'P50 Mediana', data: p50Series },
        { name: 'P10 Estrés', data: p10Series }
      ],
      chart: {
        type: 'area',
        height: 230,
        background: 'transparent',
        toolbar: { show: false },
        zoom: { enabled: false },
        animations: { enabled: !isEco(), easing: 'easeout', speed: 420 },
        fontFamily: "'JetBrains Mono', monospace"
      },
      theme: { mode: 'dark' },
      colors: ['#00E676', '#DFC066', '#FF3B30'],
      stroke: { width: [2.2, 3, 2], curve: 'smooth', dashArray: [0, 0, 4] },
      fill: {
        type: 'gradient',
        gradient: { opacityFrom: 0.22, opacityTo: 0.01, stops: [0, 95, 100] }
      },
      dataLabels: { enabled: false },
      grid: {
        borderColor: 'rgba(255, 255, 255, 0.06)',
        strokeDashArray: 3
      },
      annotations: {
        yaxis: [{
          y: bank0,
          borderColor: 'rgba(255, 255, 255, 0.35)',
          strokeDashArray: 3,
          label: {
            text: `Base ${bank0.toFixed(0)}`,
            style: { color: '#EAECEF', background: '#171D28', fontSize: '9px' }
          }
        }]
      },
      xaxis: {
        categories: categories,
        tickAmount: 6,
        labels: { style: { colors: '#848E9C', fontSize: '10px' } },
        axisBorder: { show: false },
        axisTicks: { show: false }
      },
      yaxis: {
        labels: {
          style: { colors: '#848E9C', fontSize: '10px' },
          formatter: (v) => `${Number(v).toFixed(0)}`
        }
      },
      legend: {
        position: 'top',
        horizontalAlign: 'left',
        fontSize: '10px',
        labels: { colors: '#D5DCE4' }
      },
      tooltip: {
        theme: 'dark',
        y: { formatter: (v) => `${Number(v).toFixed(2)} BOB` }
      }
    };

    lab.mcChart = new ApexCharts(host, options);
    lab.mcChart.render();
  }

  function syncSlidersWithRealData() {
    const dash = lab.dash;
    if (!dash) return;

    const perfil = String((dash.config && dash.config.perfil_riesgo_actual) || 'CONSERVADOR').toUpperCase();
    setProfile(perfil, false);

    // Usar estadísticas reales si existen cerradas, si no usar promedio de picks IA
    const cerradas = (dash.apuestas || []).filter((a) => a.estado === 'GANADA' || a.estado === 'PERDIDA');
    const ia = dash.auditoria_ia || {};
    let avgOdd = 1.65;
    let wrEst = 62;

    if (cerradas.length >= 3) {
      avgOdd = cerradas.reduce((acc, a) => acc + Number(a.cuota_metabet || a.cuota_sharp_ref || 1.6), 0) / cerradas.length;
      wrEst = Math.round(Number((dash.kpis && dash.kpis.activo && dash.kpis.activo.win_rate_pct) || 0.58) * 100);
    } else if (ia.cerrados >= 3) {
      const iaCerrados = (dash.picks || []).filter((p) => p.estado_pick === 'GANADA' || p.estado_pick === 'PERDIDA');
      if (iaCerrados.length) {
        avgOdd = iaCerrados.reduce((acc, p) => acc + Number(p.cuota_sharp_ref || 1.6), 0) / iaCerrados.length;
      }
      wrEst = Math.round(Number(ia.win_rate_pct || 0.62) * 100);
    }

    const oddsEl = $('lab-mc-odds');
    const wrEl = $('lab-mc-wr');
    if (oddsEl) oddsEl.value = Math.min(2.20, Math.max(1.35, avgOdd)).toFixed(2);
    if (wrEl) wrEl.value = String(Math.min(78, Math.max(40, wrEst)));

    runMonteCarlo(true);
    if (typeof window.showToast === 'function') {
      window.showToast('Sliders calibrados con tu perfil e historial activo.', 'ok');
    }
  }

  function setProfile(prof, triggerSim) {
    lab.profile = UNIT_PCT[prof] ? prof : 'CONSERVADOR';
    document.querySelectorAll('.lab-prof-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.profile === lab.profile);
    });
    if (triggerSim) runMonteCarlo(true);
  }

  /* ==========================================================================
   * 3. EVENTOS Y CICLO DE VIDA
   * ======================================================================== */
  function bindEvents() {
    if (lab.initialized) return;
    lab.initialized = true;

    const scheduleSim = () => {
      clearTimeout(lab.debounceTimer);
      lab.debounceTimer = setTimeout(() => runMonteCarlo(false), 65);
    };

    ['lab-mc-odds', 'lab-mc-wr', 'lab-mc-picks', 'lab-mc-stake'].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener('input', () => {
          if (window.QuantMotion) window.QuantMotion.haptic('tick');
          scheduleSim();
        });
      }
    });

    document.querySelectorAll('.lab-prof-btn').forEach((btn) => {
      btn.addEventListener('click', () => setProfile(btn.dataset.profile, true));
    });

    const btnResim = $('btn-lab-resim');
    if (btnResim) btnResim.addEventListener('click', () => runMonteCarlo(true));

    const btnSync = $('btn-lab-sync-real');
    if (btnSync) btnSync.addEventListener('click', syncSlidersWithRealData);
  }

  function onDashboardUpdate(dash) {
    lab.dash = dash;
    if (dash && dash.config && dash.config.perfil_riesgo_actual) {
      setProfile(String(dash.config.perfil_riesgo_actual).toUpperCase(), false);
    }
    if (isLabVisible()) {
      renderDuel();
      runMonteCarlo(false);
    }
  }

  function onViewActivated() {
    bindEvents();
    requestAnimationFrame(() => {
      renderDuel();
      runMonteCarlo(false);
    });
  }

  function percentile(sortedArr, p) {
    if (!sortedArr.length) return 0;
    const idx = Math.max(0, Math.min(sortedArr.length - 1, Math.floor((sortedArr.length - 1) * p)));
    return sortedArr[idx];
  }

  function round2(n) {
    return Math.round(Number(n || 0) * 100) / 100;
  }

  function colorCls(val) {
    return val > 0 ? 'green' : val < 0 ? 'red' : '';
  }

  function setText(id, txt, extraCls) {
    const el = $(id);
    if (!el) return;
    el.textContent = txt;
    if (extraCls !== undefined) {
      el.classList.remove('green', 'red', 'amber');
      if (extraCls) el.classList.add(extraCls);
    }
  }

  document.addEventListener('DOMContentLoaded', bindEvents);

  window.QuantLab = {
    onDashboardUpdate,
    onViewActivated
  };
})();