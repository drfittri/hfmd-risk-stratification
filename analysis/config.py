"""Shared paths, constants and de-identification policy.

The raw extract never leaves the machine. Only aggregate outputs are written to
docs/data, and every one of them passes through the export guard in privacy.py.

The eNotifikasi export schema here is the same 131-field layout as the dengue
extract analysed in the companion repository, so the identifier policy is
carried over unchanged rather than rewritten.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"                 # gitignored working area
DOCS = ROOT / "docs"                   # GitHub Pages root
DATA_OUT = DOCS / "data"               # published aggregate JSON
DELIVERABLE = ROOT / "deliverable"

_DRIVE = Path(
    "/Users/fittri/Library/CloudStorage/GoogleDrive-fittri.fahmi@gmail.com/"
    "My Drive/PKD Kuala Krai/HFMD Kuala Krai"
)

# Record-level notification extracts.
#   RAW_HISTORIC covers 2016 to 2022 week 21; only its 2016-2021 rows are used.
#   RAW_2022 covers 2022 to week 35 and supersedes the historic file for 2022.
# The two overlap on 398 notification numbers, deduplicated on 'Notifikasi no'.
RAW_HISTORIC = _DRIVE / "Analisa HFMD PKD Kuala Krai.xls"
RAW_HISTORIC_SHEET = "Raw 2016-2022 (ME 21)"
RAW_2022 = _DRIVE / "HFMD 22 up to ME 35.xlsx"
RAW_2022_SHEET = "Sheet1"

# The district's own threshold workbook. Read to reproduce the published alert
# and epidemic lines as built, not to source case counts.
THRESHOLD_XLS = _DRIVE / "2022 dan analisa HFMD.xls"
THRESHOLD_STATIC_SHEET = "static mean"
THRESHOLD_MOVING_SHEET = "moving mean"

# The district's descriptive pivot of registered cases by epidemiological week.
BASELINE_PIVOT = _DRIVE / "Analisa HFMD PKD Kuala Krai.xls"
BASELINE_PIVOT_SHEET = "Kes daftar by ME (5 tahun)"

# The risk instrument: per-premise scoring blocks and the summary listing.
RISK_XLSX = _DRIVE / "risk profile calculation pkdkk siap.xlsx"
RISK_SHEET_SCHOOL = "TASKA,PRASEKOLAH,PASTI,SEKOLAH"
RISK_SHEET_MARKET = "PASARAYA"

DISTRICT = "Kuala Krai"
STATE = "Kelantan"

# District population, from the district risk profile report (2022).
DISTRICT_POPULATION = 136_200

# Baseline years available at record level. 2022 is the observed year.
BASELINE_YEARS = (2016, 2017, 2018, 2019, 2020, 2021)
OBSERVED_YEAR = 2022

# The district's threshold workbook builds its "5-year" baseline from these five
# years and holds 2018 out in a side column. 2018 is the largest year on record
# and its exclusion is consistent with endemic-channel practice, which removes
# epidemic years from the expected-range baseline. The exclusion is reproduced
# as built and tested as a sensitivity analysis rather than assumed correct.
BASELINE_YEARS_AS_BUILT = (2016, 2017, 2019, 2020, 2021)
BASELINE_YEAR_EXCLUDED = 2018

# 2022 record-level data runs to week 35. Weeks beyond this are not observed.
OBSERVED_WEEK_MAX = 35

# The instrument's six domains, in the order they appear on the form, with the
# English gloss used on the dashboard. Each is scored 1 (low), 2 (medium) or
# 3 (high), so a premise total runs 6 to 18.
DOMAINS = [
    ("Kawasan sempit", "Confined floor area"),
    ("Percampuran pelajar", "Mixing between groups"),
    ("Ventilasi", "Ventilation"),
    ("Keadaan dan bilangan tandas", "Toilet condition and number"),
    ("Bilangan pelajar ramai", "Enrolment size"),
    ("Gatekeeping", "Entry screening (gatekeeping)"),
]
DOMAIN_MIN, DOMAIN_MAX = 1, 3
SCORE_MIN, SCORE_MAX = 6, 18

# Classification breakpoints as implemented in the workbook's lookup table:
# a total below 7 is low, 7 to 12 is medium, 13 and above is high.
RISK_BREAKS = {"low": (6, 6), "medium": (7, 12), "high": (13, 18)}

# The instrument was authored on this date, recorded in the workbook and report
# document metadata. Both clusters below precede it. This ordering is the single
# most important fact about what the instrument can and cannot claim.
INSTRUMENT_AUTHORED = "2022-06-16"

# The district's enumerated frame of premises at risk, from the risk profile
# report. Only the childcare and school category was scored.
FRAME = [
    ("Taska / Prasekolah / Nurseri / PASTI / Tabika / Sekolah rendah", 98, 13),
    ("Masjid dan surau", 51, 0),
    ("Pasaraya", 4, 4),
    ("Taman permainan umum", 3, 0),
]
FRAME_SCORED_CATEGORY = "Taska / Prasekolah / Nurseri / PASTI / Tabika / Sekolah rendah"

# The two cluster investigations of April 2022, from the outbreak reports.
# 'exposed' is the denominator enumerated by active case detection at the
# premise; 'cases' is the number meeting the outbreak case definition.
CLUSTERS = [
    {
        "premise": "PASTI ASHOBRI",
        "declared": "2022-04-12",
        "cases": 7,
        "exposed": 49,
        "source": "Laporan Akhir Wabak HFMD Pasti As-Shobri",
    },
    {
        "premise": "TABIKA KEMAS HJ ABDULLAH BATU JONG",
        "declared": "2022-04-21",
        "cases": 4,
        "exposed": 25,
        "source": "Laporan Awal Kluster HFMD Tabika Haji Abdullah, Batu Jong",
    },
]

# Small-cell suppression threshold. Any published cell below this is withheld.
MIN_CELL = 5

# Columns that directly or indirectly identify a person. Dropped in 01_prepare.py
# before anything else happens. Kept as an explicit list so the intent is
# auditable.
IDENTIFYING_COLUMNS = [
    "Nama Pesakit",
    "No Pengenalan/No Dokumen Perjalanan Pesakit",
    "No Pengenalan/No Dokumen Perjalanan IbuBapa/Penjaga",
    "Nama IbuBapa/Penjag",
    "Tarikh Lahir",
    "Alamat semasa/kejadian",
    "Alamat Lengkap (Kemudahan Kesihatan)",
    "Alamat Pekerjaan/Institusi/dll",
    "Poskod",
    "No Tel Alamat semasa",
    "No Tel Pekerjaan",
    "No Bimbit Pekerjaan",
    "Email Pekerjaan",
    "Nama doktor",
    "No Tel (doktor)",
    "No Fax (doktor)",
    "Email (doktor)",
    "No Daftar Rawatan",
    "No./Nama Wad / Klinik",
    "Komen",
    "Maklumat klinikal relevan yang lain",
    "Notifikasi Oleh",
    "Disemak Oleh",
    "Dibatal Oleh",
    "Rekod Dibuat Oleh",
    "Diubah Oleh",
    "Didaftarkan Oleh",
    "Nama Pekerjaan",
    "Latitude (RSO)",
    "Longitude (RSO)",
    "Latitude (WGS)",
    "Longitude (WGS)",
    "No Siri Notifikasi",
    "Tarikh Mati",
]

# Any published JSON whose keys match one of these fails the export guard.
# Matched on word boundaries so that "age_specific_rates" does not trip the
# identity card pattern.
FORBIDDEN_KEY_PATTERNS = [
    r"\bnama\b",
    r"\bpengenalan\b",
    r"\balamat\b",
    r"\bno_tel\b",
    r"\btelefon\b",
    r"\bemail\b",
    r"\blahir\b",
    r"\bic\b",
    r"\bnric\b",
    r"\bpatient_key\b",
    r"\blatitude\b",
    r"\blongitude\b",
    r"\bhousehold\b",
]

# Premise names are published. A childcare centre is an institution rather than
# a person, its risk classification was communicated to it by the health office,
# and the two cluster premises are already named in outbreak reports circulated
# to the state health department. No premise cell carries a count below the
# suppression threshold except the two clusters, whose counts are already public.
PUBLISH_PREMISE_NAMES = True
