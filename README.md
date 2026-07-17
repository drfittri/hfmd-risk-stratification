# HFMD risk stratification · Kuala Krai, Kelantan, 2016–2022

A six-domain risk instrument built by a Malaysian district health office to decide which childcare premises to inspect first, examined as real world evidence and published as an interactive report.

**Dashboard:** https://drfittri.github.io/hfmd-risk-stratification
**One-page deliverable:** [`deliverable/hfmd-kuala-krai-case-study.pdf`](deliverable/hfmd-kuala-krai-case-study.pdf)

> Personal portfolio piece. Aggregate de-identified data. Not an official Ministry of Health publication. Views are my own.

---

## The finding

The district enumerated **98** childcare premises and holds an instrument that scores each on six domains. The instrument is internally consistent (**Cronbach α = 0.80**, 95% CI 0.57–0.93) and it separates: two premises scored 14, the other eleven scored 7 to 12.

It has been applied to **13 of those 98 premises**. An instrument cannot rank a premise it has not scored, so **86.7% of the frame lies outside it**. That is the binding constraint, and it is not a constraint that better calibration fixes.

The instrument's apparent validation does not survive the calendar:

| Finding | Number |
|---|---|
| Both high-risk premises clustered, and no other premise did | Fisher exact p = 0.013; exact permutation p = 0.013 (1 arrangement in 78) |
| But both clusters were investigated **before** the instrument was authored | 65 and 56 days before 2022-06-16 |
| Alert line crossed in 2022 | 18 of 35 observed weeks — a threshold that fires in half of all weeks |
| Epidemic line as built | 2 × (μ + σ) rather than μ + 2σ, placing it exactly μ too high in every week |
| Baseline silently excludes 2018 | The largest year on record: 140 registered cases, 49% of the 2016–2021 period |
| Weekly baseline counts | Variance-to-mean ratio 2.41 (p < 0.001) — neither Poisson nor Gaussian |
| Active case detection, 2022 | 10 of 592 notifications (1.7%) |

The two premises the instrument ranks highest are the two it was written in response to. Whoever scored them had already walked their floor area, ventilation and gatekeeping during an outbreak investigation. The outcome is incorporated into the exposure, so the association is a tautology rather than a prediction — however small the p-value.

**So what:** finish the frame before refining the score; record the ordering in the instrument's own documentation; correct the epidemic-line formula and declare the 2018 exclusion; and evaluate prospectively across pooled districts, because one district of 98 premises reaches power 0.26 against a 15%-versus-5% contrast.

## What is in here

A two-stage pipeline and a static front end. Every number on the dashboard is computed in stage 2 and written to a single aggregate JSON file. Nothing is typed into the page by hand.

```
analysis/
  config.py        paths, constants, the instrument definition, the de-identification policy
  privacy.py       identifier stripping and the export guard
  statlib.py       the statistical methods, written out rather than imported
  01_prepare.py    read the raw extracts, de-identify, derive the analytic tables
  02_analyse.py    compute every published number, write docs/data/data.json
  03_deliverable.py  render the one-page PDF
docs/              GitHub Pages root (index.html, assets/, data/data.json)
build/             gitignored working area; the raw extracts never leave here
deliverable/       the one-page client-style PDF
```

## Methods

| Question | Method |
|---|---|
| What does the instrument measure? | Six domains scored 1–3 per premise, parsed from the scoring blocks rather than the summary listing, and the stated totals checked against recomputed ones (0 mismatches) |
| Does it hang together? | Cronbach's α with Feldt confidence limits; corrected item-total correlations and α-if-deleted per domain |
| How much of the problem does it reach? | Coverage against the district's own enumerated frame; high-risk prevalence projected onto the unscored remainder with Wilson limits, computed twice — with and without the outbreak-selected premises |
| Does a high score predict a cluster? | Fisher's exact test and an exact permutation test on the score vector — then both set aside, because the instrument postdates the outcome |
| How severe were the clusters? | Attack rates with Wilson and Clopper–Pearson limits |
| How much HFMD? | Incidence per 100,000 with exact Poisson limits; registration as the district's case definition |
| Are the thresholds sound? | Endemic channel rebuilt from record-level data on the district's own construction (±2 week window, five baseline years) and compared against the workbook as built; the 2018 exclusion tested as a sensitivity analysis |
| Do the thresholds' assumptions hold? | Variance-to-mean ratio with a χ² dispersion test, fitted before any distributional rule is applied; negative binomial 95th percentile as the alternative |
| What would a real validation need? | Required premises per arm for 80% power, Fisher exact, by simulation |

Dispersion was tested before the Gaussian threshold was reproduced, not after. The mean-plus-SD rule is reported as built and its assumption is reported as failed; both are on the page.

## Verification

The pipeline reproduces the district's own baseline table exactly, from the record-level extract, in every year:

| Year | 2016 | 2017 | 2018 | 2019 | 2020 | 2021 |
|---|---|---|---|---|---|---|
| District pivot | 63 | 25 | 140 | 14 | 17 | 26 |
| Rebuilt here | 63 | 25 | 140 | 14 | 17 | 26 |

The algebraic claim that the as-built epidemic line sits exactly one baseline mean too high — 2(μ+σ) − (μ+2σ) = μ — is verified numerically across all 52 weeks rather than asserted.

## Data

Two record-level eNotifikasi extracts, combined and deduplicated on notification number:

- `Analisa HFMD PKD Kuala Krai.xls` → sheet `Raw 2016-2022 (ME 21)`, contributing 2016–2021
- `HFMD 22 up to ME 35.xlsx` → sheet `Sheet1`, contributing the whole of 2022 to week 35

N = 936 notifications, 760 registered as cases. Alongside these, the risk instrument workbook (13 premises × 6 domains), the district risk profile report (the enumerated frame), and two outbreak investigation reports supplying the cluster case counts and denominators.

One export quirk is worth recording: the extract carries two pairs of registration epidemiological-week fields, and in the second pair the labels are transposed against the data — the column headed `Epid Tahun (Tkh Daftar Notifikasi)` holds week numbers 1–53. The correctly ordered pair is used and the ranges are asserted, so a future extract with a different layout fails loudly rather than silently mixing weeks into years.

## Data governance

The source extracts contain patient names, identity card numbers, guardian names, telephone numbers and household coordinates on real children. None of it is in this repository, and none of it is on the dashboard.

- Direct identifiers are dropped in stage 1 before analysis touches the table (`config.IDENTIFYING_COLUMNS`).
- The deduplication key is a salted hash with a per-run salt, and is dropped before stage 2.
- Household coordinates are never published, in any form.
- Any published cell below 5 is suppressed.
- `safe_write_json` refuses to write output containing an identifier-shaped key, a value matching an identity card, phone or coordinate pattern, or a forbidden field. It raises rather than warns.
- The raw extract paths are outside the repository and `build/` is gitignored.

Premises are named. A childcare centre is an institution rather than a person; its risk classification was communicated to it by the health office; and the two cluster premises are already named in outbreak reports circulated to the state health department.

## Limitations

Stated in full on the dashboard. The load-bearing ones:

- **The instrument cannot be validated on the data that produced it.** Both cluster premises were scored after their outbreaks were investigated. Every association between score and cluster reported here is descriptive.
- Thirteen premises is too few to characterise a scale. α = 0.80 carries a 95% interval of 0.57–0.93, which spans unacceptable to excellent.
- The scored premises are not a random sample of the frame: two were selected by having had an outbreak, so high-risk prevalence among them reads high and any projection inherits that.
- Passive surveillance measures notifications, not infections. HFMD is frequently managed at home and never notified; the 2022 rise partly reflects awareness after two declared clusters.
- No age-structured denominator exists, so no age-specific rate is computed, though 90.7% of cases are under 7.
- No premise-level denominator exists. Enrolment is scored as a severity band, not counted.
- 2022 is partial, running to week 35. Annual figures for 2022 are floors.
- The 2018 exclusion is reproduced, not endorsed. Removing an epidemic year from an endemic-channel baseline is accepted practice; whether 2018 qualified was not documented.

## Reproducing

The raw extracts are not distributed. With them in place at the paths in `config.py`:

```bash
python3 -m venv .venv
./.venv/bin/pip install pandas numpy scipy statsmodels openpyxl xlrd pyarrow matplotlib
./.venv/bin/python analysis/01_prepare.py     # → build/  (gitignored)
./.venv/bin/python analysis/02_analyse.py     # → docs/data/data.json
./.venv/bin/python analysis/03_deliverable.py # → deliverable/*.pdf
python3 -m http.server 8899 --directory docs
```

## Front end

No charting library. Every figure is hand-rolled SVG, so the marks follow the spec, each carries a hover layer and a table view, and the page ships no runtime dependency. Charts size themselves to the cell they occupy and panels render on tab activation, because a figure in a `display:none` panel measures zero.

Colours are CSS custom properties: the three risk classes are ordered levels of one quantity, so they use a single-hue ordinal ramp rather than three categorical colours, and risk class is carried by a text label as well as by colour. The palette is shared unchanged with the companion dengue piece so the two read as one portfolio, and was validated for colour-vision deficiency separation and surface contrast in both light and dark modes.

## Companion piece

[Dengue surveillance analytics, Kuala Krai, 2011–2022](https://github.com/drfittri/dengue-surveillance-analytics) — 5,803 notifications over twelve years, and a November 2014 database change that accounts for most of the apparent trend.

---

Mohd Fittri Fahmi Fauzi · MBBS, DrPH (Epidemiology) candidate · [github.com/drfittri](https://github.com/drfittri)
