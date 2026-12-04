#!/usr/bin/env bash
set -euo pipefail

if [[ ! -s assets/transit.db ]]; then
  NODE_USE_ENV_PROXY=1 npm run data:transit
fi
if [[ ! -s assets/ter.db ]] ||
  ! python3 -c 'import sqlite3; c=sqlite3.connect("file:assets/walking.db?mode=ro",uri=True); assert c.execute("PRAGMA user_version").fetchone()[0]==4' 2>/dev/null; then
  scratch="$(mktemp -d)"
  trap 'rm -rf -- "$scratch"' EXIT
fi
if [[ ! -s assets/ter.db ]]; then
  curl -fsSL --connect-timeout 12 --max-time 120 --retry 2 \
    'https://eu.ftp.opendatasoft.com/sncf/plandata/Export_OpenData_SNCF_GTFS_NewTripId.zip' -o "$scratch/sncf.zip"
  python3 scripts/filter-ter.py "$scratch/sncf.zip" "$scratch/ter.zip"
  npm run data:transit -- assets/ter.db "$scratch/ter.zip"
fi
if ! python3 -c 'import sqlite3; c=sqlite3.connect("file:assets/walking.db?mode=ro",uri=True); assert c.execute("PRAGMA user_version").fetchone()[0]==4' 2>/dev/null; then
  python3 -m venv "$scratch/venv"
  "$scratch/venv/bin/python" -m pip install --disable-pip-version-check osmium==4.3.2
  sources=(
    'https://download.openstreetmap.fr/extracts/europe/france/pays_de_la_loire/maine_et_loire-latest.osm.pbf'
    'https://download.geofabrik.de/europe/france/pays-de-la-loire-latest.osm.pbf'
    'https://download-ext2.geofabrik.de/europe/france/pays-de-la-loire-latest.osm.pbf'
  )
  for source in "${sources[@]}"; do
    if curl -fsSL --connect-timeout 12 --max-time 180 --retry 1 --retry-connrefused "$source" -o "$scratch/osm.pbf"; then
      "$scratch/venv/bin/python" scripts/build-walking.py "$scratch/osm.pbf" --source "$source" --rail assets/ter.db
      exit 0
    fi
  done
  echo 'Les sources OpenStreetMap autorisées sont indisponibles.' >&2
  exit 1
fi
