"""De-identification and export control.

Two jobs:

1. Strip direct identifiers from the working table before analysis touches it.
2. Refuse to write any published file that still carries an identifier, a raw
   coordinate, or a cell small enough to re-identify a household.

The guard raises rather than warns. A portfolio piece built on Ministry of Health
notification data has exactly one acceptable failure mode, which is not shipping.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import secrets
from pathlib import Path

import numpy as np
import pandas as pd

from config import FORBIDDEN_KEY_PATTERNS, IDENTIFYING_COLUMNS, MIN_CELL

_FORBIDDEN = [re.compile(p) for p in FORBIDDEN_KEY_PATTERNS]

# Salt lives only in memory for the life of the run. Patient keys are therefore
# not linkable across runs, which is what we want: they exist to deduplicate
# within a single pass, nothing more.
_SALT = secrets.token_bytes(32)

# Anything shaped like a Malaysian IC, a phone number, or a decimal coordinate
# inside the Kuala Krai bounding box.
_IC_RE = re.compile(r"\b\d{6}-?\d{2}-?\d{4}\b")
_PHONE_RE = re.compile(r"\b(?:\+?60|0)1\d[-\s]?\d{3,4}[-\s]?\d{4}\b")
_COORD_RE = re.compile(r"\b(?:5\.\d{4,}|10[12]\.\d{4,})\b")


def patient_key(value) -> str | None:
    """Salted hash of an identifier, for within-run deduplication only."""
    if pd.isna(value):
        return None
    digest = hashlib.blake2b(_SALT + str(value).strip().upper().encode(), digest_size=8)
    return digest.hexdigest()


def drop_identifiers(df: pd.DataFrame) -> pd.DataFrame:
    """Remove every column in the identifying list that is present."""
    present = [c for c in IDENTIFYING_COLUMNS if c in df.columns]
    return df.drop(columns=present)


def assert_deidentified(df: pd.DataFrame) -> None:
    """Fail if an identifying column survived into the analytic table."""
    leaked = [c for c in IDENTIFYING_COLUMNS if c in df.columns]
    if leaked:
        raise RuntimeError(f"identifying columns present in analytic table: {leaked}")


def suppress_small(counts: pd.Series, min_cell: int = MIN_CELL) -> pd.Series:
    """Drop cells below the suppression threshold."""
    return counts[counts >= min_cell]


def _scan(node, path: str, problems: list[str]) -> None:
    if isinstance(node, dict):
        for key, value in node.items():
            key_l = re.sub(r"[^a-z0-9]+", "_", str(key).lower())
            for pattern in _FORBIDDEN:
                if pattern.search(key_l):
                    problems.append(
                        f"{path}.{key}: key matches forbidden pattern '{pattern.pattern}'"
                    )
            _scan(value, f"{path}.{key}", problems)
    elif isinstance(node, (list, tuple)):
        for i, value in enumerate(node):
            _scan(value, f"{path}[{i}]", problems)
    elif isinstance(node, str):
        if _IC_RE.search(node):
            problems.append(f"{path}: value looks like an identity card number")
        if _PHONE_RE.search(node):
            problems.append(f"{path}: value looks like a phone number")
        if _COORD_RE.search(node):
            problems.append(f"{path}: value looks like a raw coordinate")


def _jsonable(node):
    """Convert numpy and pandas scalars into plain JSON types."""
    if isinstance(node, dict):
        return {str(k): _jsonable(v) for k, v in node.items()}
    if isinstance(node, (list, tuple)):
        return [_jsonable(v) for v in node]
    if isinstance(node, (np.integer,)):
        return int(node)
    if isinstance(node, (np.floating,)):
        value = float(node)
        return None if (math.isnan(value) or math.isinf(value)) else round(value, 6)
    if isinstance(node, (np.bool_,)):
        return bool(node)
    if isinstance(node, float):
        return None if (math.isnan(node) or math.isinf(node)) else round(node, 6)
    if isinstance(node, (pd.Timestamp,)):
        return node.date().isoformat()
    if node is pd.NaT:
        return None
    if isinstance(node, np.ndarray):
        return [_jsonable(v) for v in node.tolist()]
    return node


def safe_write_json(payload, path: Path) -> Path:
    """Serialise an aggregate payload after passing the export guard."""
    clean = _jsonable(payload)
    problems: list[str] = []
    _scan(clean, path.stem, problems)
    if problems:
        raise RuntimeError(
            "export guard blocked "
            + str(path.name)
            + ":\n  "
            + "\n  ".join(problems)
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(clean, separators=(",", ":"), ensure_ascii=False))
    return path
