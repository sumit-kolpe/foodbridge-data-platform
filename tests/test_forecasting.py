import numpy as np
import pandas as pd
import pytest

from forecasting.demand import (HORIZON, backtest, load_daily_demand, make_origins, origin_features,
                                seasonal_naive, training_set, wape)


@pytest.fixture(scope="module")
def daily():
    return load_daily_demand()


def test_series_is_a_complete_grid(daily):
    assert daily.category_id.nunique() == 25
    assert len(daily) == 25 * daily.date.nunique()
    assert daily.y.ge(0).all()


def test_features_ignore_everything_after_the_origin(daily):
    origin = pd.Timestamp("2026-06-01")
    changed = daily.copy()
    changed.loc[changed.date >= origin, "y"] = 10**6
    before = origin_features(daily, origin).drop(columns="y")
    after = origin_features(changed, origin).drop(columns="y")
    pd.testing.assert_frame_equal(before, after)


def test_training_targets_end_before_the_origin(daily):
    origin = pd.Timestamp("2026-06-01")
    assert training_set(daily, origin).date.max() < origin


def test_windows_are_back_to_back(daily):
    origins = make_origins(daily, 13)
    assert {b - a for a, b in zip(origins, origins[1:])} == {pd.Timedelta(days=HORIZON)}
    assert origins[-1] + pd.Timedelta(days=HORIZON - 1) == daily.date.max()


def test_seasonal_naive_repeats_last_week(daily):
    pred = backtest(daily, make_origins(daily, 1), {"naive": seasonal_naive})
    row = pred.iloc[0]
    past = daily[(daily.category_id == row.category_id)
                 & (daily.date == row.date - pd.Timedelta(days=7))].y.item()
    assert row.naive == past


def test_wape():
    assert wape([10, 30], [20, 30]) == 25
    assert np.isclose(wape([5, 5], [5, 5]), 0)
