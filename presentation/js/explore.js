// Дослідницькі блоки, спільні для презентації й статті: «Зв'язки» (розсіювання) і «Порівняння міст».
// Усі числа рахуються з тієї самої бази (data/deck.json); стилі — css/explore.css.
/* global d3 */
import { box, cities as citiesN, esc, fmt1, fmt2, fmtInt, fmtPct, row, tipOn, reduceMotion } from "./util.js";
import { cityLabels } from "./map.js";
import { openCity } from "./city.js";

const YEARS = d3.range(2015, 2026);
const hint = '<div class="hint">Клік — профіль міста</div>';

/** Ранги із середнім значенням для однакових величин */
function ranks(v) {
  const order = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(v.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
/** Коефіцієнт рангової кореляції Спірмена */
export function spearman(pairs) {
  const x = ranks(pairs.map((p) => p[0])), y = ranks(pairs.map((p) => p[1]));
  const mx = d3.mean(x), my = d3.mean(y);
  const cov = d3.sum(x, (v, i) => (v - mx) * (y[i] - my));
  return cov / Math.sqrt(d3.sum(x, (v) => (v - mx) ** 2) * d3.sum(y, (v) => (v - my) ** 2));
}

// ---------- Частка бюджету участі та можливі чинники ----------
const RX = {
  appsK: {
    btn: "Активність", axis: "Заявок на 1 тис. мешканців на рік", get: (c) => c.appsK, f: (v) => fmt2(v),
    scale: (d, r) => d3.scaleLinear([0, d3.max(d) * 1.06], r), ticks: (s) => s.ticks(6), tf: (v) => fmt1(v),
    text: "Більша кількість заявок не супроводжується вищою часткою бюджету участі у видатках міста.",
  },
  pop: {
    btn: "Населення", axis: "Населення на 01.01.2022, осіб (логарифмічна шкала)", get: (c) => c.pop, f: (v) => fmtInt(v),
    scale: (d, r) => d3.scaleLog([90000, 3500000], r), ticks: () => [100000, 200000, 500000, 1000000, 3000000],
    tf: (v) => (v >= 1e6 ? `${v / 1e6} млн` : `${v / 1e3} тис.`),
    text: "Зв’язок із чисельністю населення слабкий: і серед мільйонників, і серед менших міст частка різна.",
  },
  spend: {
    btn: "Видатки міста", axis: "Видатки міського бюджету на мешканця на рік, тис. грн", get: (c) => c.uah / c.share / 10, f: (v) => fmt1(v) + " тис. грн",
    scale: (d, r) => d3.scaleLinear([d3.min(d) * 0.9, d3.max(d) * 1.05], r), ticks: (s) => s.ticks(6), tf: (v) => fmtInt(v),
    text: "Вищі видатки міста на мешканця самі по собі не означають вищої частки бюджету участі.",
  },
};

export function relations(el, data) {
  const svg = el.querySelector("#rel-svg"), seg = el.querySelector("#rel-seg"), stat = el.querySelector("#rel-stat"), text = el.querySelector("#rel-text");
  const cs = data.cities.filter((c) => c.share != null);
  let key = "appsK", ctx = null, timer = 0;
  seg.innerHTML = Object.entries(RX).map(([k, m]) => `<button type="button" data-rx="${k}" aria-pressed="${k === key}">${m.btn}</button>`).join("");
  seg.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    key = b.dataset.rx;
    seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    update(true);
  }));

  function render() {
    const { w, h } = box(svg);
    const s = d3.select(svg).attr("viewBox", `0 0 ${w} ${h}`);
    s.selectAll("*").remove();
    const m = { t: 26, r: 20, b: 46, l: 46 };
    const y = d3.scaleLinear([0, 0.9], [h - m.b, m.t]);
    s.append("g").attr("class", "ax grid").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).tickValues([0, 0.2, 0.4, 0.6, 0.8]).tickSize(-(w - m.l - m.r)).tickFormat((v) => fmt1(v) + "%"));
    s.append("text").attr("class", "annot").attr("x", 0).attr("y", 12).text("Частка у видатках міста, 2018–2021 рр.");
    const med = d3.median(cs, (c) => c.share);
    s.append("line").attr("class", "x-med").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(med)).attr("y2", y(med));
    ctx = {
      s, w, h, m, y, first: true,
      medX: s.append("line").attr("class", "x-med").attr("y1", m.t).attr("y2", h - m.b),
      ax: s.append("g").attr("class", "ax").attr("transform", `translate(0,${h - m.b})`),
      title: s.append("text").attr("class", "annot").attr("x", w - m.r).attr("y", h - 6).attr("text-anchor", "end"),
      labels: s.append("g"),
      dots: s.append("g").selectAll("circle").data(cs, (c) => c.name).join("circle").attr("class", "x-dot").attr("r", 6.5)
        .attr("cy", (c) => y(c.share)).attr("tabindex", 0).attr("role", "button").attr("aria-label", (c) => `${c.name}: частка ${fmtPct(c.share)}`)
        .on("click", (e, c) => openCity(c.name))
        .on("keydown", (e, c) => { if (e.key === "Enter") openCity(c.name); }),
    };
    tipOn(ctx.dots, (c) => `<b>${esc(c.name)}</b>${row("частка у видатках", fmtPct(c.share))}${row("заявок на 1 тис.", fmt2(c.appsK))}${row("населення", fmtInt(c.pop))}${row("видатки на мешканця", RX.spend.f(RX.spend.get(c)))}${hint}`);
    update(false);
  }

  function update(move) {
    const M = RX[key], pts = cs.filter((c) => M.get(c) != null && Number.isFinite(M.get(c)));
    const { w, h, m, y } = ctx;
    const x = M.scale(pts.map(M.get), [m.l + 10, w - m.r - 10]);
    const anim = move && !reduceMotion() && !document.hidden;
    const go = (sel) => (anim ? sel.transition().duration(750).ease(d3.easeCubicInOut) : sel);
    ctx.ax.call(d3.axisBottom(x).tickValues(M.ticks(x)).tickFormat(M.tf).tickSize(5));
    ctx.title.text(M.axis + " →");
    const mx = x(d3.median(pts, M.get));
    go(ctx.medX).attr("x1", mx).attr("x2", mx);
    ctx.dots.style("display", (c) => (pts.includes(c) ? null : "none"));
    go(ctx.dots).attr("cx", (c) => (pts.includes(c) ? x(M.get(c)) : 0));
    ctx.labels.selectAll("*").remove();
    clearTimeout(timer);
    const place = () => {
      ctx.dots.interrupt().attr("cx", (c) => (pts.includes(c) ? x(M.get(c)) : 0));
      ctx.medX.interrupt().attr("x1", mx).attr("x2", mx);
      cityLabels(ctx.labels, pts.map((c) => ({ name: c.name, pop: c.pop, lon: M.get(c), lat: c.share })), ([a, b]) => [x(a), y(b)], () => 6.5,
        { small: () => true, leader: false, left: m.l, prio: (c) => -Math.abs(y(c.lat) - y(0.3)) });
    };
    if (anim) timer = setTimeout(place, 780); else place();
    const r = spearman(pts.map((c) => [M.get(c), c.share]));
    stat.innerHTML = `<b>${fmt2(r)}</b><span>ранговий коефіцієнт Спірмена, ${citiesN(pts.length)}; 0 — зв’язку немає, 1 — повна відповідність рангів</span>`;
    text.textContent = M.text;
  }
  render();
  return { render };
}

// ---------- Порівняння до трьох міст ----------
const STRIPS = [
  { t: "Частка у видатках міста, 2018–2021", get: (c) => c.share, f: (v) => fmtPct(v) },
  { t: "Грн бюджету участі на мешканця на рік", get: (c) => c.uah, f: (v) => fmt1(v) },
  { t: "Заявок на 1 тис. мешканців на рік", get: (c) => c.appsK, f: (v) => fmt2(v) },
  { t: "Голосів на 1 тис. мешканців, 2019", get: (c) => c.votes?.[2019], f: (v) => fmt1(v) },
  { t: "Років із переможцями, 2015–2025", get: (c) => c.winYears, f: (v) => fmtInt(v) },
];
const LINES = [["Переможці", 1, fmtInt], ["Заявки", 0, fmtInt], ["Кошти, млн грн", 2, fmt1]];
const MAX = 3;

export function compare(el, data) {
  const chips = el.querySelector("#cmp-chips"), pick = el.querySelector("#cmp-pick"), segL = el.querySelector("#cmp-seg");
  const strips = el.querySelector("#cmp-strips"), lines = el.querySelector("#cmp-lines"), per = el.querySelector("#cmp-per");
  const byName = new Map(data.cities.map((c) => [c.name, c]));
  const names = [...byName.keys()].sort((a, b) => a.localeCompare(b, "uk"));
  // Колір закріплений за місцем (слотом): коли місто прибирають, решта не перефарбовується
  let slots = ["Київ", "Львів", "Харків"], line = 0;
  const color = (i) => `var(--cmp${i + 1})`;
  const chosen = () => slots.map((n, i) => ({ c: byName.get(n), i })).filter((d) => d.c);

  segL.innerHTML = LINES.map((l, i) => `<button type="button" data-l="${i}" aria-pressed="${i === line}">${l[0]}</button>`).join("");
  segL.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    line = +b.dataset.l;
    segL.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    drawLines();
  }));
  per.addEventListener("change", drawLines);
  pick.addEventListener("change", () => { if (pick.value) toggle(pick.value); });

  function toggle(name) {
    const at = slots.indexOf(name);
    if (at >= 0) { if (chosen().length > 1) slots[at] = null; } else {
      const free = slots.indexOf(null);
      slots[free >= 0 ? free : MAX - 1] = name;
    }
    render();
  }
  function drawChips() {
    chips.innerHTML = chosen().map(({ c, i }) => `<span class="x-chip"><i style="background:${color(i)}"></i><button type="button" class="x-name" data-open="${esc(c.name)}">${esc(c.name)}</button><button type="button" class="x-del" data-del="${esc(c.name)}" aria-label="Прибрати ${esc(c.name)}"${chosen().length === 1 ? " disabled" : ""}>×</button></span>`).join("");
    chips.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => toggle(b.dataset.del)));
    chips.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openCity(b.dataset.open)));
    pick.innerHTML = `<option value="">${chosen().length < MAX ? "+ Додати місто" : "Замінити третє місто"}</option>` +
      names.filter((n) => !slots.includes(n)).map((n) => `<option>${esc(n)}</option>`).join("");
  }
  function drawStrips() {
    const { w, h } = box(strips);
    const s = d3.select(strips).attr("viewBox", `0 0 ${w} ${h}`);
    s.selectAll("*").remove();
    const step = h / STRIPS.length, sel = chosen(), narrow = w < 460;
    STRIPS.forEach((M, k) => {
      const g = s.append("g").attr("transform", `translate(0,${k * step})`);
      const all = data.cities.filter((c) => M.get(c) != null);
      const x = d3.scaleLinear([0, d3.max(all, M.get)], [10, w - 10]);
      const base = step - 32, r = 4.2;
      g.append("text").attr("class", "x-st").attr("x", 0).attr("y", 13).text(M.t);
      // Значення обраних міст: на широкому екрані — в одному рядку з назвою показника
      const vals = g.append("g").attr("transform", `translate(${w},${narrow ? 30 : 13})`);
      let off = 0;
      sel.slice().reverse().forEach(({ c, i }) => {
        const t = vals.append("text").attr("class", "vlbl").attr("text-anchor", "end").attr("x", -off).text(M.get(c) == null ? "—" : M.f(M.get(c)));
        const len = t.node().getComputedTextLength();
        vals.append("circle").attr("cx", -off - len - 9).attr("cy", -4).attr("r", 4).style("fill", color(i));
        off += len + 30;
      });
      g.append("line").attr("class", "x-base").attr("x1", 10).attr("x2", w - 10).attr("y1", base + 7).attr("y2", base + 7);
      const med = d3.median(all, M.get);
      g.append("line").attr("class", "x-med").attr("x1", x(med)).attr("x2", x(med)).attr("y1", narrow ? 36 : 22).attr("y2", base + 11);
      // Точки складаємо стовпчиком, щоб однакові значення не ховали одне одного
      const put = [];
      const room = base - (narrow ? 38 : 24);
      const pts = all.map((c) => ({ c, x: x(M.get(c)), i: slots.indexOf(c.name) })).sort((a, b) => a.x - b.x);
      pts.forEach((p) => {
        let lvl = 0;
        while (put.some((q) => q.lvl === lvl && Math.abs(q.x - p.x) < 2 * r + 0.6)) lvl++;
        p.lvl = lvl; put.push(p);
      });
      const dy = Math.min(2 * r + 0.8, room / Math.max(1, d3.max(pts, (p) => p.lvl)));
      const dots = g.append("g").selectAll("circle").data(pts.sort((a, b) => a.i - b.i), (p) => p.c.name).join("circle")
        .attr("class", (p) => (p.i >= 0 ? "x-on" : "x-off")).attr("cx", (p) => p.x).attr("cy", (p) => base - p.lvl * dy)
        .attr("r", (p) => (p.i >= 0 ? 7 : r)).style("fill", (p) => (p.i >= 0 ? color(p.i) : null))
        .on("click", (e, p) => toggle(p.c.name));
      tipOn(dots, (p) => `<b>${esc(p.c.name)}</b>${row(M.t, M.f(M.get(p.c)))}<div class="hint">${p.i >= 0 ? "Клік — прибрати з порівняння" : "Клік — додати до порівняння"}</div>`);
      g.append("text").attr("class", "x-min").attr("x", 10).attr("y", base + 19).text("0");
      g.append("text").attr("class", "x-min").attr("x", w - 10).attr("y", base + 19).attr("text-anchor", "end").text(M.f(d3.max(all, M.get)));
      if (x(med) > 50 && x(med) < w - 90) g.append("text").attr("class", "x-min").attr("x", x(med)).attr("y", base + 19).attr("text-anchor", "middle").text(`медіана ${M.f(med)}`);
    });
  }
  function drawLines() {
    const { w, h } = box(lines);
    const s = d3.select(lines).attr("viewBox", `0 0 ${w} ${h}`);
    s.selectAll("*").remove();
    const [, idx, f0] = LINES[line], rel = per.checked, f = rel ? fmt1 : f0;
    const val = (c, y) => { const v = c.y[y][idx]; return v == null ? null : rel ? (v / c.pop) * 1e5 : v; };
    const S = chosen().map(({ c, i }) => ({ c, i, v: YEARS.map((y) => ({ y, v: val(c, y) })) }));
    const m = { t: 18, r: 22, b: 24, l: 44 };
    const x = d3.scalePoint(YEARS, [m.l + 6, w - m.r]);
    const y = d3.scaleLinear([0, d3.max(S, (d) => d3.max(d.v, (p) => p.v)) || 1], [h - m.b, m.t]).nice(4);
    s.append("rect").attr("x", x(2022) - x.step() / 2).attr("width", w - m.r + 10 - x(2022) + x.step() / 2).attr("y", m.t - 12).attr("height", h - m.b - m.t + 12).style("fill", "var(--alert-soft)").style("opacity", 0.5);
    s.append("g").attr("class", "ax grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(w - m.l - m.r)).tickFormat((v) => (y.domain()[1] < 5 ? fmt1(v) : fmtInt(v))));
    s.append("g").attr("class", "ax").attr("transform", `translate(0,${h - m.b})`)
      .call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat((d) => (x.step() < 38 ? "’" + String(d).slice(2) : d)));
    const ln = d3.line().defined((p) => p.v != null).x((p) => x(p.y)).y((p) => y(p.v));
    const guide = s.append("line").attr("class", "x-guide").attr("y1", m.t).attr("y2", h - m.b).style("opacity", 0);
    S.forEach(({ i, v }) => {
      s.append("path").attr("d", ln(v)).style("fill", "none").style("stroke", color(i)).attr("stroke-width", 2.2).attr("stroke-linejoin", "round");
      s.append("g").selectAll("circle").data(v.filter((p) => p.v != null)).join("circle").attr("cx", (p) => x(p.y)).attr("cy", (p) => y(p.v)).attr("r", 4)
        .style("fill", color(i)).style("stroke", "var(--surface)").attr("stroke-width", 1.6);
    });
    const hits = s.append("g").selectAll("rect").data(YEARS).join("rect").attr("x", (d) => x(d) - x.step() / 2).attr("width", x.step())
      .attr("y", 0).attr("height", h - m.b).style("fill", "transparent")
      .on("pointerenter.g", (e, d) => guide.attr("x1", x(d)).attr("x2", x(d)).style("opacity", 1)).on("pointerleave.g", () => guide.style("opacity", 0));
    tipOn(hits, (d) => `<b>${LINES[line][0]}${rel ? " на 100 тис. мешканців" : ""} · ${d}</b>` + S.map(({ c, i, v }) => {
      const p = v.find((q) => q.y === d);
      return `<div class="row"><span><i class="x-key" style="background:${color(i)}"></i>${esc(c.name)}</span><em>${p.v == null ? "немає даних" : f(p.v)}</em></div>`;
    }).join(""));
  }
  function render() { drawChips(); drawStrips(); drawLines(); }
  // Кнопка «Порівняти» у профілі міста
  document.addEventListener("pb:compare", (e) => {
    if (!slots.includes(e.detail)) toggle(e.detail);
    if (el.classList.contains("slide")) location.hash = "#" + el.id;
    else el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
  });
  render();
  return { render };
}
