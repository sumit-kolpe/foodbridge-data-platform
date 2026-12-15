import sys
from itertools import combinations
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from common import (PHILLY_RAW, SYN_RAW_DIR, name_similarity, norm_address, norm_zip,  # noqa: E402
                    parse_contact, resolve_entities)


@pytest.mark.parametrize("a, b", [
    ("1340 Frankford Ave.", "1340 Frankford Avenue"),
    ("100 North Broad Street, Suite 200", "100 N Broad St"),
])
def test_address_variants_share_a_key(a, b):
    assert norm_address(a) == norm_address(b)


@pytest.mark.parametrize("raw, expected", [
    ("19103-2201", "19103"), (" 19103", "19103"), ("19103.0", "19103"), ("08102", None), (None, None),
])
def test_norm_zip(raw, expected):
    assert norm_zip(raw) == expected


def test_contact_field_is_split():
    assert parse_contact("215.555.0100 x12, Info@Site.example.org") == (
        "(215) 555-0100 ext. 12", "info@site.example.org")


def test_matching_needs_same_address_and_similar_name():
    df = pd.DataFrame([
        (1, "St. Mark's Church", "12 Main St"),
        (2, "Saint Marks Church Food Pantry", "12 Main Street"),
        (3, "St. Mark's Church", "99 Other St"),       # same name, different site
        (4, "Corner Bakery", "12 Main St"),            # same site, different name
    ], columns=["id", "name", "addr"])
    assert name_similarity(df.name[0], df.name[3]) < 0.6
    assert resolve_entities(df, "id", "name", "addr").tolist() == [1, 1, 3, 4]


def test_city_records_collapse_to_371_organizations():
    raw = pd.read_csv(PHILLY_RAW)
    merged = pd.read_csv(ROOT / "data" / "interim" / "philly_er_map.csv")
    assert len(raw) == len(merged) == 404
    assert merged.cluster.nunique() == 371


def test_injected_duplicates_are_all_found():
    reg = pd.read_csv(SYN_RAW_DIR / "org_registry_raw.csv", dtype=str)
    truth = pd.read_csv(SYN_RAW_DIR / "registry_duplicate_truth.csv", dtype=str)
    reg["cluster"] = resolve_entities(reg, "registry_id", "org_name", "address")
    found = {frozenset(p) for _, g in reg.groupby("cluster")
             for p in combinations(g.registry_id, 2)}
    actual = {frozenset(p) for p in truth.itertuples(index=False)}
    assert found == actual
