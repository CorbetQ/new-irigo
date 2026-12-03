"""Build the Angers walking graph from a Geofabrik OSM PBF and the Irigo database."""

import argparse
from collections import defaultdict
from datetime import datetime, timezone
from heapq import heappop, heappush
from math import ceil, cos, floor, hypot, radians
from pathlib import Path
import sqlite3

import osmium

GRID = 100
WALKABLE = {
    "footway", "path", "pedestrian", "living_street", "residential", "service",
    "unclassified", "tertiary", "tertiary_link", "secondary", "secondary_link",
    "primary", "primary_link", "track", "steps", "cycleway", "platform",
}
DENIED = {"no", "private", "customers", "permit"}
ALLOWED = {"yes", "designated", "permissive", "official"}
METERS_LAT = 111_195
METERS_LON = METERS_LAT * cos(radians(47.48))


def distance(a, b):
    return hypot((a[0] - b[0]) * METERS_LAT, (a[1] - b[1]) * METERS_LON)


def cell(lon, lat):
    return floor(lon * GRID), floor(lat * GRID)


class WalkingWays(osmium.SimpleHandler):
    def __init__(self, bounds):
        super().__init__()
        self.bounds = bounds
        self.nodes = {}
        self.edges = defaultdict(dict)
        self.synthetic = -1

    def add_edge(self, start, end, length, direction):
        if direction != "-1":
            self.edges[start][end] = min(length, self.edges[start].get(end, length))
        if direction not in {"yes", "1", "true"}:
            self.edges[end][start] = min(length, self.edges[end].get(start, length))

    def way(self, way):
        tags = way.tags
        highway = tags.get("highway")
        foot = tags.get("foot")
        if (
            not highway
            or highway in {"construction", "proposed", "motorway", "motorway_link"}
            or tags.get("motorroad") == "yes"
            or foot in DENIED
            or (foot not in ALLOWED and tags.get("access") in DENIED)
            or (highway not in WALKABLE and foot not in ALLOWED)
        ):
            return
        west, south, east, north = self.bounds
        previous = None
        for node in way.nodes:
            if not node.location.valid():
                previous = None
                continue
            point = (node.lon, node.lat)
            if not (west <= point[0] <= east and south <= point[1] <= north):
                previous = None
                continue
            if previous is not None and previous[0] != node.ref:
                start, origin = previous
                self.nodes[start] = origin
                self.nodes[node.ref] = point
                length = distance(origin, point)
                sections = max(1, ceil(length / 45))
                for i in range(1, sections):
                    self.nodes[self.synthetic] = (
                        origin[0] + (point[0] - origin[0]) * i / sections,
                        origin[1] + (point[1] - origin[1]) * i / sections,
                    )
                    self.add_edge(start, self.synthetic, max(1, round(length / sections)), tags.get("oneway:foot"))
                    start = self.synthetic
                    self.synthetic -= 1
                self.add_edge(start, node.ref, max(1, round(length / sections)), tags.get("oneway:foot"))
            previous = (node.ref, point)


def closest(nodes, grid, point):
    x, y = cell(*point)
    candidates = (
        node for dx in (-1, 0, 1) for dy in (-1, 0, 1)
        for node in grid.get((x + dx, y + dy), ())
    )
    best = min(((distance(point, nodes[node]), node) for node in candidates), default=(1000, None))
    return (best[1], round(best[0])) if best[0] <= 110 else (None, 0)


def transfers(edges, origin, access, platforms):
    heap = [(access, origin)]
    costs = {origin: access}
    while heap:
        cost, start = heappop(heap)
        if costs[start] != cost:
            continue
        for stop, exit_cost in platforms.get(start, ()):
            if cost + exit_cost <= 650:
                yield stop, cost + exit_cost
        for end, length in edges.get(start, {}).items():
            new = cost + length
            if new <= 650 and new < costs.get(end, 651):
                costs[end] = new
                heappush(heap, (new, end))


def build(pbf, transit, output, source_url):
    with sqlite3.connect(transit) as source:
        stops = list(source.execute("SELECT id, lon, lat FROM stops"))
    if not stops:
        raise ValueError("Aucun arrêt dans le GTFS")
    lons, lats = zip(*[(lon, lat) for _, lon, lat in stops])
    ways = WalkingWays((min(lons) - .055, min(lats) - .038, max(lons) + .055, max(lats) + .038))
    ways.apply_file(str(pbf), locations=True, idx="flex_mem")
    if len(ways.nodes) < 1000:
        raise ValueError("Le fichier OSM ne couvre pas Angers")
    node_ids = {osm_id: index for index, osm_id in enumerate(sorted(ways.nodes), 1)}
    grid = defaultdict(list)
    for node, point in ways.nodes.items():
        grid[cell(*point)].append(node)
    platforms = defaultdict(list)
    attachments = []
    for stop, lon, lat in stops:
        node, cost = closest(ways.nodes, grid, (lon, lat))
        if node is not None:
            attachments.append((stop, node, cost, lon, lat))
            platforms[node].append((stop, cost))
    if len(attachments) / len(stops) < .96:
        raise ValueError(f"Trop peu d'arrêts connectés au réseau piéton ({len(attachments)}/{len(stops)})")
    pending = output.with_suffix(".pending")
    pending.unlink(missing_ok=True)
    with sqlite3.connect(pending) as db:
        db.executescript("""
            PRAGMA user_version=1;
            CREATE TABLE node (id INTEGER PRIMARY KEY, lon REAL NOT NULL, lat REAL NOT NULL, gx INTEGER NOT NULL, gy INTEGER NOT NULL);
            CREATE TABLE edge (src INTEGER NOT NULL, dst INTEGER NOT NULL, meters INTEGER NOT NULL, PRIMARY KEY(src,dst)) WITHOUT ROWID;
            CREATE TABLE platform (stop TEXT PRIMARY KEY, node INTEGER NOT NULL, meters INTEGER NOT NULL, lon REAL NOT NULL, lat REAL NOT NULL);
            CREATE TABLE footpath (src TEXT NOT NULL, dst TEXT NOT NULL, meters INTEGER NOT NULL, PRIMARY KEY(src,dst)) WITHOUT ROWID;
            CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        """)
        db.executemany("INSERT INTO node VALUES (?,?,?,?,?)", (
            (node_ids[node], *point, *cell(*point)) for node, point in ways.nodes.items()
        ))
        db.executemany("INSERT INTO edge VALUES (?,?,?)", (
            (node_ids[src], node_ids[dst], length) for src, ends in ways.edges.items() for dst, length in ends.items()
        ))
        db.executemany("INSERT INTO platform VALUES (?,?,?,?,?)", (
            (stop, node_ids[node], cost, lon, lat) for stop, node, cost, lon, lat in attachments
        ))
        db.executemany("INSERT INTO footpath VALUES (?,?,?)", (
            (stop, other, length) for stop, node, cost, _, _ in attachments
            for other, length in transfers(ways.edges, node, cost, platforms) if stop != other
        ))
        db.executemany("INSERT INTO metadata VALUES (?,?)", (
            ("source", source_url),
            ("licence", "ODbL 1.0, © les contributeurs OpenStreetMap"),
            ("generatedAt", datetime.now(timezone.utc).isoformat()),
        ))
        db.execute("CREATE INDEX node_grid ON node(gx,gy)")
    pending.replace(output)
    print(f"{len(ways.nodes)} nœuds, {len(attachments)}/{len(stops)} quais connectés")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("--transit", type=Path, default=Path("assets/transit.db"))
    parser.add_argument("--output", type=Path, default=Path("assets/walking.db"))
    parser.add_argument("--source", default="https://download.geofabrik.de/europe/france/pays-de-la-loire-latest.osm.pbf")
    args = parser.parse_args()
    build(args.pbf, args.transit, args.output, args.source)
