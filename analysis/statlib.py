"""Statistical methods, written out rather than imported from a convenience wrapper.

Each function returns the estimate together with the quantity needed to judge it:
an interval, a dispersion statistic, or the exact test on which the claim rests.
Nothing here rounds, and nothing here decides. The caller reports what it gets.
"""
from __future__ import annotations

import math

import numpy as np
from scipy import optimize, stats


# --------------------------------------------------------------------------
# proportions and rates
# --------------------------------------------------------------------------
def wilson(k: int, n: int, conf: float = 0.95) -> dict:
    """Wilson score interval for a binomial proportion.

    Preferred over the Wald interval because the attack-rate denominators here
    are small (25 and 49) and Wald is known to undercover badly at small n.
    """
    if n == 0:
        return {"p": None, "lo": None, "hi": None, "k": k, "n": n}
    z = stats.norm.ppf(1 - (1 - conf) / 2)
    p = k / n
    d = 1 + z**2 / n
    centre = (p + z**2 / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / d
    return {"p": p, "lo": max(0.0, centre - half), "hi": min(1.0, centre + half), "k": k, "n": n}


def clopper_pearson(k: int, n: int, conf: float = 0.95) -> dict:
    """Exact binomial interval. Reported alongside Wilson where n is very small."""
    if n == 0:
        return {"p": None, "lo": None, "hi": None}
    a = 1 - conf
    lo = 0.0 if k == 0 else stats.beta.ppf(a / 2, k, n - k + 1)
    hi = 1.0 if k == n else stats.beta.ppf(1 - a / 2, k + 1, n - k)
    return {"p": k / n, "lo": float(lo), "hi": float(hi)}


def poisson_rate(count: int, person_years: float, per: int = 100_000, conf: float = 0.95) -> dict:
    """Incidence rate with exact Poisson (chi-square) confidence limits."""
    if person_years <= 0:
        return {"rate": None, "lo": None, "hi": None}
    a = 1 - conf
    lo = 0.0 if count == 0 else stats.chi2.ppf(a / 2, 2 * count) / 2
    hi = stats.chi2.ppf(1 - a / 2, 2 * (count + 1)) / 2
    f = per / person_years
    return {"rate": count * f, "lo": lo * f, "hi": hi * f, "count": count, "person_years": person_years}


# --------------------------------------------------------------------------
# exact tests
# --------------------------------------------------------------------------
def fisher_exact_2x2(a: int, b: int, c: int, d: int) -> dict:
    """Fisher's exact test on a 2x2 table, with the odds ratio and its exact limits.

    Layout:
        a = exposed with outcome      b = exposed without outcome
        c = unexposed with outcome    d = unexposed without outcome

    Used here for a table with a zero cell, where the chi-square approximation
    does not hold and the odds ratio is not finite. The p-value is the reportable
    quantity; the odds ratio is returned only so its non-finiteness is visible.
    """
    table = [[a, b], [c, d]]
    odds, p = stats.fisher_exact(table, alternative="two-sided")
    result = stats.contingency.odds_ratio(table, kind="conditional")
    ci = result.confidence_interval(confidence_level=0.95)
    return {
        "table": table,
        "p": float(p),
        "odds_ratio": None if not np.isfinite(odds) else float(odds),
        "odds_ratio_conditional": None if not np.isfinite(result.statistic) else float(result.statistic),
        "ci_lo": None if not np.isfinite(ci.low) else float(ci.low),
        "ci_hi": None if not np.isfinite(ci.high) else float(ci.high),
        "n": a + b + c + d,
    }


def permutation_rank_p(scores: np.ndarray, outcome: np.ndarray, n_perm: int = 200_000, seed: int = 11) -> dict:
    """Exact permutation p-value for the rank position of the outcome premises.

    The question is narrower than Fisher's: given the observed score vector, how
    often would two premises drawn at random both land at the top of the ranking?
    Enumerated exactly when the number of arrangements is small, which it is here.
    """
    scores = np.asarray(scores, dtype=float)
    outcome = np.asarray(outcome, dtype=bool)
    n, k = len(scores), int(outcome.sum())
    observed = scores[outcome].mean()
    from itertools import combinations

    idx = range(n)
    total = math.comb(n, k)
    at_least = sum(1 for c in combinations(idx, k) if scores[list(c)].mean() >= observed)
    return {
        "observed_mean_score": float(observed),
        "n_arrangements": int(total),
        "n_at_least": int(at_least),
        "p": at_least / total,
        "exact": True,
    }


# --------------------------------------------------------------------------
# scale reliability
# --------------------------------------------------------------------------
def cronbach_alpha(items: np.ndarray) -> dict:
    """Cronbach's alpha with a Feldt confidence interval.

    items is premises x domains. Alpha is reported here to characterise the
    instrument, not to endorse it: at 13 premises and 6 domains the interval is
    wide enough that alpha cannot settle any question on its own, and that width
    is the point worth publishing.
    """
    x = np.asarray(items, dtype=float)
    n_sub, k = x.shape
    item_var = x.var(axis=0, ddof=1)
    total_var = x.sum(axis=1).var(ddof=1)
    if total_var == 0:
        return {"alpha": None, "k": k, "n": n_sub}
    alpha = (k / (k - 1)) * (1 - item_var.sum() / total_var)
    # Feldt (1965): (1 - alpha) follows a scaled F distribution.
    df1, df2 = n_sub - 1, (n_sub - 1) * (k - 1)
    lo = 1 - (1 - alpha) * stats.f.ppf(0.975, df1, df2)
    hi = 1 - (1 - alpha) * stats.f.ppf(0.025, df1, df2)
    return {
        "alpha": float(alpha),
        "lo": float(lo),
        "hi": float(hi),
        "k": int(k),
        "n": int(n_sub),
        "total_variance": float(total_var),
        "item_variance_sum": float(item_var.sum()),
    }


def item_analysis(items: np.ndarray, names: list[str]) -> list[dict]:
    """Corrected item-total correlation and alpha-if-deleted for each domain.

    The corrected correlation removes the item from its own total, which is the
    only version that is interpretable: the uncorrected one is inflated by the
    item's own contribution.
    """
    x = np.asarray(items, dtype=float)
    n_sub, k = x.shape
    out = []
    for j in range(k):
        rest = np.delete(x, j, axis=1)
        rest_total = rest.sum(axis=1)
        col = x[:, j]
        if col.std(ddof=1) == 0 or rest_total.std(ddof=1) == 0:
            r = None
        else:
            r = float(np.corrcoef(col, rest_total)[0, 1])
        alpha_del = cronbach_alpha(rest)["alpha"] if k > 2 else None
        out.append(
            {
                "domain": names[j],
                "mean": float(col.mean()),
                "sd": float(col.std(ddof=1)),
                "min": float(col.min()),
                "max": float(col.max()),
                "item_total_r": r,
                "alpha_if_deleted": alpha_del,
                "distinct_levels": int(len(np.unique(col))),
            }
        )
    return out


# --------------------------------------------------------------------------
# endemic channel / aberration thresholds
# --------------------------------------------------------------------------
def endemic_channel(baseline: np.ndarray, k_alert: float = 1.0, k_epidemic: float = 2.0) -> dict:
    """Mean-plus-k-standard-deviation thresholds on a baseline count series.

    This reproduces the Malaysian district convention: the alert line is the
    baseline mean plus one standard deviation and the epidemic line is the mean
    plus two. It is a Gaussian rule applied to counts, which is its own
    limitation and is reported as such rather than corrected silently.
    """
    b = np.asarray(baseline, dtype=float)
    b = b[~np.isnan(b)]
    if len(b) == 0:
        return {"mean": None, "sd": None, "alert": None, "epidemic": None}
    m, s = float(b.mean()), float(b.std(ddof=1)) if len(b) > 1 else 0.0
    return {
        "mean": m,
        "sd": s,
        "alert": m + k_alert * s,
        "epidemic": m + k_epidemic * s,
        "n_baseline": int(len(b)),
    }


def moving_baseline(matrix: np.ndarray, week: int, half_window: int = 2) -> np.ndarray:
    """Baseline values for one week, pooled across years over a moving window.

    matrix is years x 52. The window wraps at the year boundary, so week 1 draws
    on weeks 51 and 52 of the same baseline years rather than dropping them.
    """
    weeks = [(week - 1 + d) % 52 for d in range(-half_window, half_window + 1)]
    return matrix[:, weeks].ravel()


def dispersion(counts: np.ndarray) -> dict:
    """Variance-to-mean ratio, with a Poisson dispersion test.

    Reported before any Gaussian or Poisson threshold is applied, so that the
    reader can see whether the assumption behind the threshold holds.
    """
    c = np.asarray(counts, dtype=float)
    c = c[~np.isnan(c)]
    m, v = float(c.mean()), float(c.var(ddof=1))
    n = len(c)
    if m == 0:
        return {"mean": m, "var": v, "ratio": None, "p": None, "n": n}
    stat = ((c - m) ** 2).sum() / m
    p = float(stats.chi2.sf(stat, n - 1))
    return {"mean": m, "var": v, "ratio": v / m, "chi2": float(stat), "df": n - 1, "p": p, "n": n}


def negbin_threshold(baseline: np.ndarray, quantile: float = 0.95) -> dict:
    """Upper quantile of a negative binomial fitted to the baseline counts.

    Offered as the alternative to the mean-plus-SD rule when the counts are
    overdispersed, which they are. Fitted by maximum likelihood on the
    mean-dispersion parameterisation.
    """
    b = np.asarray(baseline, dtype=float)
    b = b[~np.isnan(b)]
    if len(b) < 3 or b.mean() == 0:
        return {"threshold": None, "mu": None, "alpha": None}
    mu = b.mean()

    def nll(log_alpha):
        alpha = math.exp(log_alpha[0])
        r = 1.0 / alpha
        p = r / (r + mu)
        return -stats.nbinom.logpmf(b, r, p).sum()

    fit = optimize.minimize(nll, x0=[0.0], method="Nelder-Mead")
    alpha = float(math.exp(fit.x[0]))
    r = 1.0 / alpha
    p = r / (r + mu)
    return {
        "threshold": float(stats.nbinom.ppf(quantile, r, p)),
        "mu": float(mu),
        "alpha": alpha,
        "quantile": quantile,
        "converged": bool(fit.success),
    }


# --------------------------------------------------------------------------
# design for a prospective evaluation
# --------------------------------------------------------------------------
def fisher_power(p_high: float, p_low: float, n_high: int, n_low: int, n_sim: int = 20_000, seed: int = 7) -> float:
    """Power of Fisher's exact test at alpha = 0.05, by simulation.

    Used to size the prospective evaluation that the retrospective comparison
    cannot substitute for. Simulation rather than a closed form because the
    exact test's discreteness makes normal approximations optimistic at these
    sample sizes.
    """
    rng = np.random.default_rng(seed)
    hi = rng.binomial(n_high, p_high, n_sim)
    lo = rng.binomial(n_low, p_low, n_sim)
    hits = 0
    cache: dict[tuple[int, int], float] = {}
    for a, c in zip(hi, lo):
        key = (int(a), int(c))
        if key not in cache:
            cache[key] = stats.fisher_exact(
                [[a, n_high - a], [c, n_low - c]], alternative="two-sided"
            )[1]
        if cache[key] < 0.05:
            hits += 1
    return hits / n_sim


def required_n_per_arm(p_high: float, p_low: float, target: float = 0.80, lo: int = 5, hi: int = 400) -> dict:
    """Smallest equal arm size reaching the target power, by bisection on simulation."""
    best = None
    while lo <= hi:
        mid = (lo + hi) // 2
        power = fisher_power(p_high, p_low, mid, mid, n_sim=4000)
        if power >= target:
            best = (mid, power)
            hi = mid - 1
        else:
            lo = mid + 1
    if best is None:
        return {"n_per_arm": None, "power": None, "p_high": p_high, "p_low": p_low}
    n, _ = best
    return {
        "n_per_arm": int(n),
        "power": float(fisher_power(p_high, p_low, n, n, n_sim=20_000)),
        "p_high": p_high,
        "p_low": p_low,
        "target": target,
    }
