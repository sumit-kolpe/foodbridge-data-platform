"""Daily demand forecasting by food category.

Question: how many servings of each food category will recipient sites request
on each of the next 14 days? Coordinators need that lead time to ask donors for
the categories that run short.

Every forecast is made from an origin date and uses only data from before it.
Training rows are built the same way: each past origin contributes one row per
category and horizon day, with features frozen at that origin. One model then
serves the whole horizon without recursion.
"""

from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import PoissonRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

ROOT = Path(__file__).resolve().parents[1]
HORIZON = 14
SEED = 20261019
FEATURES_CAT = ["category_id", "dow"]
FEATURES_NUM = ["log_level_28", "log_level_56", "log_dow_mean", "log_total_28", "log_growth", "step"]
MIN_HISTORY = 56      # days of data needed before the first training origin


def load_daily_demand(data_dir: Path = ROOT / "data" / "processed") -> pd.DataFrame:
    """Servings requested per category and day, with explicit zero days.

    Every request counts, whatever happened to it later. Dropping cancelled
    requests would leak information that is unknown on the day of the forecast.
    The last calendar day is dropped because the snapshot ends at noon.
    """
    req = pd.read_csv(data_dir / "recipient_request.csv", parse_dates=["requested_at"],
                      usecols=["category_id", "requested_quantity", "requested_at"])
    cat = pd.read_csv(data_dir / "food_category.csv")
    req["date"] = req.requested_at.dt.normalize()
    last_full_day = req.date.max() - pd.Timedelta(days=1)
    days = pd.date_range(req.date.min(), last_full_day, freq="D")
    grid = pd.MultiIndex.from_product([cat.category_id, days], names=["category_id", "date"])
    daily = (req.groupby(["category_id", "date"]).requested_quantity.sum()
             .reindex(grid, fill_value=0).rename("y").reset_index())
    return daily.merge(cat[["category_id", "category_name"]], on="category_id")


def origin_features(daily: pd.DataFrame, origin: pd.Timestamp, horizon: int = HORIZON) -> pd.DataFrame:
    """One row per category and horizon day, with features known at `origin`."""
    wide = daily[daily.date < origin].pivot(index="date", columns="category_id", values="y")
    target = daily[(daily.date >= origin) & (daily.date < origin + pd.Timedelta(days=horizon))].copy()
    last_28, last_56 = wide.iloc[-28:], wide.iloc[-56:]
    weekday = last_28.groupby(last_28.index.day_of_week).mean().stack().rename("dow_mean")
    target["origin"] = origin
    target["step"] = (target.date - origin).dt.days + 1
    target["dow"] = target.date.dt.day_of_week
    target["log_level_28"] = np.log1p(target.category_id.map(last_28.mean()))
    target["log_level_56"] = np.log1p(target.category_id.map(last_56.mean()))
    target["log_total_28"] = np.log1p(last_28.mean().sum())
    target["log_growth"] = target.log_level_28 - target.log_level_56
    target = target.join(weekday.rename_axis(["dow", "category_id"]), on=["dow", "category_id"])
    target["log_dow_mean"] = np.log1p(target.pop("dow_mean"))
    return target


def training_set(daily: pd.DataFrame, origin: pd.Timestamp, horizon: int = HORIZON,
                 stride: int = 7) -> pd.DataFrame:
    """Rows from all past origins whose whole window ends before `origin`."""
    first = daily.date.min() + pd.Timedelta(days=MIN_HISTORY)
    past = pd.date_range(end=origin - pd.Timedelta(days=horizon), start=None,
                         periods=(origin - pd.Timedelta(days=horizon) - first).days // stride + 1,
                         freq=f"{stride}D")
    return pd.concat([origin_features(daily, o, horizon) for o in past], ignore_index=True)


# --------------------------------------------------------------------------
# Forecasters: each takes (history, train, test) and returns predictions for test.
# `history` is the raw daily series before the origin, `train` the feature rows.
# --------------------------------------------------------------------------
def seasonal_naive(history: pd.DataFrame, train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
    """Same weekday in the last full week before the origin."""
    last = history[history.date > history.date.max() - pd.Timedelta(days=7)]
    last = last.assign(dow=last.date.dt.day_of_week)
    return test.merge(last[["category_id", "dow", "y"]], on=["category_id", "dow"],
                      how="left", suffixes=("", "_hat")).y_hat.to_numpy(float)


def weekday_average(history: pd.DataFrame, train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
    """Mean of the last four same weekdays before the origin."""
    last = history[history.date > history.date.max() - pd.Timedelta(days=28)]
    last = last.assign(dow=last.date.dt.day_of_week)
    mean = last.groupby(["category_id", "dow"]).y.mean().rename("y_hat").reset_index()
    return test.merge(mean, on=["category_id", "dow"], how="left").y_hat.to_numpy(float)


def poisson_model():
    prep = ColumnTransformer([
        ("cat", OneHotEncoder(handle_unknown="ignore"), FEATURES_CAT),
        ("num", StandardScaler(), FEATURES_NUM),
    ])
    return make_pipeline(prep, PoissonRegressor(alpha=1e-3, max_iter=1000))


def boosting_model(quantile: float | None = None):
    loss = {"loss": "poisson"} if quantile is None else {"loss": "quantile", "quantile": quantile}
    return HistGradientBoostingRegressor(
        learning_rate=0.05, max_iter=200, max_leaf_nodes=15, min_samples_leaf=60,
        l2_regularization=1.0, categorical_features=FEATURES_CAT, random_state=SEED, **loss)


def _fit_predict(model, train, test):
    cols = FEATURES_CAT + FEATURES_NUM
    return np.clip(model.fit(train[cols], train.y).predict(test[cols]), 0, None)


MODELS = {
    "Seasonal naive": seasonal_naive,
    "4-week weekday average": weekday_average,
    "Poisson regression": lambda _, tr, te: _fit_predict(poisson_model(), tr, te),
    "Gradient boosting": lambda _, tr, te: _fit_predict(boosting_model(), tr, te),
}


# --------------------------------------------------------------------------
# Evaluation
# --------------------------------------------------------------------------
def make_origins(daily: pd.DataFrame, n: int, end: pd.Timestamp | None = None,
                 horizon: int = HORIZON) -> list[pd.Timestamp]:
    """`n` back-to-back forecast origins whose last window finishes on `end`."""
    end = daily.date.max() if end is None else end
    first = end - pd.Timedelta(days=horizon * n - 1)
    return [first + pd.Timedelta(days=horizon * i) for i in range(n)]


def backtest(daily: pd.DataFrame, origins: list[pd.Timestamp], models: dict | None = None,
             intervals: bool = False, horizon: int = HORIZON) -> pd.DataFrame:
    """Refit at every origin and forecast the following `horizon` days."""
    models = MODELS if models is None else models
    out = []
    for origin in origins:
        history = daily[daily.date < origin]
        train = training_set(daily, origin, horizon)
        test = origin_features(daily, origin, horizon).reset_index(drop=True)
        fold = test[["origin", "category_id", "category_name", "date", "y"]].copy()
        for name, forecast in models.items():
            fold[name] = forecast(history, train, test)
        if intervals:
            lo = _fit_predict(boosting_model(0.1), train, test)
            hi = _fit_predict(boosting_model(0.9), train, test)
            fold["lo80"], fold["hi80"] = np.minimum(lo, hi), np.maximum(lo, hi)
        out.append(fold)
    return pd.concat(out, ignore_index=True)


def wape(y, yhat) -> float:
    """Sum of absolute errors as a percentage of total demand."""
    return float(100 * np.abs(np.asarray(y) - np.asarray(yhat)).sum() / np.asarray(y).sum())


def score(pred: pd.DataFrame, models=tuple(MODELS)) -> pd.DataFrame:
    """Daily WAPE, WAPE of the 14-day category totals, and bias for each model."""
    totals = pred.groupby(["origin", "category_id"])[["y", *models]].sum()
    return pd.DataFrame([{
        "model": m,
        "daily_wape": wape(pred.y, pred[m]),
        "total_14d_wape": wape(totals.y, totals[m]),
        "bias_pct": float(100 * (pred[m].sum() / pred.y.sum() - 1)),
    } for m in models]).set_index("model")


def paired_bootstrap(pred: pd.DataFrame, model: str, baseline: str, level: str = "daily",
                     n_boot: int = 5000) -> tuple[float, float, float]:
    """Change in WAPE (model minus baseline, percentage points) with a 95% interval.

    `level` is "daily" or "total" (14-day category totals). Whole forecast windows
    are resampled, because errors inside one window are correlated.
    """
    keys = ["origin", "category_id"] + (["date"] if level == "daily" else [])
    t = pred.groupby(keys)[["y", model, baseline]].sum()
    g = pd.DataFrame({"m": (t.y - t[model]).abs(), "b": (t.y - t[baseline]).abs(),
                      "y": t.y}).groupby("origin").sum().to_numpy()
    idx = np.random.default_rng(SEED).integers(0, len(g), (n_boot, len(g)))
    s = g[idx].sum(axis=1)
    diff = 100 * (s[:, 0] - s[:, 1]) / s[:, 2]
    point = 100 * (g[:, 0].sum() - g[:, 1].sum()) / g[:, 2].sum()
    return float(point), *map(float, np.percentile(diff, [2.5, 97.5]))
