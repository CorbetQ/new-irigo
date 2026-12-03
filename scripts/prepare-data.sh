#!/usr/bin/env bash
set -euo pipefail

if [[ ! -s assets/transit.db ]]; then
  NODE_USE_ENV_PROXY=1 npm run data:transit
fi
if [[ ! -s assets/walking.db ]]; then
  scratch="$(mktemp -d)"
  trap 'rm -rf -- "$scratch"' EXIT
  python3 -m venv "$scratch/venv"
  "$scratch/venv/bin/python" -m pip install --disable-pip-version-check osmium==4.3.2
  curl -fsSL --retry 3 https://download.geofabrik.de/europe/france/pays-de-la-loire-latest.osm.pbf -o "$scratch/osm.pbf"
  "$scratch/venv/bin/python" scripts/build-walking.py "$scratch/osm.pbf"
fi
