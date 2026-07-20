/* ==========================================================================
   Chart primitives. Shared, unchanged, with the companion dengue piece.

   Hand-rolled SVG rather than a charting library, for three reasons: the marks
   follow the spec exactly (thin marks, 2px surface gaps, rounded data ends),
   every chart carries a hover layer and a table view, and the page ships no
   runtime dependency.

   Colours are read from CSS custom properties so light and dark are one source
   of truth and the theme toggle repaints without a redraw.
   ========================================================================== */

const NS = "http://www.w3.org/2000/svg";

export const css = (name) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const fmt = (v, d = 0) =>
  v === null || v === undefined || Number.isNaN(v)
    ? "n/a"
    : v.toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });

export const el = (tag, attrs = {}, parent = null) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    node.setAttribute(k, v);
  }
  if (parent) parent.appendChild(node);
  return node;
};

export const html = (tag, attrs = {}, parent = null) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (k === "text") node.textContent = v;
    else if (k === "html") node.innerHTML = v;
    else node.setAttribute(k, v);
  }
  if (parent) parent.appendChild(node);
  return node;
};

/* --------------------------------------------------------------------------
   scales
   -------------------------------------------------------------------------- */
export const linear = (d0, d1, r0, r1) => {
  const span = d1 - d0 || 1;
  const fn = (v) => r0 + ((v - d0) / span) * (r1 - r0);
  fn.invert = (p) => d0 + ((p - r0) / (r1 - r0)) * span;
  fn.domain = [d0, d1];
  fn.range = [r0, r1];
  return fn;
};

export const band = (values, r0, r1, pad = 0.2) => {
  const n = values.length;
  const step = (r1 - r0) / n;
  const w = step * (1 - pad);
  const fn = (v) => {
    const i = values.indexOf(v);
    return r0 + i * step + (step - w) / 2;
  };
  fn.bandwidth = w;
  fn.step = step;
  fn.centre = (v) => fn(v) + w / 2;
  return fn;
};

/** Axis ticks that land on readable numbers rather than on the data extremes. */
export const ticks = (lo, hi, count = 5) => {
  const span = hi - lo;
  if (span <= 0) return [lo];
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm >= 7.5 ? 10 : norm >= 3.5 ? 5 : norm >= 1.5 ? 2 : 1) * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
};

export const niceMax = (v) => {
  if (v <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / (mag / 2)) * (mag / 2);
};

/* --------------------------------------------------------------------------
   frame
   -------------------------------------------------------------------------- */
export function frame(container, { width = 760, height = 320, m = {} } = {}) {
  const margin = { top: 14, right: 18, bottom: 34, left: 46, ...m };

  // The viewBox is the cell, one unit to the pixel.
  //
  // Fixed dimensions letterbox: a 2:1 viewBox in a 1:1 cell wastes half the
  // card under preserveAspectRatio="meet", and since the surface and the plane
  // sit a percent apart in luminance, that letterbox reads as dead space
  // between the cards. Measuring removes it. Mapping one to one also fixes the
  // type: a nominal viewBox stretched into a larger card scales the labels with
  // it, so an expanded figure would print its axis in headline sizes.
  //
  // A legend is added to the head after the frame is built, which shortens the
  // plot box a moment later, so a live measurement taken here reads a box that
  // is about to shrink. A recorded size from the end of the last pass is the
  // settled one and is preferred; the live box is the fallback on first draw,
  // and the caller's values the fallback for a cell with no layout at all.
  const host = container.closest(".fig")?.parentElement;
  const rect = container.getBoundingClientRect();
  if (host && host.dataset.plotW) {
    width = +host.dataset.plotW;
    height = +host.dataset.plotH;
  } else if (rect.width > 8 && rect.height > 8) {
    width = Math.round(rect.width);
    height = Math.round(rect.height);
  }

  const svg = el("svg", {
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: "xMidYMid meet",
    role: "img",
  });
  container.appendChild(svg);
  const g = el("g", {}, svg);
  return {
    svg,
    g,
    width,
    height,
    margin,
    iw: width - margin.left - margin.right,
    ih: height - margin.top - margin.bottom,
    x0: margin.left,
    x1: width - margin.right,
    y0: margin.top,
    y1: height - margin.bottom,
  };
}

/** Horizontal gridlines plus a y axis. Gridlines stay recessive by design. */
export function axisY(f, scale, { count = 5, title = null, fmtFn = (v) => fmt(v) } = {}) {
  const g = el("g", { class: "ax" }, f.g);
  for (const t of ticks(scale.domain[0], scale.domain[1], count)) {
    const y = scale(t);
    if (y < f.y0 - 1 || y > f.y1 + 1) continue;
    el("line", { x1: f.x0, x2: f.x1, y1: y, y2: y, class: t === 0 ? "base" : "" }, g);
    el("text", { x: f.x0 - 8, y: y + 3.5, "text-anchor": "end" }, g).textContent = fmtFn(t);
  }
  if (title) {
    const t = el("text", {
      class: "ax-title",
      transform: `translate(${f.x0 - 36},${(f.y0 + f.y1) / 2}) rotate(-90)`,
      "text-anchor": "middle",
    }, g);
    t.textContent = title;
  }
  return g;
}

export function axisX(f, scale, values, { fmtFn = (v) => v, every = 1, title = null } = {}) {
  const g = el("g", { class: "ax" }, f.g);
  el("line", { x1: f.x0, x2: f.x1, y1: f.y1, y2: f.y1, class: "base" }, g);
  values.forEach((v, i) => {
    if (i % every !== 0) return;
    const x = scale.centre ? scale.centre(v) : scale(v);
    el("text", { x, y: f.y1 + 17, "text-anchor": "middle" }, g).textContent = fmtFn(v);
  });
  if (title) {
    const t = el("text", { class: "ax-title", x: (f.x0 + f.x1) / 2, y: f.y1 + 32, "text-anchor": "middle" }, g);
    t.textContent = title;
  }
  return g;
}

/* --------------------------------------------------------------------------
   paths
   -------------------------------------------------------------------------- */
export const linePath = (pts) =>
  pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("");

export const areaPath = (top, bottom) =>
  linePath(top) + "L" + bottom.slice().reverse().map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("L") + "Z";

/** Bar with rounded ends at the data end only, anchored to the baseline. */
export function barPath(x, y, w, h, r = 4) {
  if (h <= 0.5) return `M${x},${y} h${w} v0.5 h${-w} Z`;
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
}

export function animateDraw(path) {
  try {
    const len = path.getTotalLength();
    path.style.setProperty("--len", len);
    path.classList.add("draw");
  } catch (e) {
    /* getTotalLength throws when the node is not laid out yet; the path still
       renders, it simply does not animate. */
  }
}

/* --------------------------------------------------------------------------
   tooltip
   -------------------------------------------------------------------------- */
export function tooltip(container) {
  const node = html("div", { class: "tip" }, container);
  return {
    show(x, y, title, rows, foot) {
      node.innerHTML =
        `<div class="t">${title}</div>` +
        rows
          .map(
            (r) =>
              `<div class="r"><span class="lbl">${
                r.color ? `<span class="sw" style="background:${r.color}"></span>` : ""
              }${r.label}</span><span class="val">${r.value}</span></div>`
          )
          .join("") +
        (foot ? `<div class="foot">${foot}</div>` : "");
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      node.classList.add("on");
    },
    hide() {
      node.classList.remove("on");
    },
  };
}

/** Maps a pointer event to coordinates inside the SVG viewBox. */
export function pointer(evt, svg) {
  const r = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  return {
    x: ((evt.clientX - r.left) / r.width) * vb.width,
    y: ((evt.clientY - r.top) / r.height) * vb.height,
    px: evt.clientX - r.left,
    py: evt.clientY - r.top,
  };
}

/* --------------------------------------------------------------------------
   legend and table view
   -------------------------------------------------------------------------- */
export function legend(container, items) {
  const box = html("div", { class: "legend" }, container);
  for (const it of items) {
    const item = html("div", { class: "item" }, box);
    if (it.dash) {
      html("span", { class: "swatch dash", style: `color:${it.color}` }, item);
    } else {
      html("span", { class: `swatch ${it.line ? "line" : ""}`, style: `background:${it.color}` }, item);
    }
    html("span", { text: it.label }, item);
  }
  return box;
}

/**
 * The card's control strip.
 *
 * The three toggles used to be positioned independently against the card's
 * right edge, each with its own `right:` offset. That holds only while all
 * three are present and all three are the width they were measured at: a
 * card without a table view leaves a gap, and a wider label overlaps its
 * neighbour. One flex row owns the spacing instead, and the buttons declare
 * their order in CSS rather than relying on the sequence they are built in.
 */
function tools(fig) {
  return fig.querySelector(".fig-tools") || html("div", { class: "fig-tools" }, fig);
}

/** Every chart ships a table view. Identity is never carried by colour alone. */
export function tableView(container, columns, rows, label = "Table") {
  // The toggle hangs off the figure card, not the plot: anchored to the plot it
  // lands on whatever mark occupies the top right corner. The table itself
  // still overlays the plot only, leaving the title and caption readable.
  const fig = container.closest(".fig");
  const btn = html("button", { class: "table-toggle", text: label }, fig ? tools(fig) : container);
  const wrap = html("div", { class: "table-view scroller", hidden: "" }, container);
  const table = html("table", {}, wrap);
  const thead = html("thead", {}, table);
  const tr = html("tr", {}, thead);
  for (const c of columns) html("th", { text: c.label, class: c.num ? "n" : "" }, tr);
  const tbody = html("tbody", {}, table);
  for (const row of rows) {
    const r = html("tr", {}, tbody);
    columns.forEach((c) => html("td", { text: row[c.key] ?? "", class: c.num ? "n" : "" }, r));
  }
  btn.addEventListener("click", () => {
    const open = !wrap.hasAttribute("hidden");
    if (open) {
      wrap.setAttribute("hidden", "");
      btn.textContent = label;
    } else {
      wrap.removeAttribute("hidden");
      btn.textContent = "Close";
    }
  });
  return wrap;
}

/**
 * Record the settled size of every plot box, legends and captions included.
 *
 * Run between two drawing passes: the first pass builds the heads and so
 * settles the heights, this records them, and the second draws against them.
 * Recording on the placeholder rather than on the plot box keeps the figure
 * measurable across a redraw, which replaces the card but not its cell.
 */
export function remember(root = document) {
  for (const body of root.querySelectorAll(".fig-body")) {
    const host = body.closest(".fig")?.parentElement;
    if (!host) continue;
    const r = body.getBoundingClientRect();
    if (r.width > 8 && r.height > 8) {
      host.dataset.plotW = Math.round(r.width);
      host.dataset.plotH = Math.round(r.height);
    }
  }
}

/* --------------------------------------------------------------------------
   figure shell
   -------------------------------------------------------------------------- */
export function figure(parent, { title, sub, note, insight }) {
  // A figure owns its placeholder outright, so a redraw replaces the card
  // rather than appending a second one beside it.
  parent.innerHTML = "";
  const fig = html("figure", { class: "fig reveal" }, parent);
  const head = html("div", { class: "fig-head" }, fig);
  html("h3", { class: "fig-title", text: title }, head);
  if (sub) html("p", { class: "fig-sub", text: sub }, head);
  const body = html("div", { class: "fig-body" }, fig);
  if (note) html("figcaption", { class: "fig-note", html: note }, fig);
  if (insight) insightPanel(fig, insight);
  expandable(fig);
  return { fig, head, body };
}

/* --------------------------------------------------------------------------
   insight

   A figure states what was measured. The insight states what the measurement
   means and what should change because of it: the step a reader would
   otherwise have to make unaided, and the step on which the analysis either
   earns its keep or does not.

   It opens into the expanded view rather than over the chart, because most of
   these claims are only checkable while the chart is in front of you: the
   reader should be able to follow "the break is one month wide, not a ramp"
   with their eye on the break. The card lifts to fill the stage, the chart
   redraws into the left column at full size, and the argument occupies the
   right. Nothing about the figure is obscured.
   -------------------------------------------------------------------------- */

/** Section labels are fixed, so every card makes the same three moves in the
    same order and the reader learns the shape once. */
const SECTIONS = [
  ["shows", "What the analysis shows"],
  ["derived", "How it was derived"],
  ["practice", "What changes in practice"],
];

function insightPanel(fig, ins) {
  const panel = html("aside", { class: "fig-insight", role: "note", "aria-label": "Insight" }, fig);

  const head = html("div", { class: "ins-head" }, panel);
  html("p", { class: "ins-kicker", text: "Insight" }, head);
  html("h4", { class: "ins-h", html: ins.head }, panel);

  const scroll = html("div", { class: "ins-scroll" }, panel);
  for (const [key, label] of SECTIONS) {
    const points = ins[key];
    if (!points || !points.length) continue;
    const sec = html("section", { class: "ins-sec" }, scroll);
    html("h5", { text: label }, sec);
    const list = html("ul", {}, sec);
    for (const p of points) html("li", { html: p }, list);
  }
  // The evidence line is the audit trail for everything above it, so it sits
  // at the foot of the column rather than after the last point: pinned there,
  // it reads as the footing of the argument at any panel height.
  if (ins.ev) html("p", { class: "ins-ev", html: ins.ev }, panel);

  const btn = html("button", { class: "insight-toggle", type: "button", "aria-expanded": "false" }, tools(fig));
  html("span", { class: "dot", "aria-hidden": "true" }, btn);
  html("span", { text: "Insight" }, btn);
  insightLabel(btn, fig.parentElement?.classList.contains("insight"));
  btn.addEventListener("click", () => toggleInsight(fig.parentElement));
  return panel;
}

function insightLabel(btn, open) {
  btn.setAttribute("aria-expanded", String(!!open));
  btn.setAttribute("aria-label", open ? "Close insight" : "Read the insight for this figure");
  btn.lastChild.textContent = open ? "Close" : "Insight";
}

/**
 * Opening an insight expands the card as a side effect.
 *
 * The two states are kept separate on the placeholder, `zoomed` for the
 * lift and `insight` for the second column, so that a reader who expanded a
 * figure first, read it, and then asked for the insight is not thrown back to
 * the grid and made to expand again. Closing the insight leaves the figure
 * expanded, which is where they were.
 */
function toggleInsight(host) {
  if (!host) return;
  const open = host.classList.contains("insight");
  if (open) {
    setInsight(host, false);
    // The insight was what lifted the card, so put it back; a card the reader
    // had already expanded stays expanded.
    if (host.dataset.liftedBy === "insight") toggle(host);
    return;
  }
  for (const other of document.querySelectorAll(".insight")) setInsight(other, false);
  if (!host.classList.contains("zoomed")) {
    host.dataset.liftedBy = "insight";
    toggle(host);
  } else {
    delete host.dataset.liftedBy;
  }
  setInsight(host, true);
}

function setInsight(host, on) {
  host.classList.toggle("insight", on);
  const btn = host.querySelector(".insight-toggle");
  if (btn) insightLabel(btn, on);
  if (!on) delete host.dataset.liftedBy;
  // The chart has a narrower cell with the insight open than without, so it is
  // laid out again rather than squeezed.
  host.dispatchEvent(new CustomEvent("fig:zoom", { bubbles: true, detail: { open: true } }));
}

/* --------------------------------------------------------------------------
   expand

   One figure at a time may fill the stage below the top bar.

   The zoom state is held on the placeholder the figure was rendered into, not
   on the figure itself. A page that redraws on resize replaces the .fig
   element, and a class on the figure would be lost with it; the placeholder
   survives, so the expanded view survives a redraw and the redrawn chart
   measures the full-width cell and reflows into it. Where nothing redraws, the
   viewBox simply scales and the same chart is shown larger.
   -------------------------------------------------------------------------- */
const EXPAND = "⤢";
const COLLAPSE = "⤡";

function expandable(fig) {
  const host = fig.parentElement;
  const btn = html("button", { class: "fig-expand", type: "button" }, tools(fig));
  html("span", { "aria-hidden": "true" }, btn);
  html("span", {}, btn);
  // The button is rebuilt with the figure, so it reads its label off the
  // placeholder rather than assuming it starts collapsed.
  label(btn, host && host.classList.contains("zoomed"));
  btn.addEventListener("click", () => toggle(host));
  return btn;
}

function label(btn, open) {
  btn.setAttribute("aria-expanded", String(!!open));
  btn.setAttribute("aria-label", open ? "Back to all figures" : "Expand figure");
  btn.firstChild.textContent = open ? COLLAPSE : EXPAND;
  btn.lastChild.textContent = open ? "Back" : "Expand";
}

function toggle(host) {
  if (!host) return;
  const open = host.classList.contains("zoomed");

  // FLIP: measure the card in its cell, move it, measure again, then play the
  // difference back as a transform. Animating the layout itself would jump.
  const first = host.getBoundingClientRect();
  if (open) {
    host.classList.remove("zoomed");
    // The insight column exists only inside the expanded view, so collapsing
    // the card takes it with it however the collapse was triggered.
    setInsight(host, false);
    document.body.classList.remove("has-zoom");
  } else {
    for (const other of document.querySelectorAll(".zoomed")) {
      other.classList.remove("zoomed");
      setInsight(other, false);
    }
    document.body.classList.add("has-zoom");
    host.classList.add("zoomed");
  }
  const last = host.getBoundingClientRect();

  const btn = host.querySelector(".fig-expand");
  if (btn) label(btn, !open);

  // Anything that redraws on a size change listens for this and re-renders the
  // figure into its new cell.
  host.dispatchEvent(new CustomEvent("fig:zoom", { bubbles: true, detail: { open: !open } }));

  if (!first.width || !last.width || typeof host.animate !== "function") return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  host.animate(
    [
      {
        transformOrigin: "top left",
        transform: `translate(${first.left - last.left}px, ${first.top - last.top}px)`
          + ` scale(${first.width / last.width}, ${first.height / last.height})`,
      },
      { transformOrigin: "top left", transform: "none" },
    ],
    { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

// Escape unwinds one layer at a time: the insight first, then the expanded
// view. Closing both at once would drop a reader who opened an insight from an
// already-expanded figure back to the grid in one keystroke.
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const withInsight = document.querySelector(".insight");
  if (withInsight) toggleInsight(withInsight);
  else toggle(document.querySelector(".zoomed"));
});
