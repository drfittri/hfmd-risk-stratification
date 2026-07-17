"""Stage 2. Compute every published number and write docs/data/data.json.

Nothing on the dashboard is typed in by hand. If a number appears on the page it
is produced here, and it passes the export guard in privacy.py before it lands.

The argument the output has to support, in order:

  1. The instrument exists, is internally coherent, and separates premises.
  2. It has been applied to 13 of the district's 98 childcare premises. A
     targeting tool cannot rank what it has not scored.
  3. Its apparent validation is an artefact of ordering: it was authored two
     months after the two clusters it appears to identify.
  4. The thresholds it sits alongside carry a formula inconsistency and a
     distributional assumption that the counts do not support.
  5. What follows from all of that.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))

import config as C
import privacy
import statlib as S

GLOSS = [g for _, g in C.DOMAINS]


# --------------------------------------------------------------------------
# instrument
# --------------------------------------------------------------------------
def instrument_block(inst: pd.DataFrame) -> dict:
    items = inst[GLOSS].to_numpy(dtype=float)
    alpha = S.cronbach_alpha(items)
    items_analysis = S.item_analysis(items, GLOSS)

    dist = (
        inst["recomputed_total"].value_counts().sort_index().rename_axis("score").reset_index(name="n")
    )

    premises = []
    for _, r in inst.sort_values("recomputed_total", ascending=False).iterrows():
        premises.append(
            {
                "premise": r["premise"].title(),
                "domains": {g: int(r[g]) for g in GLOSS},
                "total": int(r["recomputed_total"]),
                "risk_class": r["risk_class"],
                "clustered_2022": bool(r["clustered_2022"]),
            }
        )

    # Spearman between each domain and the total, as a second read on which
    # domains carry the ranking. Reported next to the item-total correlation
    # rather than instead of it.
    from scipy import stats as sps

    for it in items_analysis:
        col = inst[it["domain"]].to_numpy(dtype=float)
        tot = inst["recomputed_total"].to_numpy(dtype=float)
        if col.std() == 0:
            it["spearman_with_total"] = None
        else:
            it["spearman_with_total"] = float(sps.spearmanr(col, tot).statistic)

    return {
        "premises": premises,
        "domains": items_analysis,
        "alpha": alpha,
        "score_distribution": dist.to_dict("records"),
        "score_range_possible": [C.SCORE_MIN, C.SCORE_MAX],
        "score_range_observed": [int(inst["recomputed_total"].min()), int(inst["recomputed_total"].max())],
        "breaks": {k: list(v) for k, v in C.RISK_BREAKS.items()},
        "class_counts": inst["risk_class"].value_counts().to_dict(),
        "authored": C.INSTRUMENT_AUTHORED,
        "n_premises": int(len(inst)),
        "n_domains": len(GLOSS),
        "stated_vs_recomputed_mismatches": int((inst["recomputed_total"] != inst["stated_total"]).sum()),
    }


# --------------------------------------------------------------------------
# coverage of the frame
# --------------------------------------------------------------------------
def coverage_block(inst: pd.DataFrame) -> dict:
    rows = []
    for cat, enumerated, scored in C.FRAME:
        rows.append(
            {
                "category": cat,
                "enumerated": enumerated,
                "scored": scored,
                "pct_scored": 100 * scored / enumerated if enumerated else None,
            }
        )
    total_enum = sum(e for _, e, _ in C.FRAME)
    total_scored = sum(s for _, _, s in C.FRAME)

    n_scored = int(len(inst))
    n_frame = dict((c, e) for c, e, _ in C.FRAME)[C.FRAME_SCORED_CATEGORY]
    n_unscored = n_frame - n_scored

    # How many high-risk premises might the unscored remainder hold? Two
    # estimates, because the 13 scored premises are not a random sample of the
    # 98: they include the two premises selected by having had an outbreak.
    #
    #   all_scored  uses 2/13 and is biased upward by that selection.
    #   excl_clusters uses 0/11 after removing the two cluster premises, and is
    #                 the conservative read.
    n_high = int((inst["risk_class"] == "high").sum())
    p_all = S.wilson(n_high, n_scored)
    non_cluster = inst[~inst["clustered_2022"]]
    p_excl = S.wilson(int((non_cluster["risk_class"] == "high").sum()), int(len(non_cluster)))

    def project(p: dict) -> dict:
        if p["p"] is None:
            return {"point": None, "lo": None, "hi": None}
        return {
            "point": p["p"] * n_unscored,
            "lo": p["lo"] * n_unscored,
            "hi": p["hi"] * n_unscored,
        }

    return {
        "frame": rows,
        "total_enumerated": total_enum,
        "total_scored": total_scored,
        "scored_category": C.FRAME_SCORED_CATEGORY,
        "n_frame": n_frame,
        "n_scored": n_scored,
        "n_unscored": n_unscored,
        "pct_scored": 100 * n_scored / n_frame,
        "high_risk_prevalence_all": p_all,
        "high_risk_prevalence_excl_clusters": p_excl,
        "projected_high_risk_unscored_all": project(p_all),
        "projected_high_risk_unscored_excl_clusters": project(p_excl),
    }


# --------------------------------------------------------------------------
# burden
# --------------------------------------------------------------------------
def burden_block(n: pd.DataFrame) -> dict:
    by_year = []
    for y in list(C.BASELINE_YEARS) + [C.OBSERVED_YEAR]:
        sub = n[n["year"] == y]
        reg = int(sub["registered"].sum())
        rate = S.poisson_rate(reg, C.DISTRICT_POPULATION)
        by_year.append(
            {
                "year": int(y),
                "notifications": int(len(sub)),
                "registered": reg,
                "registration_pct": 100 * reg / len(sub) if len(sub) else None,
                "rate_per_100k": rate["rate"],
                "rate_lo": rate["lo"],
                "rate_hi": rate["hi"],
                "partial": bool(y == C.OBSERVED_YEAR),
            }
        )

    baseline_reg = [r["registered"] for r in by_year if r["year"] in C.BASELINE_YEARS]
    obs = next(r for r in by_year if r["year"] == C.OBSERVED_YEAR)

    # Age. HFMD is a disease of preschool children and the district holds no
    # age-structured denominator, so the distribution is reported and the
    # age-specific rate is not.
    age = n["age_years"].dropna()
    # Single years to 6, because that is where the disease sits and where the
    # childcare frame applies; wider bands above, where counts are thin.
    bands = [
        (0, 1, "<1"), (1, 2, "1"), (2, 3, "2"), (3, 4, "3"), (4, 5, "4"),
        (5, 6, "5"), (6, 7, "6"), (7, 12, "7–11"), (12, 120, "12+"),
    ]
    age_hist = []
    for lo, hi, label in bands:
        k = int(((age >= lo) & (age < hi)).sum())
        age_hist.append(
            {
                "band": label,
                "lo": lo,
                "n": k,
                "suppressed": k < C.MIN_CELL and k > 0,
            }
        )

    def counts(col: str) -> list[dict]:
        vc = n[col].value_counts(dropna=False)
        out = []
        for k, v in vc.items():
            label = "Not recorded" if (pd.isna(k) or k is pd.NA) else str(k)
            out.append({"label": label, "n": int(v), "pct": 100 * int(v) / len(n)})
        return out

    obs_year = n[n["year"] == C.OBSERVED_YEAR]
    return {
        "by_year": by_year,
        "baseline_mean_registered": float(np.mean(baseline_reg)),
        "observed_registered": obs["registered"],
        "observed_vs_baseline_ratio": obs["registered"] / float(np.mean(baseline_reg)),
        "age": {
            "hist": age_hist,
            "median": float(age.median()),
            "q1": float(age.quantile(0.25)),
            "q3": float(age.quantile(0.75)),
            "max": float(age.max()),
            "n": int(len(age)),
            "pct_under_7": 100 * float((age < 7).mean()),
        },
        "sex": counts("sex"),
        "mukim": counts("mukim"),
        "facility_type": counts("facility_type"),
        "detection": [
            {**d, "pct_2022": 100 * int((obs_year["detection"] == d["label"]).sum()) / len(obs_year)}
            for d in counts("detection")
        ],
        "detection_2022": [
            {"label": str(k), "n": int(v), "pct": 100 * int(v) / len(obs_year)}
            for k, v in obs_year["detection"].value_counts().items()
        ],
        "n_total": int(len(n)),
        "n_registered": int(n["registered"].sum()),
        "years": [int(min(C.BASELINE_YEARS)), int(C.OBSERVED_YEAR)],
    }


# --------------------------------------------------------------------------
# thresholds
# --------------------------------------------------------------------------
def week_matrix(n: pd.DataFrame, years: tuple[int, ...]) -> np.ndarray:
    """years x 52 matrix of registered cases by registration week."""
    m = np.zeros((len(years), 52))
    reg = n[n["registered"]]
    for i, y in enumerate(years):
        sub = reg[reg["reg_year"] == y]
        vc = sub["reg_week"].value_counts()
        for w, c in vc.items():
            if pd.notna(w) and 1 <= int(w) <= 52:
                m[i, int(w) - 1] = c
    return m


def thresholds_block(n: pd.DataFrame) -> dict:
    as_built_years = C.BASELINE_YEARS_AS_BUILT
    all_years = C.BASELINE_YEARS

    m_built = week_matrix(n, as_built_years)
    m_all = week_matrix(n, all_years)

    # Static rule: one flat mean and SD over every baseline week, which is what
    # the district's 'static mean' sheet computes.
    static_built = S.endemic_channel(m_built.ravel())
    static_all = S.endemic_channel(m_all.ravel())

    # Moving rule: a +/- 2 week window pooled across baseline years, wrapping at
    # the year boundary.
    moving = []
    for w in range(1, 53):
        b = S.moving_baseline(m_built, w, half_window=2)
        ch = S.endemic_channel(b)
        # The district's moving sheet computes the epidemic line as twice the
        # alert line. Both are carried so the difference is visible rather than
        # asserted.
        official_epidemic = 2 * ch["alert"] if ch["alert"] is not None else None
        moving.append(
            {
                "week": w,
                "mean": ch["mean"],
                "sd": ch["sd"],
                "alert": ch["alert"],
                "epidemic_mean_plus_2sd": ch["epidemic"],
                "epidemic_as_built": official_epidemic,
                "gap": (official_epidemic - ch["epidemic"]) if official_epidemic is not None else None,
            }
        )

    # Observed 2022, by registration week, against the moving lines.
    reg22 = n[(n["registered"]) & (n["reg_year"] == C.OBSERVED_YEAR)]
    obs = np.zeros(52)
    for w, c in reg22["reg_week"].value_counts().items():
        if pd.notna(w) and 1 <= int(w) <= 52:
            obs[int(w) - 1] = c

    series = []
    n_alert = n_epi_built = n_epi_correct = 0
    for i, w in enumerate(range(1, 53)):
        row = moving[i]
        observed = obs[i] if w <= C.OBSERVED_WEEK_MAX else None
        crossed_alert = observed is not None and observed > row["alert"]
        crossed_built = observed is not None and observed > row["epidemic_as_built"]
        crossed_correct = observed is not None and observed > row["epidemic_mean_plus_2sd"]
        n_alert += bool(crossed_alert)
        n_epi_built += bool(crossed_built)
        n_epi_correct += bool(crossed_correct)
        series.append(
            {
                "week": w,
                "observed": None if observed is None else int(observed),
                "alert": row["alert"],
                "epidemic_as_built": row["epidemic_as_built"],
                "epidemic_mean_plus_2sd": row["epidemic_mean_plus_2sd"],
                "crossed_alert": crossed_alert,
                "crossed_epidemic_as_built": crossed_built,
                "crossed_epidemic_correct": crossed_correct,
            }
        )

    first_alert = next((s["week"] for s in series if s["crossed_alert"]), None)
    first_epi_built = next((s["week"] for s in series if s["crossed_epidemic_as_built"]), None)
    first_epi_correct = next((s["week"] for s in series if s["crossed_epidemic_correct"]), None)

    disp = S.dispersion(m_built.ravel())
    nb = S.negbin_threshold(m_built.ravel(), quantile=0.95)

    # The as-built epidemic line exceeds the mean-plus-two-SD line by exactly the
    # baseline mean, since 2(m+s) - (m+2s) = m. Verified numerically rather than
    # left as algebra.
    gaps = [r["gap"] for r in moving if r["gap"] is not None]
    means = [r["mean"] for r in moving if r["mean"] is not None]
    gap_equals_mean = bool(np.allclose(gaps, means, atol=1e-9))

    return {
        "static_as_built": static_built,
        "static_including_2018": static_all,
        "static_rounded": {
            "alert": float(np.round(static_built["alert"])),
            "epidemic": float(np.round(static_built["epidemic"])),
        },
        "moving": moving,
        "series_2022": series,
        "excluded_year": C.BASELINE_YEAR_EXCLUDED,
        "baseline_years_as_built": list(as_built_years),
        "baseline_years_all": list(all_years),
        "excluded_year_share": {
            "cases": int(week_matrix(n, (C.BASELINE_YEAR_EXCLUDED,)).sum()),
            "pct_of_baseline_period": 100
            * float(week_matrix(n, (C.BASELINE_YEAR_EXCLUDED,)).sum())
            / float(m_all.sum()),
        },
        "weeks_crossing_alert": n_alert,
        "weeks_crossing_epidemic_as_built": n_epi_built,
        "weeks_crossing_epidemic_correct": n_epi_correct,
        "weeks_observed": int(C.OBSERVED_WEEK_MAX),
        "first_alert_week": first_alert,
        "first_epidemic_week_as_built": first_epi_built,
        "first_epidemic_week_correct": first_epi_correct,
        "dispersion": disp,
        "negbin": nb,
        "gap_equals_baseline_mean": gap_equals_mean,
        "cluster_declaration_weeks": [
            {"premise": c["premise"].title(), "week": int(pd.Timestamp(c["declared"]).isocalendar().week), "declared": c["declared"]}
            for c in C.CLUSTERS
        ],
    }


# --------------------------------------------------------------------------
# validation
# --------------------------------------------------------------------------
def validation_block(inst: pd.DataFrame) -> dict:
    high = inst["risk_class"] == "high"
    clustered = inst["clustered_2022"]
    a = int((high & clustered).sum())
    b = int((high & ~clustered).sum())
    c = int((~high & clustered).sum())
    d = int((~high & ~clustered).sum())
    fisher = S.fisher_exact_2x2(a, b, c, d)

    perm = S.permutation_rank_p(
        inst["recomputed_total"].to_numpy(dtype=float), inst["clustered_2022"].to_numpy(dtype=bool)
    )

    clusters = []
    for cl in C.CLUSTERS:
        w = S.wilson(cl["cases"], cl["exposed"])
        cp = S.clopper_pearson(cl["cases"], cl["exposed"])
        row = inst[inst["premise"] == cl["premise"]]
        clusters.append(
            {
                "premise": cl["premise"].title(),
                "declared": cl["declared"],
                "cases": cl["cases"],
                "exposed": cl["exposed"],
                "attack_rate": w["p"],
                "wilson_lo": w["lo"],
                "wilson_hi": w["hi"],
                "exact_lo": cp["lo"],
                "exact_hi": cp["hi"],
                "score": int(row["recomputed_total"].iloc[0]) if len(row) else None,
                "days_before_instrument": int(
                    (pd.Timestamp(C.INSTRUMENT_AUTHORED) - pd.Timestamp(cl["declared"])).days
                ),
            }
        )

    # Comparison of the two attack rates, for completeness. Two premises is not
    # a comparison that can settle anything; the test is reported so that its
    # width is on the page.
    ar = S.fisher_exact_2x2(
        C.CLUSTERS[0]["cases"],
        C.CLUSTERS[0]["exposed"] - C.CLUSTERS[0]["cases"],
        C.CLUSTERS[1]["cases"],
        C.CLUSTERS[1]["exposed"] - C.CLUSTERS[1]["cases"],
    )

    # What a prospective evaluation would need. The outcome is a premise-season
    # cluster, not an individual infection. Two clusters among 98 premises in
    # 2022 gives a baseline premise-season risk of about 2%.
    base_rate = len(C.CLUSTERS) / dict((c, e) for c, e, _ in C.FRAME)[C.FRAME_SCORED_CATEGORY]
    scenarios = []
    for p_hi, p_lo in [(0.15, 0.05), (0.20, 0.05), (0.10, 0.02), (0.25, 0.05)]:
        n_arm = S.required_n_per_arm(p_hi, p_lo)
        scenarios.append(
            {
                "p_high": p_hi,
                "p_low": p_lo,
                "n_per_arm": n_arm["n_per_arm"],
                "power": n_arm["power"],
                "total_premises": None if n_arm["n_per_arm"] is None else 2 * n_arm["n_per_arm"],
                "districts_needed": None
                if n_arm["n_per_arm"] is None
                else 2 * n_arm["n_per_arm"] / dict((c, e) for c, e, _ in C.FRAME)[C.FRAME_SCORED_CATEGORY],
            }
        )

    power_at_98 = S.fisher_power(0.15, 0.05, 15, 83)

    return {
        "fisher": fisher,
        "permutation": perm,
        "clusters": clusters,
        "attack_rate_comparison": ar,
        "instrument_authored": C.INSTRUMENT_AUTHORED,
        "baseline_premise_season_risk": base_rate,
        "power_scenarios": scenarios,
        "power_single_district": power_at_98,
        "n_high": int(high.sum()),
        "n_not_high": int((~high).sum()),
    }


# --------------------------------------------------------------------------
# targeting
# --------------------------------------------------------------------------
def targeting_block(inst: pd.DataFrame, coverage: dict) -> dict:
    ranked = inst.sort_values(["recomputed_total", "premise"], ascending=[False, True]).reset_index(drop=True)
    rows = []
    for i, r in ranked.iterrows():
        rows.append(
            {
                "rank": int(i + 1),
                "premise": r["premise"].title(),
                "total": int(r["recomputed_total"]),
                "risk_class": r["risk_class"],
                "clustered_2022": bool(r["clustered_2022"]),
            }
        )

    # Capacity curve over the scored premises only, which is the honest extent
    # of what the instrument can order today.
    capacity = []
    n_scored = len(ranked)
    for k in range(0, n_scored + 1):
        top = ranked.head(k)
        capacity.append(
            {
                "visits": k,
                "clusters_covered": int(top["clustered_2022"].sum()),
                "pct_scored_covered": 100 * k / n_scored,
                "pct_frame_covered": 100 * k / coverage["n_frame"],
            }
        )

    return {
        "ranked": rows,
        "capacity": capacity,
        "n_scored": n_scored,
        "n_frame": coverage["n_frame"],
        "n_unscored": coverage["n_unscored"],
        "max_frame_coverage_pct": 100 * n_scored / coverage["n_frame"],
    }


# --------------------------------------------------------------------------
def main() -> None:
    n = pd.read_parquet(C.BUILD / "notifications.parquet")
    inst = pd.read_parquet(C.BUILD / "instrument.parquet")

    coverage = coverage_block(inst)
    payload = {
        "meta": {
            "district": C.DISTRICT,
            "state": C.STATE,
            "population": C.DISTRICT_POPULATION,
            "years": [int(min(C.BASELINE_YEARS)), int(C.OBSERVED_YEAR)],
            "observed_week_max": C.OBSERVED_WEEK_MAX,
            "generated": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "n_notifications": int(len(n)),
            "n_registered": int(n["registered"].sum()),
            "n_premises_scored": int(len(inst)),
            "n_premises_frame": coverage["n_frame"],
            "instrument_authored": C.INSTRUMENT_AUTHORED,
        },
        "instrument": instrument_block(inst),
        "coverage": coverage,
        "burden": burden_block(n),
        "thresholds": thresholds_block(n),
        "validation": validation_block(inst),
        "targeting": targeting_block(inst, coverage),
    }

    out = privacy.safe_write_json(payload, C.DATA_OUT / "data.json")
    size = out.stat().st_size / 1024

    t = payload["thresholds"]
    v = payload["validation"]
    print(f"written {out}  ({size:.0f} kB)")
    print(f"  premises scored        {coverage['n_scored']}/{coverage['n_frame']}  ({coverage['pct_scored']:.1f}%)")
    print(f"  alpha                  {payload['instrument']['alpha']['alpha']:.3f}")
    print(f"  fisher p               {v['fisher']['p']:.4f}")
    print(f"  gap == baseline mean   {t['gap_equals_baseline_mean']}")
    print(f"  dispersion ratio       {t['dispersion']['ratio']:.2f}")
    print(f"  weeks over alert       {t['weeks_crossing_alert']}/{t['weeks_observed']}")


if __name__ == "__main__":
    main()
