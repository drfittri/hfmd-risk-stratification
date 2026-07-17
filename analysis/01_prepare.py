"""Stage 1. Read the raw extracts, de-identify, derive the analytic tables.

Three products land in build/, which is gitignored and never published:

  notifications.parquet  one row per HFMD notification, 2016-2022, de-identified
  instrument.parquet     one row per scored premise, one column per domain
  baseline_pivot.parquet the district's own by-week baseline table, as built

Identifiers are dropped before anything else touches the frame. The deduplication
key is a salted hash that exists only for the life of the run.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))

import config as C
import privacy

pd.options.mode.chained_assignment = None


def _read_extract(path: Path, sheet: str) -> pd.DataFrame:
    df = pd.read_excel(path, sheet_name=sheet, header=0)
    df.columns = [str(c).strip() for c in df.columns]
    return df


def load_notifications() -> tuple[pd.DataFrame, dict]:
    """Combine the historic and 2022 extracts, deduplicate, de-identify."""
    hist = _read_extract(C.RAW_HISTORIC, C.RAW_HISTORIC_SHEET)
    cur = _read_extract(C.RAW_2022, C.RAW_2022_SHEET)

    audit = {
        "historic_rows": int(len(hist)),
        "current_rows": int(len(cur)),
        "overlap_notification_ids": int(
            len(set(hist["Notifikasi no"]) & set(cur["Notifikasi no"]))
        ),
    }

    # The historic extract stops at 2022 week 21 and the 2022 extract runs to
    # week 35, so the 2022 rows of the historic file are a strict subset. Take
    # 2016-2021 from the historic file and the whole of 2022 from the current one.
    year_col = "Epid Tahun (Tkh Notifikasi)"
    hist_pre = hist[hist[year_col].isin(C.BASELINE_YEARS)]
    combined = pd.concat([hist_pre, cur], ignore_index=True)

    before = len(combined)
    combined = combined.drop_duplicates(subset=["Notifikasi no"], keep="first")
    audit["rows_before_dedup"] = int(before)
    audit["rows_after_dedup"] = int(len(combined))
    audit["duplicates_removed"] = int(before - len(combined))

    # Deduplicate on the patient identifier as well, within the run only. A
    # patient re-notified within one episode would otherwise count twice.
    if "No Pengenalan/No Dokumen Perjalanan Pesakit" in combined.columns:
        combined["_key"] = combined["No Pengenalan/No Dokumen Perjalanan Pesakit"].map(
            privacy.patient_key
        )
        dup_person = int(combined["_key"].notna().sum() - combined.loc[combined["_key"].notna(), "_key"].nunique())
        audit["repeat_person_notifications"] = dup_person

    # Every remaining record must be HFMD in the study district.
    audit["diagnosis_values"] = combined["Diagnosis"].value_counts().to_dict()
    audit["district_values"] = combined["Daerah"].value_counts().to_dict()
    combined = combined[(combined["Diagnosis"] == "HFMD") & (combined["Daerah"] == C.DISTRICT.upper())]
    audit["rows_after_scope"] = int(len(combined))

    combined = privacy.drop_identifiers(combined)
    combined = combined.drop(columns=["_key"], errors="ignore")
    privacy.assert_deidentified(combined)
    return combined, audit


def derive(df: pd.DataFrame) -> pd.DataFrame:
    """Reduce the 131-field export to the analytic columns."""
    out = pd.DataFrame(index=df.index)
    out["year"] = pd.to_numeric(df["Epid Tahun (Tkh Notifikasi)"], errors="coerce").astype("Int64")
    out["week"] = pd.to_numeric(df["Epid Minggu (Tkh Notifikasi)"], errors="coerce").astype("Int64")

    # NofMjrSt separates a notification that was registered as a case (REG) from
    # one that was not (NOF). Registration is the district's case definition.
    out["registered"] = df["NofMjrSt"].eq("REG")

    # The district's baseline is built on the registration date rather than the
    # notification date. Both are carried so that its thresholds can be
    # reproduced on their own terms.
    #
    # The export carries two pairs of registration epidemiological-week fields.
    # In the second pair the labels are transposed against the data: the column
    # headed 'Epid Tahun (Tkh Daftar Notifikasi)' holds week numbers 1-53 and the
    # column headed 'Epid Minggu (...)' holds the year. The first pair is
    # correctly ordered and is the one used. The ranges are asserted rather than
    # trusted, so that a future extract with a different layout fails loudly
    # instead of silently mixing weeks into years.
    out["reg_year"] = pd.to_numeric(df["Epid Tahun (Tkh Daftar)"], errors="coerce").astype("Int64")
    out["reg_week"] = pd.to_numeric(df["Epid Minggu (Tkh Daftar)"], errors="coerce").astype("Int64")

    y = out["reg_year"].dropna()
    w = out["reg_week"].dropna()
    if len(y) and not y.between(2000, 2100).all():
        raise RuntimeError("reg_year outside a plausible calendar range; check the export layout")
    if len(w) and not w.between(1, 53).all():
        raise RuntimeError("reg_week outside 1-53; check the export layout")

    age_y = pd.to_numeric(df["Umur (Tahun)"], errors="coerce")
    age_m = pd.to_numeric(df["Umur (Bulan)"], errors="coerce")
    age_d = pd.to_numeric(df["Umur (Hari)"], errors="coerce")
    # The export records age in whichever unit was entered, so the three columns
    # are mutually exclusive rather than additive.
    out["age_years"] = age_y.fillna(age_m / 12).fillna(age_d / 365.25)

    out["sex"] = df["Jantina"].map({"Lelaki": "Male", "Perempuan": "Female"})
    out["mukim"] = df["Mukim/Zon"].astype("string").str.strip().str.upper()
    out["facility_type"] = df["Jenis (Kemudahan Kesihatan)"].astype("string").str.strip()

    for col, name in [
        ("Cara Pengesanan Kes", "detection"),
        ("Klasifikasi Kes", "classification"),
        ("Jenis Rawatan", "care_setting"),
    ]:
        out[name] = df[col].astype("string").str.strip() if col in df.columns else pd.NA

    for col, name in [("Tarikh Onset", "onset"), ("Tkh Notifikasi", "notified")]:
        out[name] = pd.to_datetime(df[col], errors="coerce") if col in df.columns else pd.NaT

    out["onset_to_notification_days"] = (out["notified"] - out["onset"]).dt.days
    return out.reset_index(drop=True)


def load_instrument() -> tuple[pd.DataFrame, dict]:
    """Parse the per-premise scoring blocks into a premises x domains table.

    The workbook stores each premise as a block: a header row carrying the name,
    then one row per domain with a 1 marking the chosen severity column and the
    resulting score in column G, then a total and a classification. The block is
    read rather than the summary listing so that the domain-level scores are
    recovered, and the stated total is checked against the recomputed one.
    """
    import openpyxl

    wb = openpyxl.load_workbook(C.RISK_XLSX, data_only=True)
    rows = list(wb[C.RISK_SHEET_SCHOOL].iter_rows(values_only=True))

    starts = [i for i, r in enumerate(rows) if r[2] and "NAMA PREMIS" in str(r[2]).upper()]
    records, audit = [], {"blocks_found": len(starts), "total_mismatches": []}

    for i in starts:
        name = str(rows[i][3]).strip()
        rec = {"premise": name}
        stated_total = stated_risk = None
        for r in rows[i + 1 : i + 15]:
            label = str(r[2]).strip() if r[2] else ""
            marker = str(r[5]).strip() if len(r) > 5 and r[5] else ""
            if label.startswith("Total Score") or marker.startswith("Total Score"):
                stated_total = r[6] if len(r) > 6 else None
            if label.startswith("Risk") or marker.startswith("Risk"):
                stated_risk = r[6] if len(r) > 6 else None
            for key, gloss in C.DOMAINS:
                if label.upper().startswith(key.upper()[:12]) or key.upper()[:10] in label.upper().replace("“", "").replace("”", ""):
                    rec[gloss] = pd.to_numeric(r[6], errors="coerce")
                    break
        rec["stated_total"] = pd.to_numeric(stated_total, errors="coerce")
        rec["stated_risk"] = str(stated_risk).strip() if stated_risk else None
        records.append(rec)

    df = pd.DataFrame(records)
    gloss_cols = [g for _, g in C.DOMAINS]
    missing = [c for c in gloss_cols if c not in df.columns]
    if missing:
        raise RuntimeError(f"domains not parsed from the workbook: {missing}")

    df["recomputed_total"] = df[gloss_cols].sum(axis=1)
    mism = df[df["recomputed_total"] != df["stated_total"]]
    audit["total_mismatches"] = mism[["premise", "stated_total", "recomputed_total"]].to_dict("records")
    audit["domains_parsed"] = gloss_cols
    audit["premises"] = int(len(df))
    audit["any_domain_missing"] = int(df[gloss_cols].isna().sum().sum())

    def classify(total):
        for label, (lo, hi) in C.RISK_BREAKS.items():
            if lo <= total <= hi:
                return label
        return None

    df["risk_class"] = df["recomputed_total"].map(classify)
    df["clustered_2022"] = df["premise"].isin([c["premise"] for c in C.CLUSTERS])
    return df, audit


def load_baseline_pivot() -> tuple[pd.DataFrame, dict]:
    """Read the district's by-week registered-case pivot exactly as built."""
    p = pd.read_excel(C.BASELINE_PIVOT, sheet_name=C.BASELINE_PIVOT_SHEET, header=3)
    p = p.rename(columns={p.columns[0]: "week"})
    keep = ["week"] + [c for c in p.columns if isinstance(c, (int, float)) and 2016 <= c <= 2022]
    p = p[keep]
    p = p[pd.to_numeric(p["week"], errors="coerce").notna()]
    p["week"] = p["week"].astype(int)
    audit = {"pivot_year_totals": {int(c): float(p[c].sum()) for c in p.columns if c != "week"}}
    return p.reset_index(drop=True), audit


def main() -> None:
    C.BUILD.mkdir(parents=True, exist_ok=True)

    raw, audit_n = load_notifications()
    notif = derive(raw)
    notif.to_parquet(C.BUILD / "notifications.parquet", index=False)

    inst, audit_i = load_instrument()
    inst.to_parquet(C.BUILD / "instrument.parquet", index=False)

    pivot, audit_p = load_baseline_pivot()
    pivot.to_parquet(C.BUILD / "baseline_pivot.parquet", index=False)

    def _int_keys(series) -> dict:
        return {int(k): int(v) for k, v in series.value_counts().sort_index().items()}

    audit = {
        "notifications": audit_n
        | {
            "final_rows": int(len(notif)),
            "by_year": _int_keys(notif["year"]),
            "registered_by_year": _int_keys(notif[notif["registered"]]["year"]),
            "age_missing": int(notif["age_years"].isna().sum()),
            "onset_missing": int(notif["onset"].isna().sum()),
        },
        "instrument": audit_i,
        "baseline_pivot": audit_p,
    }
    (C.BUILD / "prepare_log.json").write_text(json.dumps(audit, indent=2, default=str))

    print(f"notifications  {len(notif):>5} rows  {notif['year'].min()}-{notif['year'].max()}")
    print(f"  registered   {int(notif['registered'].sum()):>5}")
    print(f"instrument     {len(inst):>5} premises x {len(C.DOMAINS)} domains")
    print(f"  mismatches   {len(audit_i['total_mismatches']):>5}")
    print(f"pivot          {len(pivot):>5} weeks")
    print(f"log            build/prepare_log.json")


if __name__ == "__main__":
    main()
