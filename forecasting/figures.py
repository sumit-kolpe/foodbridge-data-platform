"""Charts used in the README and the notebook.   python -m forecasting.figures"""

import matplotlib.pyplot as plt
import pandas as pd
from matplotlib.dates import DateFormatter
from matplotlib.ticker import FuncFormatter

from forecasting.demand import ROOT, wape

BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
INK, MUTED, GRID, REST = "#191919", "#666666", "#e6e6e6", "#c9ced6"
FIG_DIR = ROOT / "reports" / "figures"
BASELINE, MODEL = "4-week weekday average", "Poisson regression"

plt.rcParams.update({
    "font.size": 10, "text.color": INK, "axes.labelcolor": MUTED, "xtick.color": MUTED,
    "ytick.color": MUTED, "axes.edgecolor": GRID, "axes.spines.top": False, "axes.spines.right": False,
    "axes.titlesize": 12, "axes.titleweight": "bold", "axes.titlelocation": "left", "axes.titlepad": 14,
    "axes.axisbelow": True, "figure.facecolor": "white", "savefig.dpi": 160, "savefig.bbox": "tight",
})


def load_tables() -> dict[str, pd.DataFrame]:
    d = ROOT / "data" / "processed"
    return {
        "category": pd.read_csv(d / "food_category.csv"),
        "donation": pd.read_csv(d / "food_donation.csv", parse_dates=["donated_at"]),
        "request": pd.read_csv(d / "recipient_request.csv", parse_dates=["requested_at"]),
        "allocation": pd.read_csv(d / "allocation.csv", parse_dates=["allocated_at"]),
    }


def category_balance(t: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Servings requested, delivered and lost to expiry for each category."""
    a = t["allocation"]
    by_don = a[a.status != "cancelled"].groupby("donation_id").quantity_allocated.sum()
    don = t["donation"].assign(used=lambda x: x.donation_id.map(by_don).fillna(0))
    expired = don[don.status == "expired"]
    delivered = a[a.status == "delivered"].merge(t["request"][["request_id", "category_id"]], on="request_id")
    out = pd.DataFrame({
        "requested": t["request"].groupby("category_id").requested_quantity.sum(),
        "delivered": delivered.groupby("category_id").quantity_allocated.sum(),
        "expired": (expired.quantity - expired.used).groupby(expired.category_id).sum(),
    }).fillna(0)
    out["coverage_pct"] = 100 * out.delivered / out.requested
    out["unmet"] = out.requested - out.delivered
    return out.rename(index=t["category"].set_index("category_id").category_name)


def plot_monthly(t):
    def monthly(df, date, qty):
        m = df.groupby(df[date].dt.to_period("M"))[qty].sum()
        return m[m.index < "2026-11"] / 1e3          # November 2026 is a partial month

    a = t["allocation"].merge(t["request"][["request_id", "requested_at"]], on="request_id")
    series = [("Requested", monthly(t["request"], "requested_at", "requested_quantity"), ORANGE),
              ("Donated", monthly(t["donation"], "donated_at", "quantity"), BLUE),
              ("Delivered", monthly(a[a.status == "delivered"], "requested_at", "quantity_allocated"), AQUA)]
    fig, ax = plt.subplots(figsize=(8.5, 4))
    for name, s, color in series:
        x = s.index.to_timestamp()
        ax.plot(x, s, color=color, lw=2, label=name)
        ax.annotate(name, (x[-1], s.iloc[-1]), xytext=(7, 0), textcoords="offset points", va="center", color=INK)
    ax.set_title("Requests outpace donations in every month")
    ax.set_ylabel("Servings (thousands)")
    ax.set_ylim(0)
    ax.grid(axis="y", color=GRID)
    ax.legend(frameon=False, loc="upper left", ncols=3)
    return fig


def _bars(values, title, xlabel, fmt, highlight):
    fig, ax = plt.subplots(figsize=(8.5, 7))
    ax.barh(values.index, values, height=0.7, color=[BLUE if i in highlight else REST for i in values.index])
    for i, v in enumerate(values):
        ax.text(v, i, " " + fmt(v), va="center", color=INK, fontsize=9)
    ax.invert_yaxis()
    ax.set_title(title)
    ax.set_xlabel(xlabel)
    ax.tick_params(length=0)
    ax.xaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:,.0f}"))
    ax.grid(axis="x", color=GRID)
    ax.spines["left"].set_visible(False)
    return fig


def plot_coverage(bal):
    s = bal.coverage_pct.sort_values()
    return _bars(s, "Staples are the least covered, short-life prepared food the most",
                 "Requested servings that were delivered (%)", "{:.0f}%".format, set(s.index[:5]))


def plot_expired(bal):
    s = (bal.expired / 1e3).sort_values(ascending=False)
    top = s.index[:3]
    share = 100 * s[top].sum() / s.sum()
    return _bars(s, f"Three categories account for {share:.0f}% of servings lost to expiry",
                 "Servings left over in expired donations (thousands)", "{:,.0f}".format, set(top))


def plot_forecast(pred, category="Fresh Vegetables"):
    p = pred[pred.category_name == category]
    p = p[p.date >= p.date.max() - pd.Timedelta(days=55)]
    fig, ax = plt.subplots(figsize=(8.5, 4))
    ax.fill_between(p.date, p.lo80, p.hi80, color=BLUE, alpha=0.15, lw=0, label="80% interval")
    ax.plot(p.date, p[MODEL], color=BLUE, lw=2, label="Forecast")
    ax.plot(p.date, p.y, color=INK, lw=0, marker="o", ms=4, label="Actual")
    ax.set_title(f"{category}: forecasts made up to 14 days ahead")
    ax.set_ylabel("Servings requested per day")
    ax.set_xticks(p.date[::7])
    ax.xaxis.set_major_formatter(DateFormatter("%b %d"))
    ax.set_ylim(0)
    ax.grid(axis="y", color=GRID)
    ax.legend(frameon=False, loc="upper center", bbox_to_anchor=(0.5, -0.1), ncols=3)
    return fig


def plot_category_error(pred):
    e = pd.DataFrame({n: [wape(g.y, g[BASELINE]), wape(g.y, g[MODEL])] for n, g in pred.groupby("category_name")},
                     index=["base", "model"]).T.sort_values("model")
    fig, ax = plt.subplots(figsize=(8.5, 7))
    ax.hlines(e.index, e.model, e.base, color=REST, lw=2, zorder=1)
    ax.scatter(e.base, e.index, color=ORANGE, s=45, label=BASELINE, zorder=2)
    ax.scatter(e.model, e.index, color=BLUE, s=45, label=MODEL, zorder=3)
    ax.invert_yaxis()
    ax.set_title(f"The model has lower daily error in {(e.model < e.base).sum()} of {len(e)} categories")
    ax.set_xlabel("Daily WAPE on the test windows (%), lower is better")
    ax.tick_params(length=0)
    ax.set_xlim(0)
    ax.grid(axis="x", color=GRID)
    ax.legend(frameon=False, loc="lower left")
    return fig


def main():
    plt.switch_backend("Agg")
    FIG_DIR.mkdir(parents=True, exist_ok=True)
    tables = load_tables()
    bal = category_balance(tables)
    pred = pd.read_csv(ROOT / "reports" / "forecast_predictions.csv", parse_dates=["date", "origin"])
    for name, fig in {"monthly_flow": plot_monthly(tables), "coverage_by_category": plot_coverage(bal),
                      "expired_by_category": plot_expired(bal), "forecast_example": plot_forecast(pred),
                      "forecast_error_by_category": plot_category_error(pred)}.items():
        fig.savefig(FIG_DIR / f"{name}.png")
        plt.close(fig)
    print(bal.round(1).sort_values("coverage_pct").to_string())
    print(bal[["requested", "delivered", "expired", "unmet"]].sum())


if __name__ == "__main__":
    main()
