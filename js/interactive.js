/**
 * Інтерактивна карта 2015–2025: відтворення років, гістограма-шкала часу, перемикач показника,
 * картодіаграма міст і рейтинг десяти міст року, що перебудовується разом із картою.
 * Картооснова й підписи — спільні з презентацією (presentation/js/map.js).
 */
import { fmtInt, fmtUAH, fmtMetric, plural, totalReadout, METRIC_LABELS } from './format.js';
import { showTooltip, moveTooltip, hideTooltip } from './tooltip.js';
import { YEAR_TEXTS } from './year-texts.js';
import { baseMap, cityLabels } from '../presentation/js/map.js';
import { openCity } from '../presentation/js/city.js';
import { setPlaying } from '../presentation/js/util.js';

const FIELD = { amount: 's', applications: 'a', winners: 'w' };
const RACE_TITLE = { amount: 'сума фінансування', applications: 'подані заявки', winners: 'проєкти-переможці' };
const RACE_N = 10;
const STEP_MS = 1500;

/** Значення показника міста за рік або null, якщо його не підтверджено */
const valueOf = (c, year, metric) => {
  const d = c.years[year];
  return d && d.status === 'data' ? d[FIELD[metric]] ?? null : null;
};
const canAnimate = () => !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.hidden;

export function initExplorer(data) {
  // Без відтворення блок одразу показує 2021 рік — останній повний довоєнний
  const state = { year: 2021, metric: 'amount', hover: null };
  const listeners = [];
  const onChange = (fn) => listeners.push(fn);
  const setState = (patch) => {
    Object.assign(state, patch);
    listeners.forEach((fn) => fn(state, patch));
  };
  const setHover = (name) => {
    if (state.hover === name) return;
    state.hover = name;
    document.querySelectorAll('#explorer [data-city]').forEach((n) => {
      n.classList.toggle('is-hl', n.dataset.city === name);
      n.classList.toggle('is-dim', name != null && n.dataset.city !== name);
    });
  };

  const player = initPlayer(data, state, setState);
  initTimeline(data, setState, onChange, player);
  initMetricSwitch(setState);
  initYearStory(data, onChange);
  initMap(data, onChange, setHover);
  initRace(data, onChange, setHover);

  setState({}); // первинний рендер
  return { setState, state };
}

/* ----------------------------------------------------------- відтворення */
function initPlayer(data, state, setState) {
  const btn = document.getElementById('ex-play');
  const first = data.years[0], last = data.years[data.years.length - 1];
  let timer = null;
  const stop = () => { clearInterval(timer); timer = null; setPlaying(btn, false); };
  const run = (from, to) => {
    stop();
    setState({ year: from });
    setPlaying(btn, true);
    timer = setInterval(() => {
      if (state.year >= to) { stop(); return; }
      setState({ year: state.year + 1 });
      if (state.year >= to) stop();
    }, STEP_MS);
  };
  btn.addEventListener('click', () => (timer ? stop() : run(state.year >= last ? first : state.year === 2021 ? first : state.year, last)));

  // Перший показ: історія 2015–2021 програється один раз, щойно карта потрапляє на екран
  const stage = document.getElementById('ex-map');
  if (canAnimate() && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      if (!timer) run(first, 2021);
    }, { threshold: 0.5 });
    io.observe(stage);
    document.getElementById('explorer').addEventListener('pointerdown', () => io.disconnect(), { once: true });
  }
  return { stop };
}

/* ------------------------------------------------- шкала часу-гістограма */
function initTimeline(data, setState, onChange, player) {
  const slider = document.getElementById('year-slider');
  const bars = document.getElementById('timeline-bars');
  const readoutYear = document.getElementById('readout-year');
  const readoutTotal = document.getElementById('readout-total');
  slider.min = data.years[0];
  slider.max = data.years[data.years.length - 1];

  const total = (y, metric) => data.totals[y][metric === 'amount' ? 'amount' : metric];
  const btns = data.years.map((y) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = y >= 2022 ? 'war' : '';
    b.innerHTML = '<span class="v"></span><i></i><span class="y"></span>';
    b.querySelector('.y').textContent = y;
    b.addEventListener('click', () => { player.stop(); setState({ year: y }); });
    bars.appendChild(b);
    return { y, b, v: b.querySelector('.v'), i: b.querySelector('i') };
  });
  slider.addEventListener('input', () => { player.stop(); setState({ year: +slider.value }); });

  onChange(({ year, metric }) => {
    const t = data.totals[year], max = d3.max(data.years, (y) => total(y, metric));
    slider.value = year;
    slider.setAttribute('aria-valuetext', `${year} рік, ${totalReadout(t, metric)}`);
    readoutYear.textContent = year;
    readoutTotal.textContent = totalReadout(t, metric);
    for (const { y, b, v, i } of btns) {
      const val = total(y, metric);
      i.style.setProperty('--h', (val / max).toFixed(4));
      v.textContent = metric === 'amount' ? fmtInt(val / 1e6) : fmtInt(val);
      b.setAttribute('aria-pressed', String(y === year));
      b.setAttribute('aria-label', `${y} рік: ${totalReadout(data.totals[y], metric)}`);
    }
  });
}

/* ------------------------------------------------------ перемикач показника */
function initMetricSwitch(setState) {
  document.querySelectorAll('#metric-switch input[name="metric"]').forEach((input) => {
    input.addEventListener('change', () => { if (input.checked) setState({ metric: input.value }); });
  });
}

/* ------------------------------------------------------------- опис року */
function initYearStory(data, onChange) {
  const title = document.getElementById('year-story-title');
  const facts = document.getElementById('year-facts');
  const slot = document.getElementById('year-slot');

  onChange(({ year }) => {
    const t = data.totals[year];
    const yt = YEAR_TEXTS[year] || { title: String(year), text: '' };
    title.textContent = yt.title;
    facts.replaceChildren();
    const parts = [
      [fmtInt(t.activeCities), ` ${plural(t.activeCities, 'місто', 'міста', 'міст')}${t.activeCities % 10 === 1 || (t.activeCities % 10 >= 2 && t.activeCities % 10 <= 4) ? ' з' : ' із'} переможцями`],
      [fmtInt(t.applications), ` ${plural(t.applications, 'заявка', 'заявки', 'заявок')}`],
      [fmtInt(t.winners), ` ${plural(t.winners, 'переможець', 'переможці', 'переможців')}`],
      [fmtUAH(t.amount), ' розподілено'],
    ];
    parts.forEach(([b, rest], i) => {
      if (i) facts.appendChild(document.createTextNode(' · '));
      const strong = document.createElement('b');
      strong.textContent = b;
      facts.append(strong, document.createTextNode(rest));
    });
    if (t.confirmedOnly) facts.appendChild(document.createTextNode(' · лише підтверджені цикли (документований мінімум)'));
    slot.textContent = yt.text;
  });
}

/* ------------------------------------------------------------------ карта */
function cityTooltip(event, c, { year }) {
  const d = c.years[year] || {};
  const rows = [];
  let note;
  if (d.status === 'data') {
    if (d.a != null) rows.push(['Подані заявки', fmtInt(d.a)]);
    if (d.w != null) rows.push(['Проєкти-переможці', fmtInt(d.w)]);
    if (d.s != null) rows.push(['Сума', fmtUAH(d.s)]);
    if (d.perWinner != null) rows.push(['≈ на переможця', fmtUAH(d.perWinner)]);
    if (d.share != null) rows.push(['Частка видатків міста', (100 * d.share).toLocaleString('uk-UA', { maximumFractionDigits: 2 }) + ' %']);
    note = d.basis ? `Основа суми: ${d.basis}.` : undefined;
    if (d.a == null || d.w == null || d.s == null) note = (note ? note + ' ' : '') + 'Відсутні показники не підтверджено джерелами.';
  } else if (d.status === 'pre') {
    note = c.firstYear ? `Рік передує першому циклу бюджету участі (${c.firstYear}).` : 'Рік передує першому циклу бюджету участі.';
  } else if (d.status === 'susp') {
    note = `Програму бюджету участі на ${year} рік офіційно призупинено.`;
  } else if (d.status === 'notheld') {
    note = `Конкурс у ${year} році не проводився (пряме підтвердження).`;
  } else {
    note = `Немає підтверджених даних за ${year} рік. Порожньо ≠ нуль.`;
  }
  if (c.tot2022 && year >= 2022) note = (note ? note + ' ' : '') + 'Місто на тимчасово окупованій території після 24.02.2022.';
  showTooltip(event, { title: c.name, rows: [[c.region, fmtInt(c.population) + ' осіб'], ...rows], note });
}

function initMap(data, onChange, setHover) {
  const svgEl = document.getElementById('ex-map');
  // Спільний максимум за всі роки — розміри кіл порівнянні між роками
  const metricMax = {};
  for (const metric of Object.keys(FIELD)) metricMax[metric] = d3.max(data.cities, (c) => d3.max(data.years, (y) => valueOf(c, y, metric) ?? 0)) || 1;

  let m, cityG, state = { year: 2021, metric: 'amount' };
  const rMax = () => Math.max(20, Math.min(46, m.w * 0.058));
  const rScale = (metric) => d3.scaleSqrt([0, metricMax[metric]], [0, rMax()]);
  const radius = (c) => { const v = valueOf(c, state.year, state.metric); return v ? Math.max(3.5, rScale(state.metric)(v)) : 0; };

  function build() {
    m = baseMap(svgEl, {});
    // Великі кола — знизу, щоб менші сусіди лишалися досяжними
    const order = data.cities.slice().sort((a, b) => b.population - a.population);
    cityG = m.top.append('g').selectAll('g').data(order).join('g').attr('class', 'ex-city').attr('data-city', (c) => c.name)
      .attr('transform', (c) => `translate(${m.proj([c.lon, c.lat])})`);
    cityG.append('circle').attr('class', 'bubble').attr('r', 0);
    cityG.append('circle').attr('class', 'st nodata').attr('r', 4.5);
    cityG.append('circle').attr('class', 'st pre').attr('r', 2.4);
    cityG.append('path').attr('class', 'st susp').attr('d', 'M-3,-4 L-3,4 M3,-4 L3,4');
    cityG.append('path').attr('class', 'st notheld').attr('d', 'M-4,-4 L4,4 M-4,4 L4,-4');
    cityG.append('circle').attr('class', 'hit').attr('r', 13).attr('tabindex', 0).attr('role', 'button')
      .on('pointerenter', (event, c) => { setHover(c.name); cityTooltip(event, c, state); })
      .on('pointermove', moveTooltip)
      .on('pointerleave', () => { setHover(null); hideTooltip(); })
      .on('focus', function (event, c) {
        const r = this.getBoundingClientRect();
        cityTooltip({ clientX: r.left + r.width / 2, clientY: r.top }, c, state);
      })
      .on('blur', hideTooltip)
      .on('click', (event, c) => { hideTooltip(); openCity(c.name); })
      .on('keydown', (event, c) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); hideTooltip(); openCity(c.name); } });
  }

  function paint(animate) {
    const { year, metric } = state;
    const bubbles = cityG.select('.bubble');
    (animate ? bubbles.transition().duration(700).ease(d3.easeCubicOut) : bubbles.interrupt()).attr('r', radius);
    const status = (c) => {
      const s = c.years[year]?.status;
      return s === 'data' && valueOf(c, year, metric) == null ? 'nodata' : s;
    };
    for (const k of ['nodata', 'pre', 'susp', 'notheld']) cityG.select(`.${k}`).style('display', (c) => (status(c) === k ? null : 'none'));
    cityG.select('.hit').attr('r', (c) => Math.max(13, radius(c))).attr('aria-label', (c) => {
      const v = valueOf(c, year, metric), s = c.years[year]?.status;
      if (v != null) return `${c.name}, ${year}: ${METRIC_LABELS[metric]} — ${fmtMetric(v, metric)}`;
      return `${c.name}, ${year}: ${{ pre: 'до першого циклу бюджету участі', susp: 'програму призупинено', notheld: 'конкурс не проводився' }[s] || 'немає підтверджених даних'}`;
    });
    // Підписуємо міста року з найбільшими значеннями; решта — у тултипі
    m.top.selectAll('.clbls').remove();
    const top = data.cities.filter((c) => valueOf(c, year, metric)).sort((a, b) => valueOf(b, year, metric) - valueOf(a, year, metric));
    const shown = new Set(top.slice(0, m.w > 620 ? 12 : 6).map((c) => c.name));
    const rank = new Map(top.map((c, i) => [c.name, i]));
    cityLabels(m.top, data.cities, m.proj, (c) => Math.max(radius(c), 4), { names: shown, small: (c) => rank.get(c.name) > 4, prio: (c) => rank.get(c.name), leader: false });
    buildMapLegend(metric, rScale(metric), metricMax[metric]);
  }

  let t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { build(); paint(false); }, 160); });
  document.fonts?.ready.then(() => { if (m) paint(false); });
  build();
  onChange((s) => { state = { year: s.year, metric: s.metric }; paint(canAnimate()); });
}

/* -------------------------------------------------------------- легенда */
function niceSteps(max) {
  const p = 10 ** Math.floor(Math.log10(max));
  const top = [5, 2, 1].map((k) => k * p).find((v) => v <= max);
  return [top, top / 4, top / 20].map((v) => Math.max(1, Math.round(v)));
}
function buildMapLegend(metric, r, max) {
  const el = document.getElementById('map-legend');
  if (el.dataset.metric === metric + Math.round(r(max))) return;
  el.dataset.metric = metric + Math.round(r(max));
  const steps = niceSteps(max), R = r(steps[0]), h = 2 * R + 4;
  const fmt = (v) => (metric === 'amount' ? `${fmtInt(v / 1e6)} млн` : fmtInt(v));
  const w = 2 * R + 74;
  const rings = steps.map((v) => {
    const q = r(v), y = h - 2 - 2 * q;
    return `<circle cx="${R + 2}" cy="${h - 2 - q}" r="${q}"/><line x1="${R + 2}" x2="${2 * R + 12}" y1="${y}" y2="${y}"/><text x="${2 * R + 16}" y="${y + 4}">${fmt(v)}</text>`;
  }).join('');
  el.innerHTML =
    `<span class="item ex-rings"><svg width="${w}" height="${h + 6}" viewBox="0 -6 ${w} ${h + 6}" role="img" aria-label="Розмір кола: ${METRIC_LABELS[metric]}">${rings}</svg><span>${METRIC_LABELS[metric]} за рік${metric === 'amount' ? ', грн' : ''}</span></span>` +
    '<span class="ex-states">' + [
      ['<circle r="4.5" class="nodata"/>', 'не підтверджено'],
      ['<circle r="2.4" class="pre"/>', 'до першого циклу'],
      ['<path d="M-3,-4 L-3,4 M3,-4 L3,4" class="susp"/>', 'призупинено'],
      ['<path d="M-4,-4 L4,4 M-4,4 L4,-4" class="notheld"/>', 'не проводився'],
    ].map(([g, t]) => `<span class="item"><svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">${g}</svg>${t}</span>`).join('') + '</span>';
}

/* ------------------------------------------------- рейтинг міст року */
function initRace(data, onChange, setHover) {
  const box = document.getElementById('race');
  const titleEl = document.getElementById('race-title');
  const note = document.getElementById('race-note');
  const rows = new Map(); // місто → рядок: елементи живуть між роками, тож рядки «переїжджають»

  const make = (name) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'race-row';
    el.dataset.city = name;
    el.innerHTML = '<span class="n"></span><span class="t"></span><span class="bar"><i></i></span><span class="val"></span>';
    el.querySelector('.t').textContent = name;
    el.addEventListener('pointerenter', () => setHover(name));
    el.addEventListener('pointerleave', () => setHover(null));
    el.addEventListener('click', () => openCity(name));
    el.style.setProperty('--i', RACE_N);
    el.classList.add('is-out');
    box.appendChild(el);
    const r = { el, n: el.querySelector('.n'), i: el.querySelector('i'), val: el.querySelector('.val') };
    rows.set(name, r);
    void el.offsetWidth; // зафіксувати початкове положення до переходу
    return r;
  };

  onChange(({ year, metric }) => {
    const list = data.cities.map((c) => ({ name: c.name, v: valueOf(c, year, metric) })).filter((d) => d.v)
      .sort((a, b) => b.v - a.v || a.name.localeCompare(b.name, 'uk'));
    const top = list.slice(0, RACE_N), sum = d3.sum(list, (d) => d.v), max = top[0]?.v || 1;
    titleEl.textContent = `${year} · ${RACE_TITLE[metric]}`;
    const seen = new Set();
    top.forEach((d, k) => {
      const r = rows.get(d.name) || make(d.name);
      seen.add(d.name);
      r.el.classList.remove('is-out');
      r.el.tabIndex = 0;
      r.el.style.setProperty('--i', k);
      r.i.style.setProperty('--w', (d.v / max).toFixed(4));
      r.i.classList.toggle('lead', k < 5);
      r.n.textContent = k + 1;
      r.val.textContent = metric === 'amount' ? fmtUAH(d.v, { unit: false }) : fmtInt(d.v);
      r.el.setAttribute('aria-label', `${k + 1}. ${d.name}: ${fmtMetric(d.v, metric)}. Відкрити профіль міста`);
    });
    rows.forEach((r, name) => {
      if (seen.has(name)) return;
      r.el.classList.add('is-out');
      r.el.tabIndex = -1;
      r.el.style.setProperty('--i', RACE_N);
    });
    box.style.setProperty('--n', Math.max(top.length, 3));
    const share = top.length ? Math.round((100 * d3.sum(top.slice(0, 5), (d) => d.v)) / sum) : 0;
    note.textContent = !list.length
      ? `За ${year} рік підтверджених значень цього показника немає.`
      : list.length > 5
        ? `Перші п’ять міст — ${share} % підсумку року. Значення підтверджено для ${list.length} ${plural(list.length, 'міста', 'міст', 'міст')}.`
        : `Значення підтверджено для ${list.length} ${plural(list.length, 'міста', 'міст', 'міст')}.`;
  });
}
