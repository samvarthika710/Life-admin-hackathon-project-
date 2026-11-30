/* LifePilot — tiny SVG chart kit. Everything is drawn from the records passed in. */
const Charts = (() => {
  const esc = Utils.esc;
  let seq = 0;
  const nextId = () => 'lp-chart-' + (++seq);
  const COLORS = ['#8B5CF6', '#38BDF8', '#22C55E', '#F59E0B', '#EF4444', '#A78BFA', '#64748B'];

  function points(values, w, h, padTop, padBottom) {
    const max = Math.max(1, ...values.map(v => Number(v) || 0));
    const usableW = w - 12;
    const usableH = h - padTop - padBottom;
    const step = values.length > 1 ? usableW / (values.length - 1) : 0;
    return values.map((v, i) => {
      const n = Number(v) || 0;
      return { x: 6 + i * step, y: h - padBottom - (n / max) * usableH, value: n };
    });
  }

  /* smooth-ish area chart with gridlines, dots and native tooltips */
  function area(opts) {
    const values = opts.values || [];
    const labels = opts.labels || [];
    const w = 600, h = opts.height || 150;
    const padTop = 14, padBottom = 22;
    const color = opts.color || COLORS[0];
    const id = nextId();
    const pts = points(values, w, h, padTop, padBottom);
    if (!pts.length) return '';
    const line = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath = `M ${pts[0].x.toFixed(1)} ${(h - padBottom).toFixed(1)} L ` +
      pts.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ') +
      ` L ${pts[pts.length - 1].x.toFixed(1)} ${(h - padBottom).toFixed(1)} Z`;
    const grid = [0, 0.5, 1].map(f => {
      const y = padTop + f * (h - padTop - padBottom);
      return `<line x1="6" x2="${w - 6}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#26304A" stroke-dasharray="3 4" stroke-width="1"/>`;
    }).join('');
    const dots = pts.map(p => `<g><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="${color}" stroke="#0B1020" stroke-width="1.6"><title>${esc(labels[pts.indexOf(p)] || '')}: ${p.value}${opts.suffix || ''}</title></circle></g>`).join('');
    const xLabels = labels.map((l, i) => {
      if (!pts[i]) return '';
      return `<text x="${pts[i].x.toFixed(1)}" y="${h - 5}" fill="#64748B" font-size="8.5" text-anchor="middle" font-family="Inter,sans-serif">${esc(l)}</text>`;
    }).join('');
    return `<div class="chart-svg" style="height:${h}px">
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" width="100%" height="${h}" role="img" aria-label="${esc(opts.ariaLabel || 'Trend chart')}">
        <defs>
          <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="${color}" stop-opacity="0.34"/>
            <stop offset="1" stop-color="${color}" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${grid}
        <path d="${areaPath}" fill="url(#${id})"/>
        <polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        <g>${dots}</g>
        ${xLabels}
      </svg>
    </div>`;
  }

  /* stacked donut with legend */
  function donut(opts) {
    const segments = (opts.segments || []).filter(s => s.value > 0);
    const total = segments.reduce((n, s) => n + s.value, 0);
    const size = opts.size || 132;
    const r = 52, c = 2 * Math.PI * r;
    let offset = 0;
    const arcs = segments.map(s => {
      const len = total ? (s.value / total) * c : 0;
      const el = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${s.color}" stroke-width="13"
        stroke-dasharray="${Math.max(0, len - 2).toFixed(2)} ${c.toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 60 60)" stroke-linecap="butt">
        <title>${esc(s.label)}: ${s.value}${opts.suffix || ''}</title>
      </circle>`;
      offset += len;
      return el;
    }).join('');
    return `<div class="donut-wrap" style="--d:${size}px">
      <div class="donut-fig">
        <svg viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="${esc(opts.ariaLabel || 'Breakdown')}">
          <circle cx="60" cy="60" r="${r}" fill="none" stroke="#202A43" stroke-width="13"/>
          ${arcs}
          <text x="60" y="57" text-anchor="middle" fill="#F8FAFC" font-size="17" font-weight="700" font-family="Inter,sans-serif">${esc(opts.center || '')}</text>
          <text x="60" y="71" text-anchor="middle" fill="#94A3B8" font-size="7.5" font-family="Inter,sans-serif">${esc(opts.centerSub || '')}</text>
        </svg>
      </div>
      <div class="legend">
        ${segments.length ? segments.map(s => `<div><i style="background:${s.color}"></i><span style="flex:1">${esc(s.label)}</span><b>${esc(opts.format ? opts.format(s.value) : s.value)}</b></div>`).join('') : `<div class="dim">${esc(opts.emptyText || 'No data yet')}</div>`}
      </div>
    </div>`;
  }

  /* DOM bars — crisp at every width, with value labels and tooltips */
  function bars(rows, opts) {
    opts = opts || {};
    const max = Math.max(1, ...rows.map(r => r.value));
    return `<div class="bars">${rows.map(r => `<div class="col" title="${esc(r.label)}: ${r.value}${opts.suffix || ''}">
      <div class="val">${opts.format ? opts.format(r.value) : r.value}</div>
      <div class="fill ${opts.alt ? 'alt' : ''}" style="height:${Math.max(3, Math.round((r.value / max) * 100))}%"></div>
      <div class="lbl">${esc(r.label)}</div>
    </div>`).join('')}</div>`;
  }

  function sparkline(values, opts) {
    opts = opts || {};
    const w = 84, h = 26;
    const pts = points(values, w, h, 3, 3);
    if (!pts.length) return '';
    const line = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const last = pts[pts.length - 1];
    return `<svg class="spark-line" viewBox="0 0 ${w} ${h}" width="${opts.width || w}" height="${h}" aria-hidden="true">
      <polyline points="${line}" fill="none" stroke="${opts.color || '#8B5CF6'}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>
      <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2.3" fill="${opts.color || '#8B5CF6'}"/>
    </svg>`;
  }

  function ring(value, opts) {
    opts = opts || {};
    const size = opts.size || 96;
    const r = 44, c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(100, Math.round(value)));
    return `<div class="ring-fig" style="width:${size}px;height:${size}px">
      <svg viewBox="0 0 110 110" width="${size}" height="${size}" role="img" aria-label="${pct}% ${esc(opts.label || '')}">
        <circle cx="55" cy="55" r="${r}" fill="none" stroke="#202A43" stroke-width="9"/>
        <circle cx="55" cy="55" r="${r}" fill="none" stroke="${opts.color || '#8B5CF6'}" stroke-width="9" stroke-linecap="round"
          stroke-dasharray="${(pct / 100 * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 55 55)"/>
        <text class="ring-num" x="55" y="53" text-anchor="middle" fill="#F8FAFC" font-size="19" font-weight="700" font-family="Inter,sans-serif">${pct}%</text>
        <text x="55" y="67" text-anchor="middle" fill="#94A3B8" font-size="7" font-family="Inter,sans-serif">${esc(opts.label || '')}</text>
      </svg>
    </div>`;
  }

  function heatmap(days, opts) {
    opts = opts || {};
    const max = Math.max(1, ...days.map(d => d.count));
    return `<div class="heatmap" role="img" aria-label="${esc(opts.ariaLabel || 'Activity heatmap')}">
      ${days.map(d => {
        const level = d.count === 0 ? 0 : Math.min(3, Math.ceil((d.count / max) * 3));
        return `<span class="hm hm-${level}" title="${esc(d.label)}: ${d.count} action${d.count === 1 ? '' : 's'}"></span>`;
      }).join('')}
    </div>`;
  }

  return { area, donut, bars, sparkline, ring, heatmap, COLORS };
})();
