#!/bin/bash
# Runs once, when the database container starts with an empty volume.
set -euo pipefail
cd /foodbridge    # load_data.sql reads data/processed/ relative to the project root
for f in schema load_data indexes verify_load; do
  psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "sql/$f.sql"
done
