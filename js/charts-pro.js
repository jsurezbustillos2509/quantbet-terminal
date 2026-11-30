/**
 * QUANTBET TERMINAL v2.0 — GRÁFICOS TRADING APEXCHARTS & TERMÓMETRO +EV (BLOQUE 6B)
 * - Curva interactiva con Crosshair táctil (Bankroll BOB / Drawdown %)
 * - 3 Anillos Radiales animados (Win Rate Real, Win Rate IA, Escudo Stop-Loss)
 * - Mapa de Calor (Heatmap) de los últimos 28 días de P&L diario
 * - Termómetro Deslizante Metabet con cambio de aura +EV en tiempo real
 */

(function () {
  const instances = {
    main: null,
    radials: {},
    heatmap: null
  };

  function isEco() {
    return document.body.classList.contains('eco-mode') ||
      (window.QuantMotion && window.QuantMotion.isEco());
  }

  function destroyInstance(key) {
    if (instances[key]) {
      try { instances[key].destroy(); } catch (e) {}
      instances[key] = null;
    }
  }

  function destroyRadial(id) {
    if (instances.radials[id]) {
      try { instances.radials[id].destroy(); } catch (e) {}
      instances.radials[id] = null;
    }
  }

  /* ==========================================================================
   * 1. CURVA PRINCIPAL CON MIRA TÁCTIL (CROSSHAIR) — BANKROLL / DRAWDOWN
   * ======================================================================== */
  function renderMainChart(curva, chartMode) {
    if (typeof window.ApexCharts === 'undefined') return false;
    const host = document.getElementById('apex-main-chart');
    if (!host) return false;

    const legacyCanvas = document.getElementById('main-chart');
    if (legacyCanvas) legacyCanvas.classList.add('hidden');

    destroyInstance('main');

    const isBank = chartMode !== 'drawdown';
    const pts = Array.isArray(curva) && curva.length
      ? curva
      : [{ fecha_iso: '', mov_id: 'Inicio', saldo_bob: 0, drawdown_pct: 0 }];

    const categories = pts.map((p) =>
      p.fecha_iso ? p.fecha_iso.slice(5, 16).replace('T', ' ') : (p.mov_id || 'Inicio')
    );
    const dataVals = pts.map((p) => Number((isBank ? p.saldo_bob : p.drawdown_pct) || 0));
    const strokeColor = isBank ? '#00E676' : '#FF3B30';

    const options = {
      series: [{ name: isBank ? 'Bankroll' : 'Drawdown', data: dataVals }],
      chart: {
        type: 'area',
        height: 215,
        background: 'transparent',
        toolbar: { show: false },
        zoom: { enabled: false },
        animations: { enabled: !isEco(), easing: 'easeinout', speed: 650 },
        fontFamily: "'JetBrains Mono', monospace"
      },
      theme: { mode: 'dark' },
      colors: [strokeColor],
      stroke: { curve: 'smooth', width: 2.6 },
      fill: {
        type: 'gradient',
        gradient: {
          shadeIntensity: 1,
          opacityFrom: 0.42,
          opacityTo: 0.02,
          stops: [0, 88, 100]
        }
      },
      markers: {
        size: pts.length <= 14 ? 4 : 0,
        colors: [isBank ? '#DFC066' : '#FF3B30'],
        strokeColors: strokeColor,
        strokeWidth: 2,
        hover: { size: 6 }
      },
      dataLabels: { enabled: false },
      grid: {
        borderColor: 'rgba(255, 255, 255, 0.06)',
        strokeDashArray: 3,
        padding: { left: 4, right: 8, top: 4, bottom: 0 }
      },
      xaxis: {
        categories: categories,
        tickAmount: 4,
        axisBorder: { show: false },
        axisTicks: { show: false },
        labels: {
          style: { colors: '#848E9C', fontSize: '10px' },
          rotate: 0
        },
        crosshairs: {
          show: true,
          stroke: { color: '#DFC066', width: 1, dashArray: 3 }
        }
      },
      yaxis: {
        labels: {
          style: { colors: '#848E9C', fontSize: '10px' },
          formatter: (v) => isBank ? Number(v).toFixed(0) : `${Number(v).toFixed(1)}%`
        }
      },
      tooltip: {
        theme: 'dark',
        x: { show: true },
        y: {
          formatter: (v) => isBank
            ? `${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BOB`
            : `${Number(v).toFixed(2)}%`
        }
      }
    };

    instances.main = new ApexCharts(host, options);
    instances.main.render();
    return true;
  }

  /* ==========================================================================
   * 2. ANILLOS RADIALES (WIN RATE REAL | WIN RATE IA | ESCUDO STOP-LOSS)
   * ======================================================================== */
  function renderRadialGauge(elementId, pctValue, colorHex, subLabel) {
    if (typeof window.ApexCharts === 'undefined') return;
    const host = document.getElementById(elementId);
    if (!host) return;

    destroyRadial(elementId);

    const val = Math.max(0, Math.min(100, Math.round(Number(pctValue || 0) * 10) / 10));
    const options = {
      series: [val],
      chart: {
        type: 'radialBar',
        height: 118,
        sparkline: { enabled: true },
        animations: { enabled: !isEco(), speed: 700 },
        fontFamily: "'JetBrains Mono', monospace"
      },
      colors: [colorHex],
      plotOptions: {
        radialBar: {
          startAngle: -135,
          endAngle: 135,
          hollow: { size: '62%', background: 'transparent' },
          track: {
            background: 'rgba(255, 255, 255, 0.07)',
            strokeWidth: '100%'
          },
          dataLabels: {
            name: { show: false },
            value: {
              offsetY: 5,
              fontSize: '14px',
              fontWeight: 700,
              color: '#EAECEF',
              formatter: (v) => `${Number(v).toFixed(0)}%`
            }
          }
        }
      },
      stroke: { lineCap: 'round' }
    };

    instances.radials[elementId] = new ApexCharts(host, options);
    instances.radials[elementId].render();

    const lbl = document.getElementById(`${elementId}-sub`);
    if (lbl && subLabel) lbl.textContent = subLabel;
  }

  function renderDashboardRadials(dash) {
    const activo = (dash.kpis && dash.kpis.activo) || {};
    const ia = dash.auditoria_ia || {};
    const cfg = dash.config || {};

    const wrReal = Number(activo.win_rate_pct || 0) * 100;
    const wrIa = Number(ia.win_rate_pct || 0) * 100;

    // Calcular cuánto Escudo Stop-Loss diario queda intacto (100% = sin pérdidas hoy, 0% = Stop-Loss alcanzado)
    const perfil = String(cfg.perfil_riesgo_actual || 'CONSERVADOR').toUpperCase();
    const slDefaults = { CONSERVADOR: 0.08, MODERADO: 0.12, AGRESIVO: 0.15 };
    const slRaw = Number(cfg[`stop_loss_${perfil.toLowerCase()}_pct`]);
    const slPct = (!isNaN(slRaw) && slRaw > 0) ? (slRaw > 1 ? slRaw / 100 : slRaw) : (slDefaults[perfil] || 0.08);

    const bank = Number(activo.bankroll_actual_bob || 0);
    const pnlHoy = Number(activo.pnl_hoy_bob || 0);
    const slLimitBob = bank * slPct;

    let escudoPct = 100;
    if (activo.stop_loss_alcanzado) {
      escudoPct = 0;
    } else if (pnlHoy < 0 && slLimitBob > 0) {
      escudoPct = Math.max(0, (1 - Math.abs(pnlHoy) / slLimitBob) * 100);
    }

    const escudoColor = escudoPct <= 25 ? '#FF3B30' : (escudoPct <= 60 ? '#FFB300' : '#00E676');
    const wrRealColor = wrReal >= 55 ? '#00E676' : (wrReal > 0 ? '#DFC066' : '#526580');
    const wrIaColor = wrIa >= 55 ? '#DFC066' : (wrIa > 0 ? '#2979FF' : '#526580');

    renderRadialGauge('radial-wr-real', wrReal, wrRealColor, 'WIN RATE TÚ');
    renderRadialGauge('radial-wr-ia', wrIa, wrIaColor, 'WIN RATE IA');
    renderRadialGauge('radial-escudo-sl', escudoPct, escudoColor, 'ESCUDO SL HOY');
  }

  /* ==========================================================================
   * 3. MAPA DE CALOR (HEATMAP 28 DÍAS DE P&L DIARIO EN BOB)
   * ======================================================================== */
  function renderHeatmap(dash) {
    if (typeof window.ApexCharts === 'undefined') return;
    const host = document.getElementById('apex-heatmap-chart');
    if (!host) return;

    destroyInstance('heatmap');

    const apuestas = dash.apuestas || [];
    const pnlByDate = {};
    const countByDate = {};

    apuestas.forEach((a) => {
      if (a.estado !== 'GANADA' && a.estado !== 'PERDIDA') return;
      const dayKey = String(a.fecha_hora_iso || '').slice(0, 10);
      if (!dayKey) return;
      pnlByDate[dayKey] = (pnlByDate[dayKey] || 0) + Number(a.pnl_bob || 0);
      countByDate[dayKey] = (countByDate[dayKey] || 0) + 1;
    });

    // Construir 4 semanas (28 días hasta hoy) agrupadas en filas Sem 1 .. Sem 4
    const today = new Date();
    const days = [];
    for (let i = 27; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd}`;
      days.push({
        key,
        label: `${dd}/${mm}`,
        pnl: Math.round((pnlByDate[key] || 0) * 100) / 100,
        count: countByDate[key] || 0
      });
    }

    const series = [];
    for (let w = 0; w < 4; w++) {
      const slice = days.slice(w * 7, w * 7 + 7);
      series.push({
        name: w === 3 ? 'Esta sem' : `Sem -${3 - w}`,
        data: slice.map((d, idx) => ({
          x: `D${idx + 1}`,
          y: d.pnl,
          metaDate: d.label,
          metaCount: d.count
        }))
      });
    }

    const options = {
      series: series.reverse(),
      chart: {
        type: 'heatmap',
        height: 155,
        background: 'transparent',
        toolbar: { show: false },
        animations: { enabled: !isEco(), speed: 550 },
        fontFamily: "'JetBrains Mono', monospace"
      },
      theme: { mode: 'dark' },
      dataLabels: { enabled: false },
      stroke: { width: 3, colors: ['#0D1118'] },
      plotOptions: {
        heatmap: {
          radius: 5,
          enableShades: false,
          colorScale: {
            ranges: [
              { from: -999999, to: -25.01, color: '#B71C1C', name: 'Pérdida fuerte' },
              { from: -25, to: -0.01, color: '#FF3B30', name: 'Día negativo' },
              { from: 0, to: 0, color: '#171D28', name: 'Sin actividad' },
              { from: 0.01, to: 30, color: '#00B85C', name: 'Día positivo' },
              { from: 30.01, to: 999999, color: '#00E676', name: 'Gran jornada' }
            ]
          }
        }
      },
      legend: { show: false },
      xaxis: {
        labels: { show: false },
        axisBorder: { show: false },
        axisTicks: { show: false }
      },
      yaxis: {
        labels: { style: { colors: '#848E9C', fontSize: '10px' } }
      },
      tooltip: {
        theme: 'dark',
        custom: ({ seriesIndex, dataPointIndex, w }) => {
          const point = w.config.series[seriesIndex].data[dataPointIndex];
          const sign = point.y > 0 ? '+' : '';
          const color = point.y > 0 ? '#00E676' : (point.y < 0 ? '#FF3B30' : '#848E9C');
          return `
            <div style="padding:8px 10px; font-size:11px;">
              <div style="color:#DFC066; margin-bottom:3px;">Fecha ${point.metaDate}</div>
              <div style="color:${color}; font-weight:700;">${sign}${Number(point.y).toFixed(2)} BOB</div>
              <div style="color:#848E9C; font-size:10px; margin-top:2px;">${point.metaCount} ticket(s) cerrado(s)</div>
            </div>
          `;
        }
      }
    };

    instances.heatmap = new ApexCharts(host, options);
    instances.heatmap.render();
  }

  /* ==========================================================================
   * 4. TERMÓMETRO DESLIZANTE DE CUOTA METABET (+EV SLIDER CON AURA DINÁMICA)
   * ======================================================================== */
  function bindThermoSliders(container) {
    if (!container) return;

    container.querySelectorAll('.ev-thermo-box').forEach((box) => {
      const range = box.querySelector('.ev-thermo-range');
      const input = box.querySelector('.pick-metabet-input');
      const evOut = box.querySelector('.pick-ev-out');
      const netOut = box.querySelector('.pick-net-out');
      const card = box.closest('.ticket-card');

      if (!range || !input || !evOut) return;

      const sharp = Number(box.dataset.sharp || 0);
      const montoSug = Number(box.dataset.monto || 0);
      let lastZone = '';

      const evaluate = (valRaw, fromSlider) => {
        const metabet = Number(valRaw || 0);
        if (sharp <= 1 || metabet <= 1) {
          evOut.textContent = '--';
          evOut.className = 'mono bold pick-ev-out';
          if (netOut) netOut.textContent = '-- BOB';
          clearAuras(card, box);
          return;
        }

        const ev = ((metabet / sharp) - 1) * 100;
        const netBob = montoSug * (metabet - 1);

        let zone = 'neutral';
        let label = 'NEUTRO';
        let cls = 'amber';
        if (ev > 0.05) {
          zone = 'pos';
          label = '+EV';
          cls = 'green';
        } else if (ev < -2.5) {
          zone = 'neg';
          label = '-EV';
          cls = 'red';
        }

        evOut.textContent = `${ev >= 0 ? '+' : ''}${ev.toFixed(2)}% ${label}`;
        evOut.className = `mono bold pick-ev-out ${cls}`;

        if (netOut) {
          netOut.textContent = `+${netBob.toFixed(2)} BOB netos`;
          netOut.className = `mono pick-net-out ${cls}`;
        }

        clearAuras(card, box);
        if (card) card.classList.add(`ev-aura-${zone}`);
        box.classList.add(`thermo-${zone}`);

        // Pulso háptico sutil al cruzar de zona (-EV <-> Neutro <-> +EV)
        if (fromSlider && lastZone && lastZone !== zone && window.QuantMotion) {
          window.QuantMotion.haptic(zone === 'pos' ? 'success' : 'tick');
        }
        lastZone = zone;
      };

      range.addEventListener('input', () => {
        input.value = Number(range.value).toFixed(2);
        evaluate(range.value, true);
      });

      input.addEventListener('input', () => {
        const v = Number(input.value);
        if (!isNaN(v) && v >= Number(range.min) && v <= Number(range.max)) {
          range.value = v.toFixed(2);
        }
        evaluate(input.value, false);
      });

      // Evaluación inicial en el punto de referencia
      evaluate(input.value || sharp, false);
    });
  }

  function clearAuras(card, box) {
    if (card) card.classList.remove('ev-aura-pos', 'ev-aura-neutral', 'ev-aura-neg');
    if (box) box.classList.remove('thermo-pos', 'thermo-neutral', 'thermo-neg');
  }

  function onDashboardUpdate(dash) {
    if (!dash) return;
    renderDashboardRadials(dash);
    renderHeatmap(dash);
  }

  window.QuantCharts = {
    renderMainChart,
    onDashboardUpdate,
    bindThermoSliders
  };
})();