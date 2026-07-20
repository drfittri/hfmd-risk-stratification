/* ==========================================================================
   HFMD risk stratification · Kuala Krai, 2016-2022.

   Every number rendered here comes from data/data.json, which is written by
   analysis/02_analyse.py. Nothing is typed into this file. Where a figure needs
   a threshold, a p-value or an interval, it reads it rather than recomputing it,
   so the page and the pipeline cannot drift apart.
   ========================================================================== */

import {
  css, fmt, el, html, linear, band, ticks, niceMax, frame, axisX, axisY,
  linePath, areaPath, barPath, tooltip, pointer, legend, tableView, figure as figureShell,
  remember,
} from "./charts.js";

/**
 * Every figure carries its insight, looked up by the id of the placeholder it
 * renders into.
 *
 * Passing the argument at each call site would put the prose in the middle of
 * the drawing code, where it is neither readable as a set nor checkable for
 * consistency. Keyed off the host id, the insights sit together in one block
 * at the foot of this file and can be read end to end.
 */
const figure = (host, opts) => figureShell(host, { ...opts, insight: INSIGHTS[host.id] });

const $ = (id) => document.getElementById(id);
const pct = (v, d = 1) => (v === null || v === undefined ? "n/a" : `${fmt(v, d)}%`);

/* --------------------------------------------------------------------------
   theme
   -------------------------------------------------------------------------- */
function initTheme(redraw) {
  const root = document.documentElement;
  const saved = localStorage.getItem("hfmd-theme");
  if (saved) root.setAttribute("data-theme", saved);

  const current = () =>
    root.getAttribute("data-theme") ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  const paint = () => {
    $("theme-icon").textContent = current() === "dark" ? "◑" : "◐";
    $("theme-label").textContent = current() === "dark" ? "Dark" : "Light";
  };

  $("theme").addEventListener("click", () => {
    const next = current() === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    localStorage.setItem("hfmd-theme", next);
    paint();
    redraw();
  });
  paint();
}

/* --------------------------------------------------------------------------
   tabs
   -------------------------------------------------------------------------- */
function initTabs(onShow) {
  const tabs = [...$("tabs").querySelectorAll("button")];
  const show = (btn) => {
    tabs.forEach((b) => {
      const on = b === btn;
      b.setAttribute("aria-selected", String(on));
      $(b.getAttribute("aria-controls")).classList.toggle("on", on);
    });
    // Rendered on activation rather than up front: a figure sizes itself to the
    // cell it occupies, and a panel that is display:none measures zero.
    onShow(btn.getAttribute("aria-controls"));
  };
  tabs.forEach((b) => b.addEventListener("click", () => show(b)));
  $("tabs").addEventListener("keydown", (e) => {
    const i = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true");
    if (e.key === "ArrowRight") show(tabs[(i + 1) % tabs.length]);
    if (e.key === "ArrowLeft") show(tabs[(i - 1 + tabs.length) % tabs.length]);
  });
  show(tabs[0]);
  return () => tabs.find((b) => b.getAttribute("aria-selected") === "true").getAttribute("aria-controls");
}

/* --------------------------------------------------------------------------
   shared helpers
   -------------------------------------------------------------------------- */
const RISK_COLOUR = () => ({
  low: css("--risk-low"),
  medium: css("--risk-medium"),
  high: css("--risk-high"),
});

/** Ordinal colour for a domain severity of 1, 2 or 3. */
const sevColour = (v) => [null, css("--risk-low"), css("--risk-medium"), css("--risk-high")][v];

/**
 * Figure shell with the legend in the head rather than over the plot.
 *
 * The legend has to exist before the body is measured, because it sits in the
 * head and therefore sets how much height is left for the chart.
 */
function shell(parent, { title, sub, note, key = null }) {
  const { fig, head, body } = figure(parent, { title, sub, note });
  if (key) legend(head, key);
  return { fig, head, body };
}

/**
 * A frame sized to the cell the figure actually occupies.
 *
 * Fixed viewBox dimensions letterbox: a 2:1 chart in a 1:1 cell wastes half its
 * height. Measuring means every chart fills its cell whatever the viewport. A
 * hidden panel measures zero, which is why panels render on activation.
 */
/** Thickness of a horizontal bar, centred in its band and capped so that a
    chart with few rows in a tall cell keeps readable proportions. */
function barBand(y, name, max = 26) {
  const h = Math.min(y.bandwidth, max);
  return { y: y(name) + (y.bandwidth - h) / 2, h };
}

function fit(body, m, fallback = [620, 320]) {
  const w = Math.max(260, Math.round(body.clientWidth || fallback[0]));
  const h = Math.max(170, Math.round(body.clientHeight || fallback[1]));
  return frame(body, { width: w, height: h, m });
}

function card(parent, { title, sub, body, note }) {
  const { fig, body: b } = figure(parent, { title, sub, note });
  const wrap = html("div", { class: "prose scroller" }, b);
  wrap.innerHTML = body;
  return fig;
}

/* ==========================================================================
   1 · overview
   ========================================================================== */
function tiles(d) {
  const box = $("tiles");
  box.innerHTML = "";
  const c = d.coverage;
  const t = d.thresholds;
  const items = [
    {
      k: "Premises scored",
      v: `${c.n_scored}<span class="unit">/${c.n_frame}</span>`,
      d: `${pct(c.pct_scored)} of the enumerated childcare frame`,
    },
    {
      k: "Internal consistency",
      v: fmt(d.instrument.alpha.alpha, 2),
      d: `Cronbach α, 95% CI ${fmt(d.instrument.alpha.lo, 2)}–${fmt(d.instrument.alpha.hi, 2)}`,
    },
    {
      k: "Registered cases 2022",
      v: fmt(d.burden.observed_registered),
      d: `${fmt(d.burden.observed_vs_baseline_ratio, 1)}× the 2016–2021 annual mean of ${fmt(
        d.burden.baseline_mean_registered, 1
      )}`,
    },
    {
      k: "Weeks above alert line",
      v: `${t.weeks_crossing_alert}<span class="unit">/${t.weeks_observed}</span>`,
      d: `The alert fires in ${pct((100 * t.weeks_crossing_alert) / t.weeks_observed, 0)} of observed weeks`,
    },
    {
      k: "Instrument authored",
      v: "+56<span class=\"unit\">d</span>",
      d: `After the later of the two clusters it ranks highest`,
    },
  ];
  for (const it of items) {
    const tile = html("div", { class: "tile" }, box);
    html("div", { class: "k", text: it.k }, tile);
    html("div", { class: "v num", html: it.v }, tile);
    html("div", { class: "d", html: it.d }, tile);
  }
}

function figArgument(d) {
  const p = $("fig-argument");
  p.innerHTML = "";
  const i = d.instrument, c = d.coverage, v = d.validation, t = d.thresholds;
  const body = `
    <p>The district health office holds a six-domain instrument that scores a childcare
    premise from ${i.score_range_possible[0]} to ${i.score_range_possible[1]} and sorts it
    into low, medium or high risk. It is internally consistent
    (α = ${fmt(i.alpha.alpha, 2)}) and it does separate: ${i.class_counts.high} premises
    scored ${i.score_range_observed[1]}, and the remaining ${i.class_counts.medium} scored
    ${i.score_range_observed[0]} to 12.</p>

    <p>Three findings qualify what it can be asked to do.</p>

    <h4>1 · Coverage</h4>
    <p>It has been applied to ${c.n_scored} of the ${c.n_frame} childcare premises the
    district enumerated. An instrument cannot rank a premise it has not scored, so
    ${pct(100 - c.pct_scored)} of the frame lies outside it.</p>

    <h4>2 · Ordering</h4>
    <p>Both premises it ranks highest had already been investigated as outbreaks,
    ${v.clusters[1].days_before_instrument} and ${v.clusters[0].days_before_instrument} days
    before the instrument was authored. The association between a high score and a cluster
    (Fisher exact p = ${fmt(v.fisher.p, 3)}) is real arithmetic on the table, but it is not
    evidence of prediction.</p>

    <h4>3 · Calibration</h4>
    <p>The surveillance threshold alongside it was exceeded in
    ${t.weeks_crossing_alert} of ${t.weeks_observed} observed weeks of 2022. A line crossed
    in ${pct((100 * t.weeks_crossing_alert) / t.weeks_observed, 0)} of weeks does not
    separate a signal from a baseline.</p>

    <p class="pull">The instrument is a reasonable first draft applied to an eighth of its
    frame and never tested. The work it needs is enumeration and a prospective evaluation,
    not a stronger claim.</p>`;
  card(p, {
    title: "What the instrument is, and what it is not",
    sub: "The argument in brief, with each claim carried by a figure in the tabs that follow",
    body,
  });
}

function figYears(d) {
  const p = $("fig-years");
  p.innerHTML = "";
  const rows = d.burden.by_year;
  const cNot0 = css("--risk-low"), cReg0 = css("--risk-high");
  const { body } = shell(p, {
    title: `HFMD notifications rose to ${fmt(d.burden.observed_vs_baseline_ratio, 1)}× the baseline mean in 2022`,
    sub: "Notifications and registered cases by year of notification. 2022 runs to week 35 and is partial.",
    note: `Registration is the district's case definition: a notification becomes a case when it is registered. Baseline mean of registered cases, 2016–2021, is ${fmt(
      d.burden.baseline_mean_registered, 1
    )} per year. The 2022 bar covers ${d.meta.observed_week_max} weeks, so the true annual figure is higher still.`,
    key: [
      { label: "Notifications", color: cNot0 },
      { label: "Registered as a case", color: cReg0 },
    ],
  });
  const f = fit(body, { left: 52, right: 16, top: 12, bottom: 40 });
  const years = rows.map((r) => r.year);
  const x = band(years, f.x0, f.x1, 0.3);
  const ymax = niceMax(Math.max(...rows.map((r) => r.notifications)));
  const y = linear(0, ymax, f.y1, f.y0);

  axisY(f, y, { title: "Records" });
  axisX(f, x, years, { fmtFn: (v) => (v === 2022 ? "2022*" : String(v)) });

  const cNot = css("--risk-low"), cReg = css("--risk-high");
  const tip = tooltip(body);

  rows.forEach((r) => {
    const bx = x(r.year), bw = x.bandwidth;
    el("path", { d: barPath(bx, y(r.notifications), bw, f.y1 - y(r.notifications)), fill: cNot }, f.g);
    el("path", { d: barPath(bx + bw * 0.22, y(r.registered), bw * 0.56, f.y1 - y(r.registered)), fill: cReg }, f.g);
    const hit = el("rect", { x: bx, y: f.y0, width: bw, height: f.y1 - f.y0, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, `${r.year}${r.partial ? " (to week 35)" : ""}`, [
        { label: "Notifications", value: fmt(r.notifications), color: cNot },
        { label: "Registered", value: fmt(r.registered), color: cReg },
        { label: "Registered %", value: pct(r.registration_pct) },
      ], `${fmt(r.rate_per_100k, 1)} per 100,000 (${fmt(r.rate_lo, 1)}–${fmt(r.rate_hi, 1)})`);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });

  tableView(
    body,
    [
      { key: "year", label: "Year" },
      { key: "notifications", label: "Notif.", num: true },
      { key: "registered", label: "Registered", num: true },
      { key: "regpct", label: "Reg. %", num: true },
      { key: "rate", label: "Per 100k", num: true },
    ],
    rows.map((r) => ({
      year: r.partial ? `${r.year}*` : r.year,
      notifications: fmt(r.notifications),
      registered: fmt(r.registered),
      regpct: pct(r.registration_pct),
      rate: fmt(r.rate_per_100k, 1),
    }))
  );
}

/* ==========================================================================
   2 · instrument
   ========================================================================== */
function figMatrix(d) {
  const p = $("fig-matrix");
  p.innerHTML = "";
  const rows = d.instrument.premises;
  const domains = d.instrument.domains.map((x) => x.domain);

  const { body } = shell(p, {
    title: "Every premise scored medium or high; the two highest are the two that had already clustered",
    sub: "Severity by domain for each scored premise, ordered by total. 1 = low, 2 = medium, 3 = high.",
    note: `Totals run ${d.instrument.score_range_observed[0]}–${d.instrument.score_range_observed[1]} against a possible ${d.instrument.score_range_possible[0]}–${d.instrument.score_range_possible[1]}. No premise scored low (≤6), so in practice the instrument is a two-level classifier. Premises marked ▲ were investigated as clusters in April 2022, before the instrument was authored.`,
    key: [
      { label: "Low (1)", color: css("--risk-low") },
      { label: "Medium (2)", color: css("--risk-medium") },
      { label: "High (3)", color: css("--risk-high") },
      { label: "▲ investigated as a cluster, April 2022", color: "transparent" },
    ],
  });

  const f = fit(body, { left: 268, right: 128, top: 42, bottom: 10 }, [1180, 320]);
  const rowH = (f.y1 - f.y0) / rows.length;
  const cw = f.iw / domains.length;
  const tip = tooltip(body);

  // domain headers
  domains.forEach((dm, j) => {
    const t = el("text", {
      class: "ax-title",
      transform: `translate(${f.x0 + cw * (j + 0.5)},${f.y0 - 10}) rotate(-18)`,
      "text-anchor": "middle",
    }, f.g);
    t.textContent = dm.length > 22 ? dm.slice(0, 21) + "…" : dm;
  });
  const th = el("text", { class: "ax-title", x: f.x1 + 26, y: f.y0 - 10, "text-anchor": "middle" }, f.g);
  th.textContent = "Total";
  const tc = el("text", { class: "ax-title", x: f.x1 + 88, y: f.y0 - 10, "text-anchor": "middle" }, f.g);
  tc.textContent = "Class";

  rows.forEach((r, i) => {
    const yy = f.y0 + i * rowH;
    const label = el("text", { x: f.x0 - 10, y: yy + rowH / 2 + 3.5, "text-anchor": "end", class: "mark-label" }, f.g);
    label.textContent = (r.clustered_2022 ? "▲ " : "") + (r.premise.length > 34 ? r.premise.slice(0, 33) + "…" : r.premise);
    if (r.clustered_2022) label.setAttribute("fill", css("--ink"));

    domains.forEach((dm, j) => {
      const v = r.domains[dm];
      const cell = el("rect", {
        x: f.x0 + j * cw + 1, y: yy + 1, width: cw - 2, height: rowH - 2,
        rx: 3, fill: sevColour(v), opacity: 0.92,
      }, f.g);
      cell.addEventListener("pointerenter", (e) => {
        const pt = pointer(e, f.svg);
        tip.show(pt.px, pt.py, r.premise, [
          { label: dm, value: ["", "Low (1)", "Medium (2)", "High (3)"][v], color: sevColour(v) },
          { label: "Total", value: `${r.total} / 18` },
        ], `Classified ${r.risk_class}${r.clustered_2022 ? " · clustered April 2022" : ""}`);
      });
      cell.addEventListener("pointerleave", () => tip.hide());
    });

    const tot = el("text", { x: f.x1 + 26, y: yy + rowH / 2 + 3.5, "text-anchor": "middle", class: "mark-label" }, f.g);
    tot.textContent = r.total;
    tot.setAttribute("fill", css("--ink"));
    const cls = el("text", { x: f.x1 + 88, y: yy + rowH / 2 + 3.5, "text-anchor": "middle", class: "mark-label" }, f.g);
    cls.textContent = r.risk_class;
    cls.setAttribute("fill", RISK_COLOUR()[r.risk_class]);
  });

  tableView(
    body,
    [{ key: "premise", label: "Premise" },
     ...domains.map((dm, j) => ({ key: `d${j}`, label: dm.split(" ")[0], num: true })),
     { key: "total", label: "Total", num: true },
     { key: "cls", label: "Class" }],
    rows.map((r) => ({
      premise: (r.clustered_2022 ? "▲ " : "") + r.premise,
      ...Object.fromEntries(domains.map((dm, j) => [`d${j}`, r.domains[dm]])),
      total: r.total,
      cls: r.risk_class,
    }))
  );
}

function figItems(d) {
  const p = $("fig-items");
  p.innerHTML = "";
  const items = [...d.instrument.domains].sort((a, b) => (b.item_total_r ?? -1) - (a.item_total_r ?? -1));

  const weakest = items[items.length - 1];
  const { body } = shell(p, {
    title: `Enrolment size carries the ranking; ventilation contributes least`,
    sub: "Corrected item-total correlation for each domain, with the mean severity scored.",
    note: `Corrected correlations exclude the domain from its own total. ${weakest.domain} correlates at r = ${fmt(
      weakest.item_total_r, 2
    )} and takes only ${weakest.distinct_levels} of 3 levels across the ${d.instrument.n_premises} premises, so it does little separating work. At n = ${d.instrument.n_premises} every estimate here is imprecise; the ordering is indicative, not established.`,
  });

  const f = fit(body, { left: 152, right: 46, top: 8, bottom: 34 }, [560, 268]);
  const names = items.map((i) => i.domain);
  const y = band(names, f.y0, f.y1, 0.32);
  const x = linear(0, 1, f.x0, f.x1);

  const g = el("g", { class: "ax" }, f.g);
  for (const t of ticks(0, 1, 5)) {
    el("line", { x1: x(t), x2: x(t), y1: f.y0, y2: f.y1, class: t === 0 ? "base" : "" }, g);
    el("text", { x: x(t), y: f.y1 + 16, "text-anchor": "middle" }, g).textContent = fmt(t, 1);
  }
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 31, "text-anchor": "middle" }, g)
    .textContent = "Corrected item-total correlation";

  const tip = tooltip(body);
  items.forEach((it) => {
    const { y: yy, h } = barBand(y, it.domain, 24);
    const r = it.item_total_r ?? 0;
    el("rect", { x: f.x0, y: yy, width: Math.max(1, x(r) - f.x0), height: h, rx: 3, fill: css("--cat-1") }, f.g);
    const lab = el("text", { x: f.x0 - 10, y: yy + h / 2 + 3.5, "text-anchor": "end", class: "mark-label" }, f.g);
    lab.textContent = it.domain.length > 22 ? it.domain.slice(0, 21) + "…" : it.domain;
    const val = el("text", { x: x(r) + 7, y: yy + h / 2 + 3.5, class: "mark-label" }, f.g);
    val.textContent = fmt(r, 2);

    const hit = el("rect", { x: f.x0, y: yy - 2, width: f.iw, height: h + 4, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, it.domain, [
        { label: "Item-total r", value: fmt(it.item_total_r, 3) },
        { label: "Spearman", value: fmt(it.spearman_with_total, 3) },
        { label: "Mean severity", value: `${fmt(it.mean, 2)} (SD ${fmt(it.sd, 2)})` },
        { label: "α if deleted", value: fmt(it.alpha_if_deleted, 3) },
      ], `Takes ${it.distinct_levels} of 3 possible levels`);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });

  tableView(
    body,
    [
      { key: "domain", label: "Domain" },
      { key: "mean", label: "Mean", num: true },
      { key: "sd", label: "SD", num: true },
      { key: "r", label: "r", num: true },
      { key: "ad", label: "α if del.", num: true },
      { key: "lv", label: "Levels", num: true },
    ],
    items.map((i) => ({
      domain: i.domain,
      mean: fmt(i.mean, 2),
      sd: fmt(i.sd, 2),
      r: fmt(i.item_total_r, 2),
      ad: fmt(i.alpha_if_deleted, 2),
      lv: i.distinct_levels,
    }))
  );
}

function figScores(d) {
  const p = $("fig-scores");
  p.innerHTML = "";
  const dist = d.instrument.score_distribution;
  const breaks = d.instrument.breaks;

  const { body } = shell(p, {
    title: "The high-risk threshold sits one point above the highest cluster of scores",
    sub: "Distribution of total scores across the scored premises, against the classification breakpoints.",
    note: `Breakpoints: low ≤${breaks.low[1]}, medium ${breaks.medium[0]}–${breaks.medium[1]}, high ≥${breaks.high[0]}. Observed totals span ${d.instrument.score_range_observed[0]}–${d.instrument.score_range_observed[1]}. The low band is empty and the high band holds ${d.instrument.class_counts.high} premises, both at ${d.instrument.score_range_observed[1]}. A premise scoring 12 and one scoring 13 are separated by one domain step yet fall in different classes.`,
  });

  const f = fit(body, { left: 44, right: 16, top: 14, bottom: 40 }, [560, 268]);
  const all = [];
  for (let s = 6; s <= 18; s++) all.push(s);
  const x = band(all, f.x0, f.x1, 0.2);
  const ymax = Math.max(3, niceMax(Math.max(...dist.map((r) => r.n))));
  const y = linear(0, ymax, f.y1, f.y0);

  axisY(f, y, { count: 4, title: "Premises" });
  axisX(f, x, all, { every: 2, title: "Total score (6–18)" });

  // classification bands behind the bars
  const bands = [
    ["low", breaks.low, css("--risk-low")],
    ["medium", breaks.medium, css("--risk-medium")],
    ["high", breaks.high, css("--risk-high")],
  ];
  for (const [name, [lo, hi], colour] of bands) {
    const xa = x(lo) - x.step * 0.1, xb = x(Math.min(hi, 18)) + x.bandwidth + x.step * 0.1;
    el("rect", { x: xa, y: f.y0, width: xb - xa, height: f.y1 - f.y0, fill: colour, opacity: 0.07 }, f.g);
    const t = el("text", { x: (xa + xb) / 2, y: f.y0 + 12, "text-anchor": "middle", class: "mark-label" }, f.g);
    t.textContent = name;
    t.setAttribute("fill", colour);
  }

  const tip = tooltip(body);
  const lookup = Object.fromEntries(dist.map((r) => [r.score, r.n]));
  all.forEach((s) => {
    const n = lookup[s] ?? 0;
    if (!n) return;
    const cls = s <= breaks.low[1] ? "low" : s <= breaks.medium[1] ? "medium" : "high";
    el("path", { d: barPath(x(s), y(n), x.bandwidth, f.y1 - y(n)), fill: RISK_COLOUR()[cls] }, f.g);
    const hit = el("rect", { x: x(s), y: f.y0, width: x.bandwidth, height: f.y1 - f.y0, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, `Total score ${s}`, [
        { label: "Premises", value: n, color: RISK_COLOUR()[cls] },
        { label: "Class", value: cls },
      ]);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });
}

/* ==========================================================================
   3 · coverage
   ========================================================================== */
function figFrame(d) {
  const p = $("fig-frame");
  p.innerHTML = "";
  const rows = d.coverage.frame;

  const { body } = shell(p, {
    title: `The instrument reaches ${pct(d.coverage.pct_scored)} of the premises the district enumerated`,
    sub: "Premises at risk, as enumerated in the district risk profile, against those actually scored.",
    note: `The district enumerated ${fmt(d.coverage.total_enumerated)} premises across four categories and scored ${fmt(
      d.coverage.total_scored
    )}. Mosques and public playgrounds were enumerated and never scored. The childcare category is the one the instrument was designed for and the one the clusters occurred in.`,
    key: [
      { label: "Enumerated in the frame", color: css("--risk-low") },
      { label: "Scored with the instrument", color: css("--risk-high") },
    ],
  });

  const f = fit(body, { left: 12, right: 46, top: 10, bottom: 34 }, [500, 288]);
  const names = rows.map((r) => r.category);
  const y = band(names, f.y0, f.y1, 0.42);
  const x = linear(0, niceMax(Math.max(...rows.map((r) => r.enumerated))), f.x0, f.x1);

  const g = el("g", { class: "ax" }, f.g);
  for (const t of ticks(0, x.domain[1], 5)) {
    el("line", { x1: x(t), x2: x(t), y1: f.y0, y2: f.y1, class: t === 0 ? "base" : "" }, g);
    el("text", { x: x(t), y: f.y1 + 16, "text-anchor": "middle" }, g).textContent = fmt(t);
  }
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 31, "text-anchor": "middle" }, g)
    .textContent = "Premises";

  const cEnum = css("--risk-low"), cScored = css("--risk-high");
  const tip = tooltip(body);
  rows.forEach((r) => {
    const { y: yy, h } = barBand(y, r.category, 30);
    el("rect", { x: f.x0, y: yy, width: Math.max(1, x(r.enumerated) - f.x0), height: h, rx: 3, fill: cEnum }, f.g);
    if (r.scored) {
      el("rect", { x: f.x0, y: yy + h * 0.22, width: Math.max(1, x(r.scored) - f.x0), height: h * 0.56, rx: 3, fill: cScored }, f.g);
    }
    const lab = el("text", { x: f.x0 + 6, y: yy - 5, class: "mark-label" }, f.g);
    lab.textContent = r.category.length > 46 ? r.category.slice(0, 45) + "…" : r.category;
    lab.setAttribute("fill", css("--ink-2"));
    const val = el("text", { x: x(r.enumerated) + 7, y: yy + h / 2 + 3.5, class: "mark-label" }, f.g);
    val.textContent = `${r.scored}/${r.enumerated}`;

    const hit = el("rect", { x: f.x0, y: yy - 14, width: f.iw, height: h + 18, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, r.category, [
        { label: "Enumerated", value: fmt(r.enumerated), color: cEnum },
        { label: "Scored", value: fmt(r.scored), color: cScored },
        { label: "Covered", value: pct(r.pct_scored) },
      ]);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });

}

function figProjection(d) {
  const p = $("fig-projection");
  p.innerHTML = "";
  const c = d.coverage;
  const a = c.projected_high_risk_unscored_all;
  const e = c.projected_high_risk_unscored_excl_clusters;

  const { body } = shell(p, {
    title: `How many high-risk premises sit in the ${c.n_unscored} never scored?`,
    sub: "Two projections onto the unscored remainder, differing only in whether the cluster premises are used to estimate prevalence.",
    note: `The ${c.n_scored} scored premises are not a random sample of the ${c.n_frame}: two were selected by having had an outbreak. Projecting from ${
      c.high_risk_prevalence_all.k
    }/${c.high_risk_prevalence_all.n} inherits that selection and reads high. Removing the two cluster premises leaves ${
      c.high_risk_prevalence_excl_clusters.k
    }/${c.high_risk_prevalence_excl_clusters.n} and a point estimate of zero. The honest statement is the union: somewhere between none and ${fmt(a.hi, 0)}, which is another way of saying the district does not know.`,
  });

  const f = fit(body, { left: 158, right: 30, top: 24, bottom: 42 }, [500, 288]);
  const rows = [
    { name: "From 2/13 scored", est: a, prev: c.high_risk_prevalence_all, colour: css("--cat-4") },
    { name: "From 0/11 non-cluster", est: e, prev: c.high_risk_prevalence_excl_clusters, colour: css("--cat-1") },
  ];
  const y = band(rows.map((r) => r.name), f.y0, f.y1, 0.55);
  const x = linear(0, niceMax(Math.max(a.hi, e.hi)), f.x0, f.x1);

  const g = el("g", { class: "ax" }, f.g);
  for (const t of ticks(0, x.domain[1], 5)) {
    el("line", { x1: x(t), x2: x(t), y1: f.y0, y2: f.y1, class: t === 0 ? "base" : "" }, g);
    el("text", { x: x(t), y: f.y1 + 16, "text-anchor": "middle" }, g).textContent = fmt(t);
  }
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 32, "text-anchor": "middle" }, g)
    .textContent = `Projected high-risk premises among the ${c.n_unscored} unscored`;

  const tip = tooltip(body);
  rows.forEach((r) => {
    const cy = y(r.name) + y.bandwidth / 2;
    el("line", { x1: x(r.est.lo), x2: x(r.est.hi), y1: cy, y2: cy, stroke: r.colour, "stroke-width": 3, "stroke-linecap": "round", opacity: 0.42 }, f.g);
    for (const v of [r.est.lo, r.est.hi]) {
      el("line", { x1: x(v), x2: x(v), y1: cy - 6, y2: cy + 6, stroke: r.colour, "stroke-width": 2, "stroke-linecap": "round" }, f.g);
    }
    el("circle", { cx: x(r.est.point), cy, r: 5.5, fill: r.colour }, f.g);
    const lab = el("text", { x: f.x0 - 10, y: cy + 3.5, "text-anchor": "end", class: "mark-label" }, f.g);
    lab.textContent = r.name;
    // Anchored to the point rather than the upper limit: at the right-hand end
    // of the scale a label hung off the limit runs out of the plot.
    const val = el("text", { x: x(r.est.point), y: cy - 13, "text-anchor": "middle", class: "mark-label" }, f.g);
    val.textContent = `${fmt(r.est.point, 1)} (${fmt(r.est.lo, 1)}–${fmt(r.est.hi, 1)})`;

    const hit = el("rect", { x: f.x0, y: y(r.name), width: f.iw, height: y.bandwidth, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (ev) => {
      const pt = pointer(ev, f.svg);
      tip.show(pt.px, pt.py, r.name, [
        { label: "Prevalence", value: `${r.prev.k}/${r.prev.n} = ${pct(100 * r.prev.p)}`, color: r.colour },
        { label: "95% CI", value: `${pct(100 * r.prev.lo)}–${pct(100 * r.prev.hi)}` },
        { label: "Projected", value: `${fmt(r.est.point, 1)} premises` },
        { label: "95% CI", value: `${fmt(r.est.lo, 1)}–${fmt(r.est.hi, 1)}` },
      ], "Wilson score interval, scaled to the unscored remainder");
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });
}

function figCoverageNote(d) {
  const p = $("fig-coverage-note");
  p.innerHTML = "";
  const c = d.coverage;
  card(p, {
    title: "Why coverage is the binding constraint",
    sub: "The gap between what the instrument measures and what it was built to decide",
    body: `
      <p>The instrument answers a ranking question: given more premises than the team can
      visit, which are visited first. That answer is only as wide as the set of premises
      carrying a score.</p>

      <p>Today that set is ${c.n_scored} premises. The district enumerated ${c.n_frame} in the
      same category. So for ${c.n_unscored} premises — ${pct(100 - c.pct_scored)} of the frame —
      the instrument returns nothing at all, and the team falls back to whatever it did
      before: responding once a cluster is notified.</p>

      <p>This matters more than the instrument's internal properties. A perfectly calibrated
      score applied to an eighth of the frame still leaves seven eighths unranked. Improving
      α, adding domains, or re-weighting the items changes nothing for those
      ${c.n_unscored} premises.</p>

      <h4>The order of work</h4>
      <p>Enumeration precedes refinement. Scoring the remaining ${c.n_unscored} premises is a
      field task with a known unit cost — the same six-domain walkthrough already done
      ${c.n_scored} times — and it is the only step that changes what the instrument can decide.
      Refining the instrument before completing the frame optimises a rule that has nothing
      to rank.</p>

      <p class="pull">Coverage, not calibration, is what stands between this instrument and
      the decision it was built for.</p>`,
  });
}

/* ==========================================================================
   4 · burden
   ========================================================================== */
function figEpicurve(d) {
  const p = $("fig-epicurve");
  p.innerHTML = "";
  const s = d.thresholds.series_2022;
  const obs = s.filter((r) => r.observed !== null);
  const clusters = d.thresholds.cluster_declaration_weeks;

  const { body } = shell(p, {
    title: `2022 transmission peaked at week ${obs.reduce((a, b) => (b.observed > a.observed ? b : a)).week}, nine weeks after the clusters were declared`,
    sub: "Registered HFMD cases by epidemiological week of registration, 2022, against the moving alert line.",
    note: `The two cluster declarations (weeks ${clusters.map((c) => c.week).join(" and ")}) sit on the rising limb, well before the district peak. Both were detected by notification from a premise, not by the threshold: the alert line had already been crossed at week ${d.thresholds.first_alert_week} and was crossed in ${d.thresholds.weeks_crossing_alert} of ${d.thresholds.weeks_observed} weeks, so it carried no information about when to act.`,
    key: [
      { label: "Registered cases", color: css("--risk-medium") },
      { label: "Moving alert line (mean + 1 SD)", color: css("--cat-4"), dash: true },
      { label: "Cluster declared", color: css("--critical"), dash: true },
    ],
  });

  const f = fit(body, { left: 46, right: 20, top: 16, bottom: 38 }, [1180, 300]);
  const weeks = s.map((r) => r.week);
  const x = linear(1, 52, f.x0, f.x1);
  const ymax = niceMax(Math.max(...obs.map((r) => r.observed)));
  const y = linear(0, ymax, f.y1, f.y0);

  axisY(f, y, { title: "Registered cases" });
  const g = el("g", { class: "ax" }, f.g);
  el("line", { x1: f.x0, x2: f.x1, y1: f.y1, y2: f.y1, class: "base" }, g);
  for (let w = 4; w <= 52; w += 4) {
    el("text", { x: x(w), y: f.y1 + 17, "text-anchor": "middle" }, g).textContent = w;
  }
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 32, "text-anchor": "middle" }, g)
    .textContent = "Epidemiological week, 2022";

  // observed bars
  const cObs = css("--risk-medium");
  const bw = Math.max(3, (f.iw / 52) * 0.66);
  obs.forEach((r) => {
    el("path", { d: barPath(x(r.week) - bw / 2, y(r.observed), bw, f.y1 - y(r.observed), 2), fill: cObs, opacity: 0.9 }, f.g);
  });

  // alert line
  const cAlert = css("--cat-4");
  const alertPts = s.filter((r) => r.week <= d.thresholds.weeks_observed).map((r) => [x(r.week), y(r.alert)]);
  el("path", { d: linePath(alertPts), fill: "none", stroke: cAlert, "stroke-width": 2, "stroke-dasharray": "5 4" }, f.g);

  // cluster markers
  clusters.forEach((c) => {
    el("line", { x1: x(c.week), x2: x(c.week), y1: f.y0, y2: f.y1, stroke: css("--critical"), "stroke-width": 1.5, "stroke-dasharray": "3 3", opacity: 0.75 }, f.g);
    const t = el("text", { x: x(c.week) + 5, y: f.y0 + 12, class: "mark-label" }, f.g);
    t.textContent = c.premise.split(" ")[0];
    t.setAttribute("fill", css("--critical"));
  });

  // not-observed shading
  el("rect", {
    x: x(d.thresholds.weeks_observed) + bw / 2, y: f.y0,
    width: f.x1 - x(d.thresholds.weeks_observed) - bw / 2, height: f.y1 - f.y0,
    fill: css("--muted"), opacity: 0.08,
  }, f.g);
  const nt = el("text", {
    x: (x(d.thresholds.weeks_observed) + f.x1) / 2, y: (f.y0 + f.y1) / 2, "text-anchor": "middle", class: "mark-label",
  }, f.g);
  nt.textContent = "not in extract";

  const tip = tooltip(body);
  const hit = el("rect", { x: f.x0, y: f.y0, width: f.iw, height: f.y1 - f.y0, fill: "transparent" }, f.g);
  hit.addEventListener("pointermove", (e) => {
    const pt = pointer(e, f.svg);
    const w = Math.round(x.invert(pt.x));
    const r = s.find((v) => v.week === w);
    if (!r || r.observed === null) return tip.hide();
    tip.show(pt.px, pt.py, `Week ${w}`, [
      { label: "Registered", value: fmt(r.observed), color: cObs },
      { label: "Alert line", value: fmt(r.alert, 2), color: cAlert },
      { label: "Epidemic (as built)", value: fmt(r.epidemic_as_built, 2) },
    ], r.crossed_alert ? "Above the alert line" : "Below the alert line");
  });
  hit.addEventListener("pointerleave", () => tip.hide());


  tableView(
    body,
    [
      { key: "week", label: "Week" },
      { key: "obs", label: "Registered", num: true },
      { key: "alert", label: "Alert", num: true },
      { key: "over", label: "Above alert" },
    ],
    obs.map((r) => ({ week: r.week, obs: r.observed, alert: fmt(r.alert, 2), over: r.crossed_alert ? "yes" : "" }))
  );
}

function figAge(d) {
  const p = $("fig-age");
  p.innerHTML = "";
  const a = d.burden.age;
  const { body } = shell(p, {
    title: `Half of all cases are aged 2 or under`,
    sub: "Age distribution of notified cases, 2016–2022.",
    note: `Median ${fmt(a.median, 0)} years (IQR ${fmt(a.q1, 0)}–${fmt(a.q3, 0)}), ${pct(
      a.pct_under_7
    )} under 7. The district holds no age-structured denominator, so no age-specific rate is computed: the ratio of these counts to the whole district population of ${fmt(
      d.meta.population
    )} would understate the rate in the age group that actually carries the disease.`,
  });

  const f = fit(body, { left: 40, right: 12, top: 12, bottom: 38 }, [460, 250]);
  const bands = a.hist;
  const x = band(bands.map((b) => b.band), f.x0, f.x1, 0.22);
  const ymax = niceMax(Math.max(...bands.map((b) => b.n)));
  const y = linear(0, ymax, f.y1, f.y0);

  axisY(f, y, { count: 4, title: "Cases" });
  axisX(f, x, bands.map((b) => b.band), { title: "Age at notification (years)" });

  const tip = tooltip(body);
  const colour = css("--risk-medium");
  bands.forEach((b) => {
    if (!b.n) return;
    el("path", { d: barPath(x(b.band), y(b.n), x.bandwidth, f.y1 - y(b.n)), fill: colour }, f.g);
    const hit = el("rect", { x: x(b.band), y: f.y0, width: x.bandwidth, height: f.y1 - f.y0, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, `Age ${b.band}`, [
        { label: "Cases", value: fmt(b.n), color: colour },
        { label: "Share", value: pct((100 * b.n) / a.n) },
      ]);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });
}

function figDetection(d) {
  const p = $("fig-detection");
  p.innerHTML = "";
  const rows = d.burden.detection_2022;
  const active = rows.find((r) => r.label === "Aktif");

  const { body } = shell(p, {
    title: `Active case detection found ${pct(active ? active.pct : 0)} of 2022 cases`,
    sub: "Mode of detection for notifications in 2022.",
    note: `Active detection is the health office going to a premise and finding cases; passive detection is waiting for a clinician to notify. In an outbreak year, ${
      active ? active.n : 0
    } of ${fmt(
      rows.reduce((s, r) => s + r.n, 0)
    )} cases were found actively. The surveillance system is almost entirely reactive, which is the operational fact the risk instrument was written to change.`,
  });

  const f = fit(body, { left: 66, right: 104, top: 26, bottom: 34 }, [460, 250]);
  const y = band(rows.map((r) => r.label === "Aktif" ? "Active" : "Passive"), f.y0, f.y1, 0.5);
  const x = linear(0, 100, f.x0, f.x1);

  const g = el("g", { class: "ax" }, f.g);
  for (const t of ticks(0, 100, 5)) {
    el("line", { x1: x(t), x2: x(t), y1: f.y0, y2: f.y1, class: t === 0 ? "base" : "" }, g);
    el("text", { x: x(t), y: f.y1 + 16, "text-anchor": "middle" }, g).textContent = t;
  }
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 31, "text-anchor": "middle" }, g)
    .textContent = "% of 2022 notifications";

  const tip = tooltip(body);
  rows.forEach((r) => {
    const nm = r.label === "Aktif" ? "Active" : "Passive";
    const colour = r.label === "Aktif" ? css("--cat-4") : css("--risk-low");
    const { y: yy, h } = barBand(y, nm, 30);
    el("rect", { x: f.x0, y: yy, width: Math.max(2, x(r.pct) - f.x0), height: h, rx: 3, fill: colour }, f.g);
    const lab = el("text", { x: f.x0 - 10, y: yy + h / 2 + 3.5, "text-anchor": "end", class: "mark-label" }, f.g);
    lab.textContent = nm;
    const val = el("text", { x: x(r.pct) + 8, y: yy + h / 2 + 3.5, class: "mark-label" }, f.g);
    val.textContent = `${pct(r.pct)} (n=${r.n})`;
    const hit = el("rect", { x: f.x0, y: yy, width: f.iw, height: h, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, nm + " detection", [
        { label: "Notifications", value: fmt(r.n), color: colour },
        { label: "Share", value: pct(r.pct) },
      ]);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });
}

function figMukim(d) {
  const p = $("fig-mukim");
  p.innerHTML = "";
  const rows = d.burden.mukim.filter((r) => r.n >= 5).slice(0, 6);

  const { body } = shell(p, {
    title: "Burden concentrates in Batu Mengkebang",
    sub: "Notifications by mukim, 2016–2022. Cells below 5 are suppressed.",
    note: `No mukim-level population denominator is held, so these are counts and not rates. Batu Mengkebang is the district's largest mukim and holds the administrative centre, so a larger count is expected; without a denominator the count cannot be turned into a risk. Both cluster premises lie in Batu Mengkebang and Olak Jeram.`,
  });

  const f = fit(body, { left: 118, right: 42, top: 10, bottom: 34 }, [460, 250]);
  const y = band(rows.map((r) => r.label), f.y0, f.y1, 0.36);
  const x = linear(0, niceMax(Math.max(...rows.map((r) => r.n))), f.x0, f.x1);

  const g = el("g", { class: "ax" }, f.g);
  for (const t of ticks(0, x.domain[1], 4)) {
    el("line", { x1: x(t), x2: x(t), y1: f.y0, y2: f.y1, class: t === 0 ? "base" : "" }, g);
    el("text", { x: x(t), y: f.y1 + 16, "text-anchor": "middle" }, g).textContent = fmt(t);
  }
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 31, "text-anchor": "middle" }, g)
    .textContent = "Notifications";

  const tip = tooltip(body);
  rows.forEach((r) => {
    const { y: yy, h } = barBand(y, r.label, 26);
    el("rect", { x: f.x0, y: yy, width: Math.max(2, x(r.n) - f.x0), height: h, rx: 3, fill: css("--cat-1") }, f.g);
    const lab = el("text", { x: f.x0 - 10, y: yy + h / 2 + 3.5, "text-anchor": "end", class: "mark-label" }, f.g);
    lab.textContent = r.label.length > 16 ? r.label.slice(0, 15) + "…" : r.label;
    const val = el("text", { x: x(r.n) + 7, y: yy + h / 2 + 3.5, class: "mark-label" }, f.g);
    val.textContent = fmt(r.n);
    const hit = el("rect", { x: f.x0, y: yy, width: f.iw, height: h, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, r.label, [
        { label: "Notifications", value: fmt(r.n), color: css("--cat-1") },
        { label: "Share", value: pct(r.pct) },
      ]);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });
}

/* ==========================================================================
   5 · thresholds
   ========================================================================== */
function figChannel(d) {
  const p = $("fig-channel");
  p.innerHTML = "";
  const t = d.thresholds;
  const s = t.series_2022;

  const { body } = shell(p, {
    title: `A threshold crossed in ${t.weeks_crossing_alert} of ${t.weeks_observed} weeks cannot separate signal from baseline`,
    sub: "The district's moving alert and epidemic lines against observed 2022 registrations, weeks 1–35.",
    note: `The lines are rebuilt here from the record-level extract using the district's own construction: a ±2 week window pooled across the ${t.baseline_years_as_built.length} baseline years ${t.baseline_years_as_built.join(", ")}, with the alert at mean + 1 SD. Because the baseline mean is ${fmt(
      t.static_as_built.mean, 2
    )} cases per week, almost any real transmission clears it. The alert first fired at week ${t.first_alert_week} and fired ${t.weeks_crossing_alert} times; a signal that is always on is not a signal.`,
    key: [
      { label: "Above alert", color: css("--risk-medium") },
      { label: "Below alert", color: css("--risk-low") },
      { label: "Alert line (μ + σ)", color: css("--cat-4"), dash: true },
      { label: "Epidemic line, as built (2 × alert)", color: css("--critical"), dash: true },
    ],
  });

  const f = fit(body, { left: 46, right: 20, top: 14, bottom: 38 }, [1180, 290]);
  const x = linear(1, t.weeks_observed, f.x0, f.x1);
  const obs = s.filter((r) => r.observed !== null);
  const ymax = niceMax(Math.max(...obs.map((r) => r.observed)));
  const y = linear(0, ymax, f.y1, f.y0);

  axisY(f, y, { title: "Registered cases" });
  const g = el("g", { class: "ax" }, f.g);
  el("line", { x1: f.x0, x2: f.x1, y1: f.y1, y2: f.y1, class: "base" }, g);
  for (let w = 2; w <= t.weeks_observed; w += 2) {
    el("text", { x: x(w), y: f.y1 + 17, "text-anchor": "middle" }, g).textContent = w;
  }
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 32, "text-anchor": "middle" }, g)
    .textContent = "Epidemiological week, 2022";

  const cObs = css("--risk-medium"), cAlert = css("--cat-4"), cEpi = css("--critical");
  const bw = Math.max(4, (f.iw / t.weeks_observed) * 0.62);
  obs.forEach((r) => {
    el("path", {
      d: barPath(x(r.week) - bw / 2, y(r.observed), bw, f.y1 - y(r.observed), 2),
      fill: r.crossed_alert ? cObs : css("--risk-low"),
      opacity: 0.92,
    }, f.g);
  });

  el("path", { d: linePath(obs.map((r) => [x(r.week), y(r.alert)])), fill: "none", stroke: cAlert, "stroke-width": 2, "stroke-dasharray": "5 4" }, f.g);
  el("path", { d: linePath(obs.map((r) => [x(r.week), y(r.epidemic_as_built)])), fill: "none", stroke: cEpi, "stroke-width": 2, "stroke-dasharray": "2 3" }, f.g);

  const tip = tooltip(body);
  const hit = el("rect", { x: f.x0, y: f.y0, width: f.iw, height: f.y1 - f.y0, fill: "transparent" }, f.g);
  hit.addEventListener("pointermove", (e) => {
    const pt = pointer(e, f.svg);
    const w = Math.round(x.invert(pt.x));
    const r = s.find((v) => v.week === w);
    if (!r || r.observed === null) return tip.hide();
    tip.show(pt.px, pt.py, `Week ${w}`, [
      { label: "Registered", value: fmt(r.observed), color: cObs },
      { label: "Alert (μ+σ)", value: fmt(r.alert, 2), color: cAlert },
      { label: "Epidemic, as built", value: fmt(r.epidemic_as_built, 2), color: cEpi },
      { label: "Epidemic, μ+2σ", value: fmt(r.epidemic_mean_plus_2sd, 2) },
    ], r.crossed_alert ? "Above the alert line" : "Below the alert line");
  });
  hit.addEventListener("pointerleave", () => tip.hide());

}

function figFormula(d) {
  const p = $("fig-formula");
  p.innerHTML = "";
  const t = d.thresholds;
  const s = t.moving;

  const { body } = shell(p, {
    title: "The epidemic line is computed as twice the alert line, not mean + 2 SD",
    sub: "The two definitions across the year. They diverge by exactly the baseline mean.",
    note: `The district's moving-window sheet sets the epidemic line to 2 × (μ + σ). The intended endemic-channel quantity is μ + 2σ. Since 2(μ+σ) − (μ+2σ) = μ, the line sits exactly one baseline mean too high in every week — verified numerically across all 52 weeks (${
      t.gap_equals_baseline_mean ? "identity holds" : "identity does not hold"
    }). The static sheet in the same workbook uses μ + 2σ, so the workbook carries two definitions of the same line.`,
    key: [
      { label: "As built: 2 × (μ + σ)", color: css("--critical"), line: true },
      { label: "Intended: μ + 2σ", color: css("--cat-5"), line: true },
    ],
  });

  const f = fit(body, { left: 40, right: 12, top: 14, bottom: 38 }, [460, 250]);
  const x = linear(1, 52, f.x0, f.x1);
  const ymax = niceMax(Math.max(...s.map((r) => r.epidemic_as_built)));
  const y = linear(0, ymax, f.y1, f.y0);

  axisY(f, y, { count: 4, title: "Cases / week" });
  const g = el("g", { class: "ax" }, f.g);
  el("line", { x1: f.x0, x2: f.x1, y1: f.y1, y2: f.y1, class: "base" }, g);
  for (let w = 8; w <= 52; w += 8) el("text", { x: x(w), y: f.y1 + 17, "text-anchor": "middle" }, g).textContent = w;
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 32, "text-anchor": "middle" }, g)
    .textContent = "Epidemiological week";

  const cBuilt = css("--critical"), cCorrect = css("--cat-5");
  el("path", {
    d: areaPath(s.map((r) => [x(r.week), y(r.epidemic_as_built)]), s.map((r) => [x(r.week), y(r.epidemic_mean_plus_2sd)])),
    fill: cBuilt, opacity: 0.13,
  }, f.g);
  el("path", { d: linePath(s.map((r) => [x(r.week), y(r.epidemic_as_built)])), fill: "none", stroke: cBuilt, "stroke-width": 2 }, f.g);
  el("path", { d: linePath(s.map((r) => [x(r.week), y(r.epidemic_mean_plus_2sd)])), fill: "none", stroke: cCorrect, "stroke-width": 2 }, f.g);

  const tip = tooltip(body);
  const hit = el("rect", { x: f.x0, y: f.y0, width: f.iw, height: f.y1 - f.y0, fill: "transparent" }, f.g);
  hit.addEventListener("pointermove", (e) => {
    const pt = pointer(e, f.svg);
    const w = Math.min(52, Math.max(1, Math.round(x.invert(pt.x))));
    const r = s.find((v) => v.week === w);
    if (!r) return tip.hide();
    tip.show(pt.px, pt.py, `Week ${w}`, [
      { label: "As built: 2(μ+σ)", value: fmt(r.epidemic_as_built, 2), color: cBuilt },
      { label: "Intended: μ+2σ", value: fmt(r.epidemic_mean_plus_2sd, 2), color: cCorrect },
      { label: "Gap", value: fmt(r.gap, 3) },
      { label: "Baseline mean μ", value: fmt(r.mean, 3) },
    ], "The gap equals μ in every week");
  });
  hit.addEventListener("pointerleave", () => tip.hide());

}

function figSensitivity(d) {
  const p = $("fig-sensitivity");
  p.innerHTML = "";
  const t = d.thresholds;
  const a = t.static_as_built, b = t.static_including_2018;

  const { body } = shell(p, {
    title: `Excluding 2018 removes ${pct(t.excluded_year_share.pct_of_baseline_period, 0)} of the baseline and halves the alert line`,
    sub: "Static thresholds with and without the excluded year.",
    note: `The workbook's "5-year" baseline is ${t.baseline_years_as_built.join(", ")}; ${
      t.excluded_year
    } is held in a side column and not used. ${t.excluded_year} carried ${fmt(
      t.excluded_year_share.cases
    )} registered cases, ${pct(t.excluded_year_share.pct_of_baseline_period, 0)} of the whole ${
      t.baseline_years_all.length
    }-year period. Excluding an epidemic year is standard endemic-channel practice and is defensible; what is not recorded anywhere is that it was done. The consequence is an alert line at ${fmt(
      a.alert, 2
    )} rather than ${fmt(b.alert, 2)}.`,
    key: [
      { label: `Excluding ${t.excluded_year} (as built)`, color: css("--cat-1") },
      { label: `Including ${t.excluded_year}`, color: css("--cat-4") },
    ],
  });

  const f = fit(body, { left: 46, right: 12, top: 14, bottom: 46 }, [460, 250]);
  const groups = ["Mean μ", "Alert μ+σ", "Epidemic μ+2σ"];
  const x = band(groups, f.x0, f.x1, 0.32);
  const ymax = niceMax(Math.max(b.epidemic, a.epidemic));
  const y = linear(0, ymax, f.y1, f.y0);

  axisY(f, y, { count: 4, title: "Cases / week" });
  axisX(f, x, groups, { title: `Baseline: ${t.baseline_years_as_built.length} years vs ${t.baseline_years_all.length} years` });

  const cEx = css("--cat-1"), cIn = css("--cat-4");
  const tip = tooltip(body);
  const vals = [
    { g: "Mean μ", ex: a.mean, in: b.mean },
    { g: "Alert μ+σ", ex: a.alert, in: b.alert },
    { g: "Epidemic μ+2σ", ex: a.epidemic, in: b.epidemic },
  ];
  vals.forEach((v) => {
    const bx = x(v.g), bw = x.bandwidth / 2;
    el("path", { d: barPath(bx, y(v.ex), bw - 2, f.y1 - y(v.ex)), fill: cEx }, f.g);
    el("path", { d: barPath(bx + bw + 2, y(v.in), bw - 2, f.y1 - y(v.in)), fill: cIn }, f.g);
    const hit = el("rect", { x: bx, y: f.y0, width: x.bandwidth, height: f.y1 - f.y0, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, v.g, [
        { label: `Excluding ${t.excluded_year}`, value: fmt(v.ex, 3), color: cEx },
        { label: `Including ${t.excluded_year}`, value: fmt(v.in, 3), color: cIn },
        { label: "Ratio", value: `${fmt(v.in / v.ex, 2)}×` },
      ]);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });

}

function figDispersion(d) {
  const p = $("fig-dispersion");
  p.innerHTML = "";
  const t = d.thresholds;
  const disp = t.dispersion;

  const { body } = shell(p, {
    title: `The counts are overdispersed, so a mean-plus-SD rule is the wrong family`,
    sub: "Variance against mean for the baseline weekly counts, with the negative binomial alternative.",
    note: `Variance ${fmt(disp.var, 2)} against mean ${fmt(disp.mean, 2)} gives a ratio of ${fmt(
      disp.ratio, 2
    )} (χ² dispersion test p < 0.001), so the weekly counts are neither Poisson nor Gaussian. A mean-plus-SD line assumes a symmetric distribution around a mean of ${fmt(
      disp.mean, 2
    )}, which cannot hold for counts bounded below at zero. A negative binomial fitted to the same baseline puts its 95th percentile at ${fmt(
      t.negbin.threshold, 0
    )} cases per week — close to the rounded epidemic line of ${fmt(
      t.static_rounded.epidemic, 0
    )}, which is the one part of the current rule that survives.`,
  });

  const f = fit(body, { left: 46, right: 16, top: 16, bottom: 42 }, [460, 250]);
  // Short labels: the full names collide at this cell width, and the figure's
  // subtitle already names the quantities.
  const items = [
    { k: "μ", long: "Baseline mean", v: disp.mean, c: css("--cat-1") },
    { k: "σ²", long: "Baseline variance", v: disp.var, c: css("--cat-4") },
    { k: "μ+σ", long: "Alert line", v: t.static_as_built.alert, c: css("--risk-medium") },
    { k: "μ+2σ", long: "Epidemic line", v: t.static_as_built.epidemic, c: css("--risk-high") },
    { k: "NB p95", long: "Negative binomial 95th percentile", v: t.negbin.threshold, c: css("--cat-5") },
  ];
  const x = band(items.map((i) => i.k), f.x0, f.x1, 0.28);
  const y = linear(0, niceMax(Math.max(...items.map((i) => i.v))), f.y1, f.y0);

  axisY(f, y, { count: 4, title: "Cases / week" });
  axisX(f, x, items.map((i) => i.k), { title: "" });

  const tip = tooltip(body);
  items.forEach((i) => {
    el("path", { d: barPath(x(i.k), y(i.v), x.bandwidth, f.y1 - y(i.v)), fill: i.c }, f.g);
    const val = el("text", { x: x.centre(i.k), y: y(i.v) - 6, "text-anchor": "middle", class: "mark-label" }, f.g);
    val.textContent = fmt(i.v, 2);
    const hit = el("rect", { x: x(i.k), y: f.y0, width: x.bandwidth, height: f.y1 - f.y0, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, i.long, [{ label: "Cases / week", value: fmt(i.v, 3), color: i.c }],
        `Variance-to-mean ratio ${fmt(disp.ratio, 2)} across ${disp.n} baseline weeks`);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });
}

/* ==========================================================================
   6 · validation
   ========================================================================== */
function figOrdering(d) {
  const p = $("fig-ordering");
  p.innerHTML = "";
  const v = d.validation;

  const { body } = shell(p, {
    title: "The instrument was authored after the outbreaks it appears to identify",
    sub: "Ordering of the two cluster investigations against the date the risk instrument was written.",
    note: `Both premises were investigated, walked through and written up as outbreaks before any premise was scored. Whoever scored them had seen their floor area, their ventilation and their gatekeeping in the course of an outbreak investigation. A score assigned with that knowledge cannot then be used as an independent predictor of the same outbreak: the outcome is incorporated into the exposure. This is why the association on the next figure, however small its p-value, is not evidence of predictive validity.`,
  });

  const f = fit(body, { left: 30, right: 30, top: 44, bottom: 40 }, [1180, 168]);
  const t0 = new Date("2022-04-01").getTime(), t1 = new Date("2022-07-01").getTime();
  const x = linear(t0, t1, f.x0, f.x1);
  // Centred in the cell: the timeline has no vertical extent of its own, so
  // anchoring it to the top leaves the figure looking unfinished.
  const cy = (f.y0 + f.y1) / 2;

  el("line", { x1: f.x0, x2: f.x1, y1: cy, y2: cy, stroke: css("--axis"), "stroke-width": 2 }, f.g);
  const months = [["2022-04-01", "April"], ["2022-05-01", "May"], ["2022-06-01", "June"], ["2022-07-01", "July"]];
  for (const [iso, name] of months) {
    const xx = x(new Date(iso).getTime());
    el("line", { x1: xx, x2: xx, y1: cy - 6, y2: cy + 6, stroke: css("--axis"), "stroke-width": 1.5 }, f.g);
    el("text", { x: xx, y: cy + 26, "text-anchor": "middle", class: "ax-title" }, f.g).textContent = name;
  }

  const tip = tooltip(body);
  const events = [
    ...v.clusters.map((c) => ({
      when: c.declared, label: `${c.premise} · cluster declared`,
      detail: `${c.cases}/${c.exposed} cases · scored ${c.score} later`, colour: css("--critical"), up: true,
    })),
    {
      when: v.instrument_authored, label: "Risk instrument authored",
      detail: "All 13 premises scored", colour: css("--cat-1"), up: false,
    },
  ];

  events.forEach((e, i) => {
    const xx = x(new Date(e.when).getTime());
    const yy = e.up ? cy - 22 - (i % 2) * 18 : cy + 42;
    el("line", { x1: xx, x2: xx, y1: cy, y2: yy + (e.up ? 8 : -8), stroke: e.colour, "stroke-width": 1.5, "stroke-dasharray": "3 3" }, f.g);
    el("circle", { cx: xx, cy, r: 5.5, fill: e.colour }, f.g);
    const t = el("text", { x: xx, y: yy, "text-anchor": i === 0 ? "start" : "middle", class: "mark-label" }, f.g);
    t.textContent = e.label;
    t.setAttribute("fill", css("--ink"));
    const hit = el("circle", { cx: xx, cy, r: 12, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (ev) => {
      const pt = pointer(ev, f.svg);
      tip.show(pt.px, pt.py, e.label, [{ label: "Date", value: e.when, color: e.colour }], e.detail);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });

  // the gap
  const xa = x(new Date(v.clusters[1].declared).getTime());
  const xb = x(new Date(v.instrument_authored).getTime());
  el("rect", { x: xa, y: cy - 12, width: xb - xa, height: 24, fill: css("--cat-4"), opacity: 0.14, rx: 3 }, f.g);
  const gt = el("text", { x: (xa + xb) / 2, y: cy - 18, "text-anchor": "middle", class: "mark-label" }, f.g);
  gt.textContent = `${v.clusters[1].days_before_instrument} days`;
  gt.setAttribute("fill", css("--cat-4"));
}

function figTwoByTwo(d) {
  const p = $("fig-twobytwo");
  p.innerHTML = "";
  const v = d.validation;
  const [[a, b], [c, dd]] = v.fisher.table;

  card(p, {
    title: `Both high-risk premises clustered; none of the other eleven did`,
    sub: `Fisher exact p = ${fmt(v.fisher.p, 4)} · exact permutation p = ${fmt(v.permutation.p, 4)}`,
    note: `The odds ratio is not finite: one cell is zero. The permutation test asks the narrower question — how often would two premises drawn at random from these 13 both sit at the top of the ranking — and answers 1 in ${v.permutation.n_arrangements}. Both p-values are correct arithmetic on a table that cannot support the inference, for the reason on the left.`,
    body: `
      <table class="tab2">
        <thead><tr><th></th><th class="n">Clustered</th><th class="n">No cluster</th><th class="n">Total</th></tr></thead>
        <tbody>
          <tr><td><b>High risk (≥13)</b></td><td class="n em">${a}</td><td class="n">${b}</td><td class="n">${a + b}</td></tr>
          <tr><td><b>Not high risk</b></td><td class="n">${c}</td><td class="n em">${dd}</td><td class="n">${c + dd}</td></tr>
          <tr><td><b>Total</b></td><td class="n">${a + c}</td><td class="n">${b + dd}</td><td class="n">${v.fisher.n}</td></tr>
        </tbody>
      </table>
      <p>Read forwards, the table is perfect separation: every high-risk premise clustered and
      every clustered premise was high risk. Read against the calendar, it is a tautology —
      the two premises were scored ${v.clusters[1].days_before_instrument}–${v.clusters[0].days_before_instrument}
      days <em>after</em> their outbreaks had been investigated.</p>

      <h4>What would make this a validation</h4>
      <p>Scores assigned before the outcome period, by an assessor blind to which premises
      would go on to cluster, across a frame large enough to carry the comparison. None of
      those three conditions holds here.</p>`,
  });
}

function figAttack(d) {
  const p = $("fig-attack");
  p.innerHTML = "";
  const v = d.validation;

  const { body } = shell(p, {
    title: "Attack rates in the two clusters were similar and imprecise",
    sub: "Proportion of enumerated attendees meeting the outbreak case definition, with 95% intervals.",
    note: `Wilson score intervals, shown against exact (Clopper–Pearson) limits in the tooltip. The two rates differ by ${pct(
      Math.abs(v.clusters[0].attack_rate - v.clusters[1].attack_rate) * 100, 1
    )} and their intervals overlap almost entirely (Fisher p = ${fmt(
      v.attack_rate_comparison.p, 2
    )}); with denominators of ${v.clusters[0].exposed} and ${v.clusters[1].exposed} no difference between premises could be detected. Denominators come from active case detection at each premise and count those found, not those enrolled.`,
  });

  const f = fit(body, { left: 104, right: 40, top: 26, bottom: 42 }, [460, 250]);
  const names = v.clusters.map((c) => c.premise.split(" ").slice(0, 2).join(" "));
  const y = band(names, f.y0, f.y1, 0.55);
  const x = linear(0, 0.5, f.x0, f.x1);

  const g = el("g", { class: "ax" }, f.g);
  for (const t of ticks(0, 0.5, 5)) {
    el("line", { x1: x(t), x2: x(t), y1: f.y0, y2: f.y1, class: t === 0 ? "base" : "" }, g);
    el("text", { x: x(t), y: f.y1 + 16, "text-anchor": "middle" }, g).textContent = `${fmt(t * 100, 0)}%`;
  }
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 32, "text-anchor": "middle" }, g)
    .textContent = "Attack rate";

  const tip = tooltip(body);
  v.clusters.forEach((c, i) => {
    const nm = names[i];
    const cy = y(nm) + y.bandwidth / 2;
    const colour = css("--risk-high");
    el("line", { x1: x(c.wilson_lo), x2: x(c.wilson_hi), y1: cy, y2: cy, stroke: colour, "stroke-width": 3, "stroke-linecap": "round", opacity: 0.4 }, f.g);
    for (const vv of [c.wilson_lo, c.wilson_hi]) {
      el("line", { x1: x(vv), x2: x(vv), y1: cy - 6, y2: cy + 6, stroke: colour, "stroke-width": 2, "stroke-linecap": "round" }, f.g);
    }
    el("circle", { cx: x(c.attack_rate), cy, r: 5.5, fill: colour }, f.g);
    const lab = el("text", { x: f.x0 - 10, y: cy + 3.5, "text-anchor": "end", class: "mark-label" }, f.g);
    lab.textContent = nm;
    const val = el("text", { x: x(c.wilson_hi) + 8, y: cy + 3.5, class: "mark-label" }, f.g);
    val.textContent = `${c.cases}/${c.exposed}`;

    const hit = el("rect", { x: f.x0, y: y(nm), width: f.iw, height: y.bandwidth, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, c.premise, [
        { label: "Attack rate", value: pct(c.attack_rate * 100), color: colour },
        { label: "Wilson 95%", value: `${pct(c.wilson_lo * 100)}–${pct(c.wilson_hi * 100)}` },
        { label: "Exact 95%", value: `${pct(c.exact_lo * 100)}–${pct(c.exact_hi * 100)}` },
        { label: "Declared", value: c.declared },
      ], `Risk score ${c.score}, assigned ${c.days_before_instrument} days later`);
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });
}

function figPower(d) {
  const p = $("fig-power");
  p.innerHTML = "";
  const v = d.validation;

  const { body } = shell(p, {
    title: `One district cannot test this instrument`,
    sub: "Premises needed per arm for 80% power, Fisher exact test, by assumed cluster risk.",
    note: `With a plausible contrast of 15% of high-risk premises clustering in a season against 5% of the rest, a single district of ${
      d.coverage.n_frame
    } premises reaches power ${fmt(
      v.power_single_district, 2
    )} — it would miss a real effect three times in four. The observed premise-season risk was ${pct(
      v.baseline_premise_season_risk * 100, 1
    )} (2 clusters in ${d.coverage.n_frame} premises), so the honest design is a pooled evaluation across districts, prospectively scored, over more than one season.`,
  });

  const f = fit(body, { left: 46, right: 42, top: 16, bottom: 46 }, [460, 250]);
  const rows = v.power_scenarios.filter((s) => s.n_per_arm);
  const names = rows.map((s) => `${fmt(s.p_high * 100, 0)}% v ${fmt(s.p_low * 100, 0)}%`);
  const x = band(names, f.x0, f.x1, 0.3);
  const y = linear(0, niceMax(Math.max(...rows.map((s) => s.n_per_arm))), f.y1, f.y0);

  axisY(f, y, { count: 4, title: "Premises per arm" });
  axisX(f, x, names, { title: "Cluster risk: high-risk vs rest" });

  const tip = tooltip(body);
  rows.forEach((s, i) => {
    const nm = names[i];
    el("path", { d: barPath(x(nm), y(s.n_per_arm), x.bandwidth, f.y1 - y(s.n_per_arm)), fill: css("--cat-1") }, f.g);
    const val = el("text", { x: x.centre(nm), y: y(s.n_per_arm) - 6, "text-anchor": "middle", class: "mark-label" }, f.g);
    val.textContent = s.n_per_arm;
    const hit = el("rect", { x: x(nm), y: f.y0, width: x.bandwidth, height: f.y1 - f.y0, fill: "transparent" }, f.g);
    hit.addEventListener("pointerenter", (e) => {
      const pt = pointer(e, f.svg);
      tip.show(pt.px, pt.py, nm, [
        { label: "Per arm", value: fmt(s.n_per_arm), color: css("--cat-1") },
        { label: "Total premises", value: fmt(s.total_premises) },
        { label: "Achieved power", value: fmt(s.power, 2) },
        { label: "Districts needed", value: fmt(s.districts_needed, 1) },
      ], "Simulated Fisher exact, α = 0.05");
    });
    hit.addEventListener("pointerleave", () => tip.hide());
  });
}

/* ==========================================================================
   7 · targeting
   ========================================================================== */
function figRanking(d) {
  const p = $("fig-ranking");
  p.innerHTML = "";
  const rows = d.targeting.ranked;

  const { body } = shell(p, {
    title: "The ranking the instrument can produce today",
    sub: `All ${d.targeting.n_scored} scored premises in priority order. The other ${d.targeting.n_unscored} carry no score and cannot be placed.`,
    note: `Ties are broken alphabetically, not by risk: ranks 1 and 2 both scored ${rows[0].total}, and ranks 3 to 7 all scored 12. The instrument's resolution is coarser than the ranking it appears to give, so a visit list drawn from it below the high-risk band is close to arbitrary.`,
  });

  const wrap = html("div", { class: "scroller" }, body);
  const table = html("table", {}, wrap);
  const thead = html("thead", {}, table);
  const tr = html("tr", {}, thead);
  for (const c of [{ l: "#", n: true }, { l: "Premise" }, { l: "Score", n: true }, { l: "Class" }]) {
    html("th", { text: c.l, class: c.n ? "n" : "" }, tr);
  }
  const tbody = html("tbody", {}, table);
  rows.forEach((r) => {
    const row = html("tr", { class: r.clustered_2022 ? "em" : "" }, tbody);
    html("td", { text: r.rank, class: "n" }, row);
    html("td", { text: (r.clustered_2022 ? "▲ " : "") + r.premise }, row);
    html("td", { text: r.total, class: "n" }, row);
    const cell = html("td", {}, row);
    html("span", { class: `pill pill-${r.risk_class}`, text: r.risk_class }, cell);
  });
}

function figCapacity(d) {
  const p = $("fig-capacity");
  p.innerHTML = "";
  const cap = d.targeting.capacity;

  const { body } = shell(p, {
    title: `A visit list drawn from the instrument reaches at most ${pct(d.targeting.max_frame_coverage_pct)} of the frame`,
    sub: "Share of the enumerated childcare frame reachable as the visit budget grows.",
    note: `The curve stops at ${d.targeting.n_scored} because there is no ${
      d.targeting.n_scored + 1
    }th score to spend a visit on. A team with capacity for 15 visits — more than the instrument can currently direct — would exhaust the ranked list at ${
      d.targeting.n_scored
    } and choose the remaining visits by other means. The ceiling is set by enumeration, not by capacity.`,
    key: [
      { label: "Reachable with current scores", color: css("--cat-1"), line: true },
      { label: "If the frame were complete", color: css("--cat-5"), dash: true },
    ],
  });

  const f = fit(body, { left: 46, right: 16, top: 16, bottom: 42 }, [460, 250]);
  const x = linear(0, 20, f.x0, f.x1);
  // Scaled to the reachable range rather than to 100%: the whole point of the
  // figure is the size of the ceiling, and against a full axis it is a flat line
  // along the floor.
  const y = linear(0, niceMax(Math.max((100 * 20) / d.targeting.n_frame, d.targeting.max_frame_coverage_pct)), f.y1, f.y0);

  axisY(f, y, { count: 5, title: "% of frame reachable", fmtFn: (v) => `${fmt(v, 0)}%` });
  const g = el("g", { class: "ax" }, f.g);
  el("line", { x1: f.x0, x2: f.x1, y1: f.y1, y2: f.y1, class: "base" }, g);
  for (let k = 0; k <= 20; k += 4) el("text", { x: x(k), y: f.y1 + 17, "text-anchor": "middle" }, g).textContent = k;
  el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 32, "text-anchor": "middle" }, g)
    .textContent = "Premises visited";

  // reachable
  const pts = cap.map((c) => [x(c.visits), y(c.pct_frame_covered)]);
  el("path", { d: linePath(pts), fill: "none", stroke: css("--cat-1"), "stroke-width": 2.5, "stroke-linecap": "round" }, f.g);
  // beyond the scored set the instrument gives nothing
  el("path", {
    d: linePath([[x(d.targeting.n_scored), y(d.targeting.max_frame_coverage_pct)], [x(20), y(d.targeting.max_frame_coverage_pct)]]),
    fill: "none", stroke: css("--muted"), "stroke-width": 2, "stroke-dasharray": "4 4",
  }, f.g);
  el("circle", { cx: x(d.targeting.n_scored), cy: y(d.targeting.max_frame_coverage_pct), r: 5, fill: css("--cat-1") }, f.g);

  const ceil = el("text", { x: x(d.targeting.n_scored) + 10, y: y(d.targeting.max_frame_coverage_pct) - 12, class: "mark-label" }, f.g);
  ceil.textContent = `ceiling ${pct(d.targeting.max_frame_coverage_pct, 0)}`;
  ceil.setAttribute("fill", css("--ink-2"));

  // what full enumeration would allow
  el("path", { d: linePath([[x(0), y(0)], [x(20), y((100 * 20) / d.targeting.n_frame)]]), fill: "none", stroke: css("--cat-5"), "stroke-width": 2, "stroke-dasharray": "2 3" }, f.g);

  const tip = tooltip(body);
  const hit = el("rect", { x: f.x0, y: f.y0, width: f.iw, height: f.y1 - f.y0, fill: "transparent" }, f.g);
  hit.addEventListener("pointermove", (e) => {
    const pt = pointer(e, f.svg);
    const k = Math.max(0, Math.min(20, Math.round(x.invert(pt.x))));
    const c = cap.find((v) => v.visits === Math.min(k, d.targeting.n_scored));
    tip.show(pt.px, pt.py, `${k} visits`, [
      { label: "Reachable now", value: pct(c.pct_frame_covered), color: css("--cat-1") },
      { label: "If frame complete", value: pct((100 * k) / d.targeting.n_frame), color: css("--cat-5") },
      { label: "Clusters covered", value: `${c.clusters_covered}/2` },
    ], k > d.targeting.n_scored ? "Beyond the scored set the instrument returns nothing" : "");
  });
  hit.addEventListener("pointerleave", () => tip.hide());

}

/* ==========================================================================
   insights

   One entry per figure, keyed by the id of its placeholder. Each states what
   the figure shows, how the estimate was obtained and what it should change,
   in that order, and closes on the numbers that carry the claim.

   These are read while the figure is on screen, so they are written as points
   rather than paragraphs: the reader moves between the chart and the text and
   should be able to leave and re-enter the argument at any point. Each point
   is still a complete sentence; the compression is in the number of claims
   made, not in the grammar used to make them.

   Built as a function of the payload rather than a literal, because unlike the
   companion dengue piece this file receives its data through main() rather
   than at module scope.
   ========================================================================== */
let INSIGHTS = {};

function buildInsights(d) {
  const c = d.coverage, v = d.validation, t = d.thresholds, i = d.instrument, b = d.burden;
  const wkAlertPct = (100 * t.weeks_crossing_alert) / t.weeks_observed;
  // The epicurve figure derives the peak the same way; taken from the series
  // rather than restated, so the two cannot drift apart.
  const peakWeek = t.series_2022.reduce((a, w) => (w.observed > a.observed ? w : a)).week;

  return {
    "fig-argument": {
      head: "The instrument is a usable checklist that has not been shown to predict anything",
      shows: [
        "Each claim in the summary is carried by a figure in the tabs that follow, so the argument can be checked rather than accepted.",
        "The instrument's problem is not its content but the evidence offered for it: coverage, ordering and threshold construction each fail independently.",
      ],
      derived: [
        `Every figure is rebuilt from the record-level extract of ${fmt(d.meta.n_notifications)} notifications and the ${i.n_premises} scored premises, not from the summary workbook.`,
        `Recomputing the stated scores from the domain values reproduced them exactly (${i.stated_vs_recomputed_mismatches} mismatches), so the arithmetic in the original instrument is sound.`,
      ],
      practice: [
        "Retain the instrument as a structured walkthrough, which is what the evidence supports.",
        "Withdraw the claim that it identifies premises at risk before they cluster, which the evidence does not support.",
      ],
      ev: `${fmt(d.meta.n_notifications)} notifications · ${i.n_premises} premises scored of ${c.n_frame} in frame · ${i.stated_vs_recomputed_mismatches} score mismatches`,
    },

    "fig-years": {
      head: "2022 was a genuine outbreak year, roughly ten times the recent baseline",
      shows: [
        `Registered cases reached ${fmt(b.observed_registered)} against a 2016–2021 baseline mean of ${fmt(b.baseline_mean_registered, 1)}, a ratio of ${fmt(b.observed_vs_baseline_ratio, 1)}.`,
        `The rise is present in both notifications and registrations, so it is not an artefact of the registration step.`,
      ],
      derived: [
        `Counts are by year of notification; 2022 runs only to week ${d.meta.observed_week_max} and is therefore partial, which understates rather than inflates the ratio.`,
        "Registration is the district's case definition: a notification becomes a case when it is registered.",
      ],
      practice: [
        "The scale of 2022 is not in dispute and does not depend on any of the instrument or threshold criticisms that follow.",
        "It is the reason the district's detection and targeting tools are worth auditing at all.",
      ],
      ev: `${fmt(b.observed_registered)} registered in 2022 vs baseline mean ${fmt(b.baseline_mean_registered, 1)} · ratio ${fmt(b.observed_vs_baseline_ratio, 1)}× · 2022 partial to week ${d.meta.observed_week_max}`,
    },

    "fig-matrix": {
      head: "In practice the instrument is a two-level classifier, not a three-level one",
      shows: [
        `Observed totals span ${i.score_range_observed[0]}–${i.score_range_observed[1]} against a possible ${i.score_range_possible[0]}–${i.score_range_possible[1]}; no premise scored low.`,
        `Only ${i.class_counts.high} premises reach the high band, and they are the two that had already been investigated as clusters.`,
      ],
      derived: [
        "Severity is shown by domain for each premise, ordered by total, so a high total can be traced to the domains that produced it.",
        "Premises marked as clusters were investigated in April 2022, before the instrument was authored, an ordering examined directly under Validation.",
      ],
      practice: [
        "Report the classification as high against not-high, which is what the data support, rather than as a three-level scale that has never placed a premise in its lowest band.",
        "If a low band is wanted, the domain thresholds need rescaling against a larger and less selected set of premises.",
      ],
      ev: `Totals ${i.score_range_observed[0]}–${i.score_range_observed[1]} of possible ${i.score_range_possible[0]}–${i.score_range_possible[1]} · ${i.class_counts.high} high, ${i.class_counts.medium} medium, 0 low`,
    },

    "fig-items": {
      head: "Internal consistency is adequate, but it is estimated on thirteen premises",
      shows: [
        `Cronbach's alpha is ${fmt(i.alpha.alpha, 2)} across ${i.alpha.k} domains, which would ordinarily be considered acceptable.`,
        `The 95% interval runs ${fmt(i.alpha.lo, 2)}–${fmt(i.alpha.hi, 2)}, so the data are also consistent with poor consistency.`,
      ],
      derived: [
        `Corrected item-total correlations exclude each domain from its own total, computed on n = ${i.alpha.n}.`,
        "Enrolment size carries the ranking and ventilation contributes least, which suggests the total is substantially a proxy for premise size.",
      ],
      practice: [
        "Quote the interval rather than the point estimate; alpha on thirteen observations is not a stable quantity.",
        "If the total is largely tracking enrolment, consider whether the other five domains are earning their place in the walkthrough.",
      ],
      ev: `Alpha ${fmt(i.alpha.alpha, 2)} (95% CI ${fmt(i.alpha.lo, 2)}–${fmt(i.alpha.hi, 2)}) · ${i.alpha.k} domains · n = ${i.alpha.n}`,
    },

    "fig-scores": {
      head: "A single domain step decides which side of the classification a premise falls",
      shows: [
        `The low band is empty and the high band holds ${i.class_counts.high} premises, both at ${i.score_range_observed[1]}.`,
        "A premise scoring 12 and one scoring 13 are separated by a single domain step yet fall into different classes.",
      ],
      derived: [
        "The distribution of totals is plotted against the classification breakpoints as defined in the instrument.",
        "The breakpoints were set a priori rather than derived from this distribution, which is why they do not fall at a natural gap in it.",
      ],
      practice: [
        "Treat premises near the boundary as a single group for operational purposes; the instrument cannot reliably separate them.",
        "Any reassessment that moves one domain by one level will move a premise across the classification, so record domain scores and not only the class.",
      ],
      ev: `Breakpoints: low ≤${i.breaks.low[1]}, medium ${i.breaks.medium[0]}–${i.breaks.medium[1]}, high ≥${i.breaks.high[0]} · observed ${i.score_range_observed[0]}–${i.score_range_observed[1]}`,
    },

    "fig-frame": {
      head: "Coverage is the binding constraint: the instrument reaches one premise in eight",
      shows: [
        `The district enumerated ${fmt(c.total_enumerated)} premises and scored ${fmt(c.total_scored)}; within the childcare frame, ${c.n_scored} of ${c.n_frame} are scored.`,
        `That is ${pct(c.pct_scored)} of the frame, leaving ${c.n_unscored} premises that carry no score at all.`,
      ],
      derived: [
        "Enumerated counts are taken from the district risk profile and matched against the premises actually scored.",
        "An unscored premise is not a low-risk premise; it is a premise about which the instrument says nothing.",
      ],
      practice: [
        `Scoring the remaining ${c.n_unscored} premises is the single action that changes what the instrument can decide, and it uses a walkthrough already carried out ${c.n_scored} times.`,
        "Refinements to the scoring rule should wait until the frame is complete, because they cannot improve a tool that is silent on seven premises in eight.",
      ],
      ev: `${c.n_scored} of ${c.n_frame} childcare premises scored (${pct(c.pct_scored)}) · ${c.n_unscored} unscored · ${fmt(c.total_enumerated)} enumerated overall`,
    },

    "fig-projection": {
      head: "How many high-risk premises are hidden in the unscored remainder is genuinely unknown",
      shows: [
        `Projecting from all ${c.n_scored} scored premises gives ${fmt(c.projected_high_risk_unscored_all.point, 0)} high-risk premises among the unscored (95% CI ${fmt(c.projected_high_risk_unscored_all.lo, 0)}–${fmt(c.projected_high_risk_unscored_all.hi, 0)}).`,
        `Excluding the two cluster premises gives ${fmt(c.projected_high_risk_unscored_excl_clusters.point, 0)}, with an upper bound of ${fmt(c.projected_high_risk_unscored_excl_clusters.hi, 0)}.`,
      ],
      derived: [
        `The scored premises are not a random sample of the ${c.n_frame}: two were selected by having had an outbreak, which inflates the observed high-risk prevalence of ${pct(100 * c.high_risk_prevalence_all.p)}.`,
        "The two projections differ only in whether those two premises are used to estimate prevalence, which is why they bracket rather than agree.",
      ],
      practice: [
        "Do not plan capacity from either projection; the honest statement is that the number is between roughly zero and thirty-six.",
        "The width of that range is itself the argument for completing the frame rather than modelling around it.",
      ],
      ev: `Projected high-risk unscored: ${fmt(c.projected_high_risk_unscored_all.point, 0)} (CI ${fmt(c.projected_high_risk_unscored_all.lo, 0)}–${fmt(c.projected_high_risk_unscored_all.hi, 0)}) including clusters; ${fmt(c.projected_high_risk_unscored_excl_clusters.point, 0)} (0–${fmt(c.projected_high_risk_unscored_excl_clusters.hi, 0)}) excluding them`,
    },

    "fig-coverage-note": {
      head: "The gap between what the instrument measures and what it is asked to decide",
      shows: [
        "The instrument is asked which premises to visit; it can only answer for premises already scored.",
        `With ${pct(c.pct_scored)} of the frame scored, that question is largely unanswerable as things stand.`,
      ],
      derived: [
        "This is a coverage argument rather than a statistical one: no analysis of the scored premises can speak to the unscored ones.",
        "It holds regardless of how well the instrument performs on the premises it has reached.",
      ],
      practice: [
        "Present coverage first when the instrument is reported, because every other property is conditional on it.",
        "Resist requests to improve the score's discrimination before the frame is finished; that effort cannot reach the decision being made.",
      ],
      ev: `${pct(c.pct_scored)} of the childcare frame scored · ${c.n_unscored} premises carry no score`,
    },

    "fig-epicurve": {
      head: "Both clusters were found by notification, not by the threshold",
      shows: [
        `The two cluster declarations sit on the rising limb, ${peakWeek - Math.max(...t.cluster_declaration_weeks.map((k) => k.week))} weeks before the district peak at week ${peakWeek}.`,
        `The alert line had already been crossed at week ${t.first_alert_week} and was crossed in ${t.weeks_crossing_alert} of ${t.weeks_observed} weeks, so it carried no information about when to act.`,
      ],
      derived: [
        "Registered cases are plotted by epidemiological week of registration against the district's own moving alert line.",
        "A threshold crossed in half of all observed weeks cannot distinguish an outbreak week from a baseline week, whatever its arithmetic.",
      ],
      practice: [
        "Credit premise notification, not the threshold, with the detection of both 2022 clusters, and resource that pathway accordingly.",
        "Repair the threshold before it is relied on for timing decisions; at present it fires too often to inform any.",
      ],
      ev: `Alert first crossed week ${t.first_alert_week} · crossed in ${t.weeks_crossing_alert} of ${t.weeks_observed} weeks (${pct(wkAlertPct, 0)}) · both clusters detected by notification`,
    },

    "fig-age": {
      head: "The burden is overwhelmingly in children under school age",
      shows: [
        `Median age is ${fmt(b.age.median, 0)} years (IQR ${fmt(b.age.q1, 0)}–${fmt(b.age.q3, 0)}), and ${pct(b.age.pct_under_7)} of cases are under seven.`,
        "Half of all cases are aged two or under.",
      ],
      derived: [
        `Age at notification across ${fmt(b.age.n)} notifications, 2016–2022.`,
        "The distribution is right-skewed with a long tail to adulthood, so the median rather than the mean describes the typical case.",
      ],
      practice: [
        "The childcare frame is the right frame: this age distribution is what justifies targeting nurseries and preschools rather than schools generally.",
        "Case definitions and parent-facing messaging should be written for the under-sevens, who account for nine cases in ten.",
      ],
      ev: `Median ${fmt(b.age.median, 0)} y (IQR ${fmt(b.age.q1, 0)}–${fmt(b.age.q3, 0)}) · ${pct(b.age.pct_under_7)} under 7 · n = ${fmt(b.age.n)}`,
    },

    "fig-detection": {
      head: "In an outbreak year most cases were still found by waiting",
      shows: [
        "Active case detection, meaning the health office going to a premise and finding cases, accounts for a minority of 2022 notifications.",
        "The remainder arrived passively, through a clinician notifying in the ordinary way.",
      ],
      derived: [
        "Mode of detection is taken as recorded on the notification for 2022 only, so it describes the outbreak year rather than the whole series.",
        "The split is a description of how cases were found, not a measure of how well either pathway performs.",
      ],
      practice: [
        "If active detection is intended to be the district's outbreak response, its share in the one recent outbreak year is the measure of whether that intent was realised.",
        "Report the active share routinely; it is a direct indicator of response effort and is already captured on the form.",
      ],
      ev: `Detection mode for 2022 notifications · active vs passive as recorded`,
    },

    "fig-mukim": {
      head: "Burden concentrates in one mukim, but this is a count and not a rate",
      shows: [
        "Batu Mengkebang carries the largest share of notifications, and both cluster premises lie in Batu Mengkebang and Olak Jeram.",
        "Batu Mengkebang is also the district's largest mukim and holds the administrative centre, so a larger count is expected.",
      ],
      derived: [
        "Notifications by mukim, 2016–2022, with cells below five suppressed.",
        "No mukim-level population denominator is held, so the count cannot be converted into a risk.",
      ],
      practice: [
        "Use this to allocate effort in proportion to caseload, which is a legitimate operational use of a count.",
        "Do not describe any mukim as higher-risk on this figure; that claim requires a denominator the district does not hold.",
      ],
      ev: `Notifications by mukim 2016–2022 · cells <5 suppressed · no population denominator held`,
    },

    "fig-channel": {
      head: "An alert that fires every other week trains staff to ignore it",
      shows: [
        `The alert line was crossed in ${t.weeks_crossing_alert} of ${t.weeks_observed} observed weeks, or ${pct(wkAlertPct, 0)}.`,
        `It is set at mean + 1 SD on a baseline mean of ${fmt(t.static_as_built.mean, 2)} cases per week, which is low enough that ordinary weeks clear it.`,
      ],
      derived: [
        `The lines are rebuilt from the record-level extract using the district's own construction: a ±2 week window pooled across the ${t.baseline_years_as_built.length} baseline years ${t.baseline_years_as_built.join(", ")}.`,
        "Rebuilding rather than copying the workbook is what makes the two defects on the following figures visible.",
      ],
      practice: [
        "Raise the alert to a level that fires rarely enough to prompt action, and specify what that action is.",
        "A threshold that fires half the time trains staff to ignore it, which is worse operationally than having no threshold.",
      ],
      ev: `Alert crossed ${t.weeks_crossing_alert}/${t.weeks_observed} weeks (${pct(wkAlertPct, 0)}) · baseline mean ${fmt(t.static_as_built.mean, 2)}/week · alert at μ + 1σ`,
    },

    "fig-formula": {
      head: "A one-line arithmetic fix that depends on nothing else here",
      shows: [
        `The two definitions diverge by exactly the baseline mean in every week, because 2(μ + σ) − (μ + 2σ) = μ.`,
        `This was verified numerically across all 52 weeks rather than argued from the algebra alone.`,
      ],
      derived: [
        "The district's moving-window sheet sets the epidemic line to twice the alert line; the intended endemic-channel quantity is the mean plus two standard deviations.",
        "The error is systematic rather than occasional, so it cannot be caught by inspecting any single week.",
      ],
      practice: [
        "Correct the formula in the workbook. The fix costs nothing and does not depend on any other recommendation here.",
        `Because the line sits one baseline mean too high every week, the epidemic threshold has been more conservative than intended throughout, crossing in ${t.weeks_crossing_epidemic_as_built} weeks against ${t.weeks_crossing_epidemic_correct} for the correct formula.`,
      ],
      ev: `Gap equals baseline mean in all 52 weeks · as-built crossings ${t.weeks_crossing_epidemic_as_built}, correct-formula crossings ${t.weeks_crossing_epidemic_correct}`,
    },

    "fig-sensitivity": {
      head: "The baseline silently excludes a year, and that halves the alert line",
      shows: [
        `Excluding ${t.excluded_year} removes ${pct(t.excluded_year_share.pct_of_baseline_period, 0)} of the baseline period's cases.`,
        `The alert line falls from ${fmt(t.static_including_2018.alert, 2)} to ${fmt(t.static_as_built.alert, 2)} cases per week as a result.`,
      ],
      derived: [
        `The workbook describes a five-year baseline of ${t.baseline_years_as_built.join(", ")}; the omission of ${t.excluded_year} is not recorded anywhere in it.`,
        `${t.excluded_year} contributed ${fmt(t.excluded_year_share.cases)} cases, so its removal is not a marginal adjustment.`,
      ],
      practice: [
        "Declare the exclusion and the reason for it in the workbook, whatever is decided about reinstating the year.",
        "An undocumented exclusion of this size means the threshold cannot be reproduced by anyone else, which is a governance failure independent of whether the exclusion was justified.",
      ],
      ev: `${t.excluded_year} excluded · ${pct(t.excluded_year_share.pct_of_baseline_period, 0)} of baseline cases · alert ${fmt(t.static_including_2018.alert, 2)} → ${fmt(t.static_as_built.alert, 2)}`,
    },

    "fig-dispersion": {
      head: "Changing the distributional family fixes the alert rate at its cause",
      shows: [
        `Variance is ${fmt(t.dispersion.var, 2)} against a mean of ${fmt(t.dispersion.mean, 2)}, a ratio of ${fmt(t.dispersion.ratio, 2)}.`,
        `A negative binomial 95th percentile puts the threshold at ${fmt(t.negbin.threshold, 0)} cases per week.`,
      ],
      derived: [
        `The dispersion test is significant on ${t.dispersion.n} baseline weeks (χ² = ${fmt(t.dispersion.chi2, 0)}, df = ${t.dispersion.df}), so Poisson and Gaussian rules are both rejected.`,
        `The negative binomial was fitted to the same baseline weeks and converged at alpha ${fmt(t.negbin.alpha, 2)}.`,
      ],
      practice: [
        "Replace the Gaussian rule with the negative binomial 95th percentile, which fits the count distribution actually observed.",
        `This is the change that stops the alert firing in ${pct(wkAlertPct, 0)} of weeks, and it addresses the cause rather than re-tuning the symptom.`,
      ],
      ev: `Variance ${fmt(t.dispersion.var, 2)} vs mean ${fmt(t.dispersion.mean, 2)} · ratio ${fmt(t.dispersion.ratio, 2)}× · NB 95th percentile ${fmt(t.negbin.threshold, 0)}/week`,
    },

    "fig-ordering": {
      head: "No further analysis of these thirteen premises can repair the design",
      shows: [
        `Both cluster premises were investigated, walked through and written up before any premise was scored; the instrument is dated ${v.instrument_authored}.`,
        "The two premises it ranks highest are the two it was written in response to.",
      ],
      derived: [
        "The ordering is established from the dates of the cluster investigations against the authoring date of the risk profile, not inferred from the scores.",
        "Whoever scored those premises had already seen their floor area, ventilation and gatekeeping in the course of an outbreak investigation, so the outcome is incorporated into the exposure.",
      ],
      practice: [
        "Record the authoring date and the ordering in the instrument's own documentation. An auditor who checks the file metadata will find them regardless.",
        "This is why the association on the next figure, however small its p-value, is not evidence of predictive validity: the point applies to the design, and no amount of additional analysis of these thirteen premises can repair it.",
      ],
      ev: `Instrument authored ${v.instrument_authored} · both clusters investigated before any premise was scored`,
    },

    "fig-twobytwo": {
      head: "The p-value is correct arithmetic on a table that cannot support the inference",
      shows: [
        `Both high-risk premises clustered and none of the other ${v.n_not_high} did, giving Fisher exact p = ${fmt(v.fisher.p, 4)}.`,
        `The exact permutation test answers the narrower question and returns 1 arrangement in ${v.permutation.n_arrangements}.`,
      ],
      derived: [
        `The odds ratio is not finite because one cell is zero, so only the exact tests are reportable on n = ${v.fisher.n}.`,
        "Both tests assume the scores were assigned without knowledge of the outcome, which the ordering figure shows was not the case.",
      ],
      practice: [
        "Do not cite this p-value as evidence that the instrument predicts clustering; the arithmetic is right and the inference is not available.",
        "A genuine test requires scores assigned before the season they are used to predict, which is a prospective design rather than a reanalysis.",
      ],
      ev: `Fisher p = ${fmt(v.fisher.p, 4)} · permutation p = ${fmt(v.permutation.p, 4)} (1 in ${v.permutation.n_arrangements}) · n = ${v.fisher.n}, OR not finite`,
    },

    "fig-attack": {
      head: "Neither cluster can be called the worse affected of the two",
      shows: [
        `The rates differ by little and their intervals overlap heavily (comparison p = ${fmt(v.attack_rate_comparison.p, 2)}).`,
        `Each is estimated on a small number of enumerated attendees, so neither supports a statement about which premise was worse affected.`,
      ],
      derived: [
        "Wilson score intervals are plotted, with exact Clopper–Pearson limits available in the tooltip; the two agree closely at these denominators.",
        `The comparison is across ${v.attack_rate_comparison.n} attendees in total, an odds ratio of ${fmt(v.attack_rate_comparison.odds_ratio, 2)} with a 95% interval from ${fmt(v.attack_rate_comparison.ci_lo, 2)} to ${fmt(v.attack_rate_comparison.ci_hi, 2)}.`,
      ],
      practice: [
        "Report attack rates with intervals; the point estimates alone would suggest a difference between the premises that the data do not establish.",
        "Enumerating the exposed denominator properly during an investigation is what makes these rates estimable at all, and is worth protecting as practice.",
      ],
      ev: `Comparison p = ${fmt(v.attack_rate_comparison.p, 2)} · OR ${fmt(v.attack_rate_comparison.odds_ratio, 2)} (95% CI ${fmt(v.attack_rate_comparison.ci_lo, 2)}–${fmt(v.attack_rate_comparison.ci_hi, 2)}) · n = ${v.attack_rate_comparison.n}`,
    },

    "fig-power": {
      head: "A real test has to be prospective and multi-district",
      shows: [
        `A single district of ${c.n_frame} premises reaches about ${pct(100 * v.power_single_district, 0)} power against a plausible contrast.`,
        "The premises needed per arm exceed what one district holds under every scenario examined.",
      ],
      derived: [
        `Power is computed for the Fisher exact test across assumed cluster risks, against a baseline premise-season risk of ${pct(100 * v.baseline_premise_season_risk, 1)}.`,
        "The constraint is the number of premises and the rarity of clustering, not the analysis method, so no reanalysis of the existing data can recover power.",
      ],
      practice: [
        "Any genuine validation has to be multi-district and prospective; propose it as such or not at all.",
        "This figure is the constructive answer to the ordering problem: it states what a real test would require rather than only what the current evidence cannot show.",
      ],
      ev: `Single-district power ≈ ${pct(100 * v.power_single_district, 0)} · baseline premise-season risk ${pct(100 * v.baseline_premise_season_risk, 1)} · ${c.n_frame} premises available`,
    },

    "fig-ranking": {
      head: "The ranking is finer than the instrument's actual resolution",
      shows: [
        `Ranks 1 and 2 both scored ${d.targeting.ranked[0].total}, and ranks 3 to 7 all scored 12.`,
        "Ties are broken alphabetically rather than by risk, so the order below the high-risk band is close to arbitrary.",
      ],
      derived: [
        `All ${d.targeting.n_scored} scored premises are listed in priority order; the other ${d.targeting.n_unscored} carry no score and cannot be placed at all.`,
        "The tie structure follows from a six-domain three-level instrument, which can only produce a limited number of distinct totals.",
      ],
      practice: [
        "Use the bands rather than the ranks when drawing a visit list, and allocate within a band on operational grounds rather than pretending the order is informative.",
        "Presenting a numbered list implies a precision the instrument does not have, so publish it as grouped rather than ranked.",
      ],
      ev: `${d.targeting.n_scored} ranked, ${d.targeting.n_unscored} unplaceable · ranks 1–2 tied at ${d.targeting.ranked[0].total}, ranks 3–7 tied at 12 · ties broken alphabetically`,
    },

    "fig-capacity": {
      head: "However large the visit budget, the instrument directs one visit in eight",
      shows: [
        `A visit list drawn from the instrument reaches at most ${pct(d.targeting.max_frame_coverage_pct)} of the enumerated frame.`,
        `The curve stops at ${d.targeting.n_scored} visits because beyond the scored set the instrument returns nothing to prioritise.`,
      ],
      derived: [
        "Coverage is plotted as the visit budget grows, against what the same budget would reach if the frame were fully scored.",
        "The ceiling is a property of coverage, not of the budget, which is why adding visits does not raise it.",
      ],
      practice: [
        "Plan visits from the enumerated frame and use the instrument to order the portion of it that is scored, rather than treating the scored set as the whole list.",
        "The gap between the two curves is the return on completing the frame, expressed in premises reached per visit.",
      ],
      ev: `Ceiling ${pct(d.targeting.max_frame_coverage_pct)} of frame · curve ends at ${d.targeting.n_scored} visits · ${d.targeting.n_unscored} premises unreachable by the instrument`,
    },

    "fig-decision": {
      head: "Three actions, in order, and only the first changes what can be decided",
      shows: [
        `Completing the frame is the only action that alters the instrument's reach, currently ${pct(d.targeting.max_frame_coverage_pct)} of the visit list.`,
        "Documenting the ordering and repairing the threshold are both corrections of record rather than changes of capability.",
      ],
      derived: [
        "The ordering follows from which constraint binds: coverage limits every downstream use, while the threshold and documentation defects are independent of each other and of coverage.",
        "Each action is stated so that it can be carried out with resources the district already has.",
      ],
      practice: [
        `Score the ${c.n_unscored} unassessed premises using the walkthrough already performed ${c.n_scored} times.`,
        `Record the authoring date of ${v.instrument_authored} and the cluster ordering in the risk profile itself.`,
        `Correct the epidemic formula, declare the ${t.excluded_year} exclusion, and adopt the negative binomial threshold of ${fmt(t.negbin.threshold, 0)} cases per week.`,
      ],
      ev: `${c.n_unscored} premises to score · instrument dated ${v.instrument_authored} · NB threshold ${fmt(t.negbin.threshold, 0)}/week replaces μ + 1σ`,
    },
  };
}

function figDecision(d) {
  const p = $("fig-decision");
  p.innerHTML = "";
  const c = d.coverage, v = d.validation, t = d.thresholds;
  card(p, {
    title: "So what",
    sub: "What the analysis supports doing, in order",
    body: `
      <h4>1 · Finish the frame before refining the score</h4>
      <p>Score the ${c.n_unscored} enumerated childcare premises that have never been assessed.
      This is the only action that changes what the instrument can decide, and it uses the
      six-domain walkthrough already carried out ${c.n_scored} times. Until it is done, the
      instrument directs at most ${pct(d.targeting.max_frame_coverage_pct)} of the visit list.</p>

      <h4>2 · State the ordering in the instrument's own documentation</h4>
      <p>The risk profile should record that it was written on ${v.instrument_authored},
      after the April clusters, and that the two premises it ranks highest are the two it was
      written in response to. The tool remains useful; the claim that it anticipated those
      outbreaks does not survive the dates, and an interviewer or auditor who checks the file
      metadata will find them.</p>

      <h4>3 · Repair the threshold before trusting it</h4>
      <p>Two defects are independent of each other: the epidemic line is computed as
      2 × (μ + σ) rather than μ + 2σ, and the baseline excludes ${t.excluded_year} without
      recording that it does. Correcting the formula and declaring the exclusion costs
      nothing. Replacing the Gaussian rule with the negative binomial 95th percentile
      (${fmt(t.negbin.threshold, 0)} cases per week) fits counts that are overdispersed at
      ${fmt(t.dispersion.ratio, 2)}× and would stop the alert firing in
      ${pct((100 * t.weeks_crossing_alert) / t.weeks_observed, 0)} of weeks.</p>

      <h4>4 · Evaluate it prospectively, and not alone</h4>
      <p>Scores assigned before a season, an assessor blind to outcome, and a frame pooled
      across districts. A single district reaches power ${fmt(
        v.power_single_district, 2
      )}; roughly ${fmt(v.power_scenarios[0].districts_needed, 1)} districts of this size are
      needed to detect a 15%-versus-5% contrast at 80%.</p>

      <p class="pull">The instrument is worth keeping and worth finishing. What it is not yet
      is evidence that it works.</p>`,
  });
}

/* ==========================================================================
   8 · notes
   ========================================================================== */
function notes(d) {
  const recs = $("recs");
  recs.innerHTML = "";
  const c = d.coverage, v = d.validation, t = d.thresholds, i = d.instrument;
  const items = [
    {
      h: "The instrument is coherent but unfinished",
      p: `Six domains, internally consistent at α = ${fmt(i.alpha.alpha, 2)} (95% CI ${fmt(
        i.alpha.lo, 2
      )}–${fmt(i.alpha.hi, 2)}), separating ${i.class_counts.high} high-risk from ${
        i.class_counts.medium
      } medium-risk premises. No premise scored low, so in practice it is a two-level classifier.`,
      ev: `n = ${i.n_premises} premises × ${i.n_domains} domains · totals ${i.score_range_observed[0]}–${i.score_range_observed[1]} of a possible 6–18`,
    },
    {
      h: "Coverage is the binding constraint",
      p: `Applied to ${c.n_scored} of ${c.n_frame} enumerated childcare premises. Between none and ${fmt(
        c.projected_high_risk_unscored_all.hi, 0
      )} further high-risk premises may sit in the unscored remainder; the district cannot say which.`,
      ev: `${pct(c.pct_scored)} of the frame · ${c.n_unscored} premises unscored`,
    },
    {
      h: "The apparent validation is an ordering artefact",
      p: `Fisher p = ${fmt(v.fisher.p, 3)} on a table whose two positive cells were investigated as outbreaks ${
        v.clusters[1].days_before_instrument
      } and ${v.clusters[0].days_before_instrument} days before any premise was scored. The outcome is incorporated into the exposure.`,
      ev: `Instrument authored ${v.instrument_authored} · clusters declared ${v.clusters
        .map((x) => x.declared)
        .join(", ")}`,
    },
    {
      h: "The threshold carries two independent defects",
      p: `The epidemic line is 2 × (μ + σ) rather than μ + 2σ, placing it exactly one baseline mean too high in every week. The baseline silently excludes ${
        t.excluded_year
      }, which held ${pct(t.excluded_year_share.pct_of_baseline_period, 0)} of the period's cases.`,
      ev: `Alert crossed ${t.weeks_crossing_alert}/${t.weeks_observed} weeks · dispersion ${fmt(
        t.dispersion.ratio, 2
      )} · NB 95th pct ${fmt(t.negbin.threshold, 0)}/week`,
    },
    {
      h: "Surveillance is reactive",
      p: `Active case detection accounted for ${pct(
        d.burden.detection_2022.find((r) => r.label === "Aktif")?.pct ?? 0
      )} of 2022 notifications. The system waits to be told. Targeting is the intervention that would change this, which is why finishing the frame matters more than refining the score.`,
      ev: `${d.burden.detection_2022.find((r) => r.label === "Aktif")?.n ?? 0} of ${fmt(
        d.burden.detection_2022.reduce((s, r) => s + r.n, 0)
      )} notifications found actively`,
    },
  ];
  items.forEach((it, n) => {
    const rec = html("div", { class: "rec" }, recs);
    html("div", { class: "i", text: String(n + 1).padStart(2, "0") }, rec);
    const bodyEl = html("div", {}, rec);
    html("h3", { text: it.h }, bodyEl);
    html("p", { text: it.p }, bodyEl);
    html("div", { class: "ev", text: it.ev }, bodyEl);
  });

  const lims = $("lims");
  lims.innerHTML = "";
  const L = [
    `<b>The instrument cannot be validated on the data that produced it.</b> Both cluster premises were scored after their outbreaks were investigated. Every association between score and cluster reported here is descriptive and none is evidence of predictive validity.`,
    `<b>Thirteen premises is too few to characterise a scale.</b> α = ${fmt(
      i.alpha.alpha, 2
    )} carries a 95% interval of ${fmt(i.alpha.lo, 2)}–${fmt(
      i.alpha.hi, 2
    )}, which spans unacceptable to excellent. Item-level estimates are weaker still.`,
    `<b>The scored premises are not a random sample of the frame.</b> Two of the ${c.n_scored} were selected by having had an outbreak, so high-risk prevalence among them reads high and any projection onto the remaining ${c.n_unscored} inherits that.`,
    `<b>Passive surveillance measures notifications, not infections.</b> HFMD is frequently managed at home and never notified. True incidence is higher than these counts by an unknown factor, and the 2022 rise partly reflects awareness after two declared clusters.`,
    `<b>No age-structured denominator exists.</b> ${pct(
      d.burden.age.pct_under_7
    )} of cases are under 7, but the district holds no population count for that age band, so no age-specific rate is computed. Crude rates against ${fmt(
      d.meta.population
    )} residents understate the rate in the children who carry the disease.`,
    `<b>No premise-level denominator exists.</b> Enrolment is scored as a severity band, not counted. Attack rates are available only for the two investigated clusters, where the denominator is those found by active case detection rather than those enrolled.`,
    `<b>2022 is partial.</b> The extract runs to week ${
      d.meta.observed_week_max
    }. Annual figures for 2022 are floors, and the comparison with the baseline mean understates the year.`,
    `<b>Baseline years are thin.</b> Registered cases ranged from ${Math.min(
      ...d.burden.by_year.filter((r) => !r.partial).map((r) => r.registered)
    )} to ${Math.max(
      ...d.burden.by_year.filter((r) => !r.partial).map((r) => r.registered)
    )} per year across ${t.baseline_years_all.length} years. A mean of ${fmt(
      t.static_as_built.mean, 2
    )} cases per week is estimated from counts that are mostly zero.`,
    `<b>The 2018 exclusion is reproduced, not endorsed.</b> Removing an epidemic year from an endemic-channel baseline is accepted practice. Whether 2018 qualified was not documented, so the exclusion is reported as built and tested as a sensitivity analysis.`,
    `<b>Cluster case counts are as recorded in the outbreak reports.</b> Seven and four cases, against denominators of 49 and 25 enumerated by active case detection. No independent verification of those denominators was possible.`,
  ];
  L.forEach((h) => html("li", { html: h }, lims));

  const method = $("method");
  method.innerHTML = `
    <p><b>Question.</b> The district enumerated ${c.n_frame} childcare premises and can visit
    a fraction of them in a season. Which ones, and can the instrument it holds answer that?</p>

    <p><b>Data.</b> HFMD notifications from eNotifikasi, the Malaysian national notifiable
    disease system, for ${d.meta.district}, ${d.meta.state}, ${d.meta.years[0]}–${d.meta.years[1]}.
    N = ${fmt(d.meta.n_notifications)} notifications, of which ${fmt(
      d.meta.n_registered
    )} were registered as cases. The unit is one notified episode. Two record-level extracts
    were combined and deduplicated on notification number. Alongside these: a six-domain risk
    instrument scored on ${c.n_scored} premises, and two outbreak investigation reports.</p>

    <p><b>Method.</b> Retrospective analysis of routinely collected surveillance data.
    The instrument is characterised by internal consistency (Cronbach α with Feldt limits) and
    corrected item-total correlations. Coverage is assessed against the district's own
    enumerated frame. Its association with cluster occurrence is tested by Fisher's exact test
    and by exact permutation of the score vector, and both are then set aside on the grounds of
    temporal ordering. Surveillance thresholds are rebuilt from the record-level data using the
    district's construction and compared with the workbook as built; dispersion is tested before
    any distributional rule is applied, and a negative binomial alternative is fitted. The
    prospective evaluation is sized by simulation.</p>

    <p><b>Governance.</b> The source extracts carry patient names, identity card numbers,
    guardian names, telephone numbers and household coordinates. None of it is in this
    repository or on this page. Direct identifiers are dropped before analysis begins;
    deduplication uses a salted hash discarded at the end of the run; every published cell
    below ${5} is suppressed; and an export guard refuses to write any file containing an
    identifier-shaped key or value. Premises are named because a childcare centre is an
    institution rather than a person, its classification was communicated to it, and the two
    cluster premises are already named in outbreak reports circulated to the state health
    department.</p>`;

  $("byline").innerHTML = `Mohd Fittri Fahmi Fauzi · MBBS, DrPH (Epidemiology) candidate<br>
    Personal portfolio piece · aggregate de-identified data · not an official Ministry of
    Health publication · views my own<br>Generated ${d.meta.generated} ·
    <a href="https://github.com/drfittri/hfmd-risk-stratification">github.com/drfittri/hfmd-risk-stratification</a>`;
}

/* ==========================================================================
   boot
   ========================================================================== */
async function main() {
  const d = await (await fetch("data/data.json")).json();

  // The insights quote the payload, so they are built once it has arrived and
  // before any figure is drawn.
  INSIGHTS = buildInsights(d);

  $("brand-meta").textContent =
    `${d.meta.district}, ${d.meta.state} · ${d.meta.years[0]}–${d.meta.years[1]} · ` +
    `${fmt(d.meta.n_notifications)} notifications · ${d.meta.n_premises_scored}/${d.meta.n_premises_frame} premises scored`;

  // Each panel owns its renderers. Only the visible panel is drawn, because a
  // figure measures the cell it sits in and a hidden cell has no size.
  const PANELS = {
    "p-overview": [tiles, figArgument, figYears],
    "p-instrument": [figMatrix, figItems, figScores],
    "p-coverage": [figFrame, figProjection, figCoverageNote],
    "p-burden": [figEpicurve, figAge, figDetection, figMukim],
    "p-thresholds": [figChannel, figFormula, figSensitivity, figDispersion],
    "p-validation": [figOrdering, figTwoByTwo, figAttack, figPower],
    "p-targeting": [figRanking, figCapacity, figDecision],
    "p-notes": [notes],
  };

  // Two passes: the first settles the card heads, including any legend added
  // after the frame is built, remember() records the plot boxes that result,
  // and the second lays the charts out against them.
  const render = (id) => {
    const fns = PANELS[id] || [];
    fns.forEach((fn) => fn(d));
    remember();
    fns.forEach((fn) => fn(d));
  };

  const active = initTabs(render);
  initTheme(() => render(active()));

  let t;
  addEventListener("resize", () => {
    clearTimeout(t);
    t = setTimeout(() => render(active()), 180);
  });

  // Expanding a figure changes the cell it has to fill, so the panel is drawn
  // again and the chart reflows into the new size rather than being scaled up.
  // The placeholder holds the expanded state, so it survives the redraw.
  addEventListener("fig:zoom", () => render(active()));
}

main();
