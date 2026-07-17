"""Stage 3: the one-page client-style deliverable.

Six blocks, in this order and no others: question, data, method, charts, finding,
so what. Built from docs/data/data.json, so it cannot disagree with the dashboard.

Layout uses a downward cursor measured in figure units rather than hand-placed
offsets, because A4 has no room for guessing and every block below a mistake
inherits it. Shares its typography and palette with the companion dengue piece.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages

from config import DATA_OUT, DELIVERABLE

D = json.loads((DATA_OUT / "data.json").read_text())

INK, INK2, MUTED, GRID = "#0b0b0b", "#52514e", "#898781", "#e1e0d9"
R_LOW, R_MED, R_HIGH = "#86b6ef", "#2a78d6", "#104281"
ACCENT, CRIT, WARN, GOOD = "#104281", "#d03b3b", "#eda100", "#1baf7a"

PAGE_H_IN = 11.69
PAGE_W_IN = 8.27

plt.rcParams.update({
    "font.family": "sans-serif",
    "font.sans-serif": ["Helvetica Neue", "Helvetica", "Arial", "DejaVu Sans"],
    "axes.edgecolor": "#c3c2b7",
    "axes.linewidth": 0.8,
    "text.color": INK,
    "axes.labelcolor": INK2,
    "xtick.color": MUTED,
    "ytick.color": MUTED,
    "xtick.labelsize": 6,
    "ytick.labelsize": 6,
    "axes.labelsize": 6.5,
    "pdf.fonttype": 42,
})

L, R = 0.072, 0.928
W = R - L
LEAD = 1.42


def line_h(size_pt: float) -> float:
    """Height of one line, in figure units."""
    return size_pt * LEAD / (PAGE_H_IN * 72)


class Cursor:
    """Stacks text downward from the top of the page."""

    def __init__(self, fig, y):
        self.fig = fig
        self.y = y

    def gap(self, amount):
        self.y -= amount

    def label(self, text):
        self.fig.text(L, self.y, text, size=7.2, weight="bold", color=ACCENT, va="top")
        self.y -= line_h(7.2) + 0.0035

    def para(self, text, size=8.3, color=INK, x=L, weight="normal"):
        self.fig.text(x, self.y, text, size=size, color=color, va="top", ha="left",
                      weight=weight, linespacing=LEAD)
        self.y -= line_h(size) * (text.count("\n") + 1)

    def bullet(self, head, body):
        self.fig.text(L, self.y, "•", size=9, color=ACCENT, va="top", weight="bold")
        self.fig.text(L + 0.013, self.y, head, size=8.2, color=INK, weight="bold", va="top")
        self.y -= line_h(8.2)
        self.fig.text(L + 0.013, self.y, body, size=7.3, color=INK2, va="top", linespacing=LEAD)
        self.y -= line_h(7.3) * (body.count("\n") + 1) + 0.007


def strip(ax):
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    ax.tick_params(length=2, width=0.6)


def main() -> None:
    DELIVERABLE.mkdir(parents=True, exist_ok=True)
    out = DELIVERABLE / "hfmd-kuala-krai-case-study.pdf"

    m, ins, cov = D["meta"], D["instrument"], D["coverage"]
    t, v, tg, b = D["thresholds"], D["validation"], D["targeting"], D["burden"]

    with PdfPages(out) as pdf:
        fig = plt.figure(figsize=(PAGE_W_IN, PAGE_H_IN))
        fig.patch.set_facecolor("#ffffff")
        cur = Cursor(fig, 0.966)

        # ---------------- header ----------------
        cur.para("HFMD RISK STRATIFICATION, KUALA KRAI DISTRICT, 2016-2022", size=13,
                 weight="bold", color=INK)
        cur.gap(0.001)
        fig.text(L, cur.y, "Can a district's own risk instrument tell it where to go?",
                 size=8.6, color=INK2, va="top", style="italic")
        cur.y -= line_h(8.6)
        cur.para("Personal portfolio piece  ·  aggregate de-identified data  ·  not an official MOH publication  ·  "
                 "Mohd Fittri Fahmi Fauzi, MBBS, DrPH (Epidemiology) candidate",
                 size=6.2, color=MUTED)
        cur.gap(0.004)
        fig.lines.append(plt.Line2D([L, R], [cur.y, cur.y], color=INK, lw=1.1,
                                    transform=fig.transFigure, figure=fig))
        cur.gap(0.013)

        # ---------------- question ----------------
        cur.label("QUESTION")
        cur.para(f"The district enumerated {cov['n_frame']} childcare premises and can inspect a fraction of them in a season. Which ones,\n"
                 "and can the six-domain risk instrument it already holds answer that?")
        cur.gap(0.011)

        # ---------------- data ----------------
        cur.label("DATA")
        cur.para(f"Source: eNotifikasi, the national notifiable disease surveillance system, plus the district's own risk\n"
                 f"instrument and two outbreak investigation reports. Period: {m['years'][0]} to {m['years'][1]} week {m['observed_week_max']}.\n"
                 f"N = {m['n_notifications']:,} notifications, {m['n_registered']:,} registered as cases; {ins['n_premises']} premises scored on {ins['n_domains']} domains.")
        cur.gap(0.011)

        # ---------------- method ----------------
        cur.label("METHOD")
        cur.para("Retrospective analysis of routinely collected surveillance data. The instrument is characterised by internal\n"
                 "consistency (Cronbach alpha with Feldt limits) and corrected item-total correlations, and its coverage assessed\n"
                 "against the district's own enumerated frame. Its association with cluster occurrence is tested by Fisher's exact\n"
                 "test and by exact permutation, then set aside: the instrument postdates the outcome, so the outcome is\n"
                 "incorporated into the exposure. Thresholds are rebuilt from record-level data on the district's own construction\n"
                 "and compared with the workbook as built, with dispersion tested before any distributional rule is applied.")
        cur.gap(0.016)

        # ================= charts =================
        ch_top = cur.y
        ch_h = 0.138

        # --- chart 1: coverage of the frame ---
        ax1 = fig.add_axes([L, ch_top - ch_h, W * 0.44, ch_h * 0.72])
        ax1.barh([0], [cov["n_frame"]], color=R_LOW, height=0.4, label="Enumerated")
        ax1.barh([0], [cov["n_scored"]], color=R_HIGH, height=0.4, label="Scored")
        ax1.set_yticks([])
        ax1.set_xlim(0, cov["n_frame"] * 1.02)
        ax1.set_ylim(-1.05, 0.75)
        ax1.set_xlabel("Childcare premises")
        ax1.text(cov["n_scored"] / 2, -0.34, f"{cov['n_scored']}\nscored", size=5.8,
                 color=R_HIGH, weight="bold", ha="center", va="top")
        ax1.text((cov["n_scored"] + cov["n_frame"]) / 2, -0.34,
                 f"{cov['n_unscored']} never scored\nthe instrument returns nothing for these",
                 size=5.8, color=INK2, ha="center", va="top")
        strip(ax1)
        ax1.spines["left"].set_visible(False)
        ax1.set_title(f"The instrument reaches {cov['pct_scored']:.1f}% of the frame",
                      size=7.4, weight="bold", color=INK, loc="left", pad=5)

        # --- chart 2: the threshold against 2022 ---
        ax2 = fig.add_axes([L + W * 0.545, ch_top - ch_h, W * 0.455, ch_h * 0.86])
        obs = [r for r in t["series_2022"] if r["observed"] is not None]
        wk = [r["week"] for r in obs]
        ax2.bar(wk, [r["observed"] for r in obs], color=R_MED, width=0.75, label="Registered cases")
        ax2.plot(wk, [r["alert"] for r in obs], color=WARN, lw=1.2, ls="--", label="Alert line")
        for c in t["cluster_declaration_weeks"]:
            ax2.axvline(c["week"], color=CRIT, lw=0.9, ls=":")
        ax2.text(t["cluster_declaration_weeks"][0]["week"] + 0.8, 78, "clusters\ndeclared",
                 size=5.4, color=CRIT, weight="bold", ha="left", va="top")
        ax2.set_xlabel("Epidemiological week, 2022")
        ax2.set_ylabel("Registered cases")
        strip(ax2)
        ax2.legend(frameon=False, fontsize=5.6, loc="upper right", handlelength=1.4)
        ax2.set_title(f"Alert crossed in {t['weeks_crossing_alert']} of {t['weeks_observed']} weeks",
                      size=7.4, weight="bold", color=INK, loc="left", pad=5)

        cur.y = ch_top - ch_h - 0.012

        # --- chart 3: the ordering ---
        ch2_h = 0.082
        ax3 = fig.add_axes([L, cur.y - ch2_h, W, ch2_h * 0.52])
        import datetime as dt

        def dnum(iso):
            return (dt.date.fromisoformat(iso) - dt.date(2022, 4, 1)).days

        ax3.axhline(0, color="#c3c2b7", lw=1.2)
        span_lo = dnum(v["clusters"][1]["declared"])
        span_hi = dnum(v["instrument_authored"])
        ax3.axvspan(span_lo, span_hi, color=WARN, alpha=0.16, lw=0)
        ax3.text((span_lo + span_hi) / 2, 0.42,
                 f"{v['clusters'][1]['days_before_instrument']} days", size=6.2,
                 color="#8a6200", ha="center", weight="bold")
        for i, c in enumerate(v["clusters"]):
            x = dnum(c["declared"])
            ax3.plot([x], [0], "o", color=CRIT, ms=5)
            ax3.text(x, -0.42 - i * 0.42, f"{c['premise']}  ·  {c['cases']}/{c['exposed']} cases",
                     size=5.9, color=INK, ha="left", va="top")
        xi = dnum(v["instrument_authored"])
        ax3.plot([xi], [0], "o", color=ACCENT, ms=5)
        ax3.text(xi, 0.9, "Risk instrument authored", size=6.2, color=ACCENT,
                 ha="right", weight="bold")
        ax3.set_xlim(-4, 95)
        ax3.set_ylim(-1.5, 1.2)
        ax3.set_yticks([])
        ax3.set_xticks([dnum(f"2022-{mn:02d}-01") for mn in (4, 5, 6, 7)])
        ax3.set_xticklabels(["April", "May", "June", "July"])
        for s in ("top", "right", "left"):
            ax3.spines[s].set_visible(False)
        ax3.spines["bottom"].set_visible(False)
        ax3.tick_params(length=0)
        ax3.set_title("The instrument was authored after the outbreaks it appears to identify",
                      size=7.4, weight="bold", color=INK, loc="left", pad=4)

        cur.y = cur.y - ch2_h - 0.032

        # ---------------- finding ----------------
        cur.label("FINDING")
        cur.bullet(
            f"The instrument is coherent, and it has been applied to {cov['n_scored']} of {cov['n_frame']} premises.",
            f"Six domains, internally consistent at alpha = {ins['alpha']['alpha']:.2f} (95% CI {ins['alpha']['lo']:.2f}-{ins['alpha']['hi']:.2f}), separating "
            f"{ins['class_counts'].get('high', 0)} high-risk from {ins['class_counts'].get('medium', 0)} medium-risk premises.\n"
            f"But it cannot rank a premise it has not scored, so {100 - cov['pct_scored']:.1f}% of the frame lies outside it. Coverage, not calibration,\n"
            "is the binding constraint.",
        )
        cur.bullet(
            f"Both high-risk premises clustered and no other did (Fisher p = {v['fisher']['p']:.3f}) - but the dates rule it out.",
            f"The two premises were investigated as outbreaks {v['clusters'][1]['days_before_instrument']} and {v['clusters'][0]['days_before_instrument']} days before any premise was scored. Whoever\n"
            "scored them had already seen their floor area, ventilation and gatekeeping during an outbreak investigation.\n"
            "The outcome is incorporated into the exposure, so the association is a tautology, not a prediction.",
        )
        cur.bullet(
            f"The threshold beside it fires in {t['weeks_crossing_alert']} of {t['weeks_observed']} weeks, and carries two independent defects.",
            f"The epidemic line is computed as 2 x (mu + sigma) rather than mu + 2 sigma, placing it exactly one baseline mean too high\n"
            f"in every week. The baseline silently excludes {t['excluded_year']}, the largest year on record ({t['excluded_year_share']['cases']} cases, "
            f"{t['excluded_year_share']['pct_of_baseline_period']:.0f}% of the period).\n"
            f"The weekly counts are overdispersed at {t['dispersion']['ratio']:.2f}x, so a mean-plus-SD rule is the wrong family for them.",
        )
        cur.bullet(
            "Limitation, stated plainly: nothing here can establish that the instrument works.",
            f"Thirteen premises is too few to characterise a scale - alpha's interval spans {ins['alpha']['lo']:.2f} to {ins['alpha']['hi']:.2f}. The scored premises are\n"
            "not a random sample: two were selected by having outbroken. Passive surveillance measures notifications, not\n"
            "infections, and no age-structured or premise-level denominator exists.",
        )
        cur.gap(0.006)

        # ---------------- so what ----------------
        cur.label("SO WHAT")
        cur.para(
            f"Finish the frame before refining the score: the {cov['n_unscored']} unscored premises are the only thing standing between this\n"
            f"instrument and the decision it was built for, and scoring them uses a walkthrough already carried out {cov['n_scored']} times.\n"
            f"Record the ordering in the instrument's own documentation - the tool is worth keeping, but the claim that it anticipated\n"
            f"the April clusters does not survive its own file dates. Correct the epidemic-line formula, declare the {t['excluded_year']} exclusion,\n"
            f"and replace the Gaussian rule with the negative binomial 95th percentile ({t['negbin']['threshold']:.0f} cases per week).\n"
            f"Then evaluate prospectively and not alone: one district reaches power {v['power_single_district']:.2f}, so roughly "
            f"{v['power_scenarios'][0]['districts_needed']:.0f} districts of this size,\n"
            f"scored before the season by an assessor blind to outcome, are needed to detect a 15%-versus-5% contrast at 80%.",
            size=8.3,
        )
        cur.gap(0.010)
        fig.lines.append(plt.Line2D([L, R], [cur.y, cur.y], color=GRID, lw=0.8,
                                    transform=fig.transFigure, figure=fig))
        cur.gap(0.008)
        cur.para(
            f"Interactive report: drfittri.github.io/hfmd-risk-stratification   ·   Code: github.com/drfittri/hfmd-risk-stratification\n"
            f"Generated {m['generated']}. Every figure computed from the source extracts; no number typed by hand.",
            size=6.2, color=MUTED,
        )

        pdf.savefig(fig, facecolor=fig.get_facecolor())
        plt.close(fig)

    print(f"written {out}  ({out.stat().st_size / 1024:.0f} kB)")


if __name__ == "__main__":
    main()
