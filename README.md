# FoodBridge Data Platform

[![CI](https://github.com/sumit-kolpe/foodbridge-data-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/sumit-kolpe/foodbridge-data-platform/actions/workflows/ci.yml)

FoodBridge matches surplus food in Philadelphia with the pantries, shelters and meal sites that need it. The project covers the full path from messy source records to a PostgreSQL database, a demand forecast and a working web app.

![FoodBridge dashboard](docs/images/app_dashboard.png)

## Results

| Area | Result |
|---|---|
| Record matching | 404 City of Philadelphia records merged into 371 organizations. On 33 labeled synthetic duplicates, precision and recall were both 1.00. |
| Data quality | 469,440 rows across 5 tables are loaded only after 41 checks pass. |
| Query speed | A food loss query fell from 113.5 s to 18.5 ms on AWS RDS. An unmet demand query fell from 178.7 s to 0.22 s. |
| Forecasting | Poisson regression cut 14-day-ahead daily error from 31.3% to 28.1% WAPE against a 4-week average, over 13 test windows. |
| API | 19 documented routes with 101 unit tests. |

**About the data.** The 346 recipient sites are real and come from [OpenDataPhilly](https://opendataphilly.org/datasets/free-food-and-meal-sites/). No public dataset records donations, requests or deliveries, so those are simulated, along with the donor organizations. Findings and forecast scores describe this dataset, not real food need in the city.

## What the data shows

Only 46.7% of requested servings were delivered, yet 2.9 million donated servings expired. The two problems sit in different foods. Baby food and grains run short and almost never expire, while hot meals and pastries expire in bulk with most requests already met.

![Coverage by category](reports/figures/coverage_by_category.png)

The full analysis is in [`notebooks/demand_and_loss_analysis.ipynb`](notebooks/demand_and_loss_analysis.ipynb).

## Run it

You need Docker.

```bash
git clone https://github.com/sumit-kolpe/foodbridge-data-platform.git
cd foodbridge-data-platform
docker compose up --build
```

The first start loads all 469,440 rows. Then open:

- http://localhost:8080 for the web app
- http://localhost:8080/docs for the interactive API docs

To run the Python parts (3.11 or newer):

```bash
pip install -r requirements.txt
python scripts/run_pipeline.py            # rebuild the data from raw files
python -m forecasting.run_backtest        # rerun the forecast evaluation
python -m forecasting.figures             # redraw the charts
pytest
```

## How it works

```mermaid
flowchart LR
    A[City food site records] --> C[Clean and match records]
    B[Simulated activity with<br/>duplicates and errors] --> C
    C --> D[41 checks]
    D --> E[(PostgreSQL)]
    D --> F[Forecast and analysis]
    E --> G[Express API]
    G --> H[React app]
```

### Data pipeline

The city lists one row per program, so one church can appear several times with different spellings. Records are grouped by normalized address, compared on name similarity, and merged with union-find. The simulated activity includes duplicate registrations, mixed date formats, invalid rows and double submissions, so the cleaning step has realistic errors to fix and known duplicates to find. The pipeline uses a fixed seed, and CI confirms that a rebuild gives identical files.

Code is in [`scripts/`](scripts). Logs are in [`reports/`](reports).

### Database

```mermaid
erDiagram
    Organization ||--o{ FoodDonation : donates
    Organization ||--o{ RecipientRequest : requests
    FoodCategory ||--o{ FoodDonation : classifies
    FoodCategory ||--o{ RecipientRequest : classifies
    FoodDonation ||--o{ Allocation : supplies
    RecipientRequest ||--o{ Allocation : receives
```

[`sql/queries.sql`](sql/queries.sql) holds 12 queries that use window functions, multi-step CTEs, a full outer join and relational division. Covering indexes and one query rewrite produced the speedups above. [`sql/optimization_notes.md`](sql/optimization_notes.md) explains each change and how to repeat the measurements.

### Demand forecast

The target is servings requested per food category and day, up to 14 days ahead. Models were chosen on 6 validation windows and then scored once on 13 later windows.

| Model | Daily WAPE | 14-day total WAPE |
|---|---:|---:|
| Seasonal naive | 38.6% | 13.7% |
| 4-week weekday average | 31.3% | 10.0% |
| **Poisson regression** | **28.1%** | **8.4%** |
| Gradient boosting | 28.9% | 10.2% |

The improvement over the 4-week average is 3.2 points on daily error, with a 95% interval of 2.9 to 3.6. The simpler Poisson model also beat gradient boosting. Tests confirm that no feature uses data from after the forecast date. Details are in [`reports/forecast_results.md`](reports/forecast_results.md).

![Forecast example](reports/figures/forecast_example.png)

### API and web app

Matching a donation to a request runs in a transaction that locks both rows, so two coordinators cannot claim the same servings. All SQL is parameterized. The app has six pages for donations, requests, allocations, organizations, analytics and a daily dashboard.

![Unmet demand page](docs/images/app_analytics.png)

## Project layout

| Path | Contents |
|---|---|
| `scripts/` | Data cleaning, record matching, simulation and validation |
| `sql/` | Schema, loading, queries, indexes and benchmarks |
| `forecasting/` | Features, models, backtest and charts |
| `notebooks/` | Analysis notebook |
| `server/` | Express API and tests |
| `client/` | React web app |
| `data/` | City records and processed tables |
| `reports/` | Data quality logs, forecast results and figures |

## Limits

- Simulated demand is more regular than real demand, so forecast error on real requests would likely be higher.
- The data covers less than two years, which is too short to learn yearly patterns well.
- The app has no login. Add authentication before putting it on a public server.

## Author

Sumit Kolpe, MS in Data Science and AI, University of Pennsylvania
