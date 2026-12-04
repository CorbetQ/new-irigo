"""Build the Angers walking graph from a Geofabrik OSM PBF and the Irigo database."""

import argparse
from collections import defaultdict
from datetime import datetime, timezone
from heapq import heappop, heappush
import json
from math import ceil, cos, floor, hypot, radians
from pathlib import Path
import sqlite3

import osmium

GRID = 100
ROAD, SIDEWALK, PATH, GREENWAY, CROSSING, SIGNALS, ISLAND, STAIRS, MARKED = range(9)
UNKNOWN, ACCESSIBLE, BLOCKED = range(3)
PEDESTRIAN = {"footway", "path", "pedestrian", "cycleway", "platform"}
WALKABLE = {
    "footway", "path", "pedestrian", "living_street", "residential", "service",
    "unclassified", "tertiary", "tertiary_link", "secondary", "secondary_link",
    "primary", "primary_link", "track", "steps", "cycleway", "platform",
}
DENIED = {"no", "private", "customers", "permit"}
ALLOWED = {"yes", "designated", "permissive", "official"}
METERS_LAT = 111_195
METERS_LON = METERS_LAT * cos(radians(47.48))
PLAN_GRID = 500


def distance(a, b):
    return hypot((a[0] - b[0]) * METERS_LAT, (a[1] - b[1]) * METERS_LON)


def cell(lon, lat):
    return floor(lon * GRID), floor(lat * GRID)


def crossing_kind(tags):
    if tags.get("crossing") in {"traffic_signals", "signals"} or tags.get("crossing:signals") == "yes":
        return SIGNALS
    if tags.get("crossing:island") == "yes" or tags.get("crossing") == "island":
        return ISLAND
    markings = tags.get("crossing:markings")
    if tags.get("crossing") in {"marked", "zebra"} or (markings and markings != "no"):
        return MARKED
    return CROSSING


def wheelchair_access(tags):
    if tags.get("wheelchair") in {"no", "limited"} or tags.get("kerb") == "raised":
        return BLOCKED
    if tags.get("highway") == "steps" and tags.get("ramp:wheelchair") != "yes":
        return BLOCKED
    if tags.get("smoothness") in {"very_bad", "horrible", "very_horrible", "impassable"}:
        return BLOCKED
    for tag, limit, below in (("width", .9, True), ("incline", 8, False)):
        value = tags.get(tag)
        try:
            if value:
                number = abs(float(value.rstrip("%").strip().replace(",", ".")))
                if (below and number < limit) or (not below and number > limit):
                    return BLOCKED
        except ValueError:
            pass
    return ACCESSIBLE if tags.get("wheelchair") == "yes" or tags.get("ramp:wheelchair") == "yes" else UNKNOWN


def way_kind(tags, highway):
    if tags.get("footway") == "crossing" or tags.get("path") == "crossing":
        return crossing_kind(tags)
    if highway == "steps":
        return STAIRS
    designation = tags.get("designation", "").lower()
    name = tags.get("name", "").lower()
    if "voie verte" in name or designation in {"voie_verte", "greenway"} or tags.get("traffic_sign") == "FR:C115":
        return GREENWAY
    if tags.get("footway") == "sidewalk":
        return SIDEWALK
    return PATH if highway in PEDESTRIAN else ROAD


def plan_kind(tags, closed):
    highway = tags.get("highway")
    if tags.get("public_transport") == "platform" or highway == "platform" or tags.get("railway") == "platform":
        return "platform", closed and tags.get("area") != "no"
    if tags.get("amenity") == "shelter" or tags.get("building") == "shelter":
        return "shelter", closed
    if closed and tags.get("building") not in {None, "no"}:
        return "building", True
    if closed and (tags.get("natural") == "water" or tags.get("waterway") == "riverbank"):
        return "water", True
    if tags.get("waterway") in {"river", "canal", "stream"}:
        return "water", False
    if closed and (tags.get("leisure") in {"park", "garden", "playground"}
                   or tags.get("landuse") in {"grass", "meadow", "recreation_ground", "village_green"}
                   or tags.get("natural") in {"wood", "grassland", "scrub"}):
        return "green", True
    if tags.get("railway") in {"tram", "rail", "light_rail"} and tags.get("tunnel") != "yes":
        return "rail", False
    if highway in {"footway", "path", "cycleway", "steps"}:
        return "trail", False
    if highway in {"pedestrian", "residential", "living_street", "service", "unclassified", "track", "road"}:
        return "street", closed and tags.get("area") == "yes"
    if highway and highway.split("_")[0] in {"motorway", "trunk", "primary", "secondary", "tertiary"}:
        return "avenue", False
    return None


class WalkingWays(osmium.SimpleHandler):
    def __init__(self, bounds, stops):
        super().__init__()
        self.bounds = bounds
        self.nodes = {}
        self.edges = defaultdict(dict)
        self.synthetic = -1
        self.crossings = {}
        self.access = {}
        self.plan = []
        self.plan_cells = {
            (x + dx, y + dy)
            for _, lon, lat in stops
            for x, y in [(floor(lon * PLAN_GRID), floor(lat * PLAN_GRID))]
            for dx in range(-2, 3) for dy in range(-2, 3)
        }

    def add_plan(self, kind, area, name, points):
        if not points:
            return
        lons, lats = zip(*points)
        west, south, east, north = min(lons), min(lats), max(lons), max(lats)
        if not any((x, y) in self.plan_cells
                   for x in range(floor(west * PLAN_GRID), floor(east * PLAN_GRID) + 1)
                   for y in range(floor(south * PLAN_GRID), floor(north * PLAN_GRID) + 1)):
            return
        coordinates = []
        last_x = last_y = 0
        for lon, lat in points:
            x, y = round(lon * 1e6), round(lat * 1e6)
            coordinates.extend((x - last_x, y - last_y))
            last_x, last_y = x, y
        geometry = json.dumps(coordinates, separators=(",", ":"))
        self.plan.append((kind, int(area), name, geometry, west, south, east, north))

    def node(self, node):
        if not node.location.valid():
            return
        west, south, east, north = self.bounds
        if not (west <= node.lon <= east and south <= node.lat <= north):
            return
        tags = node.tags
        if tags.get("highway") == "crossing":
            self.crossings[node.id] = crossing_kind(tags)
            self.add_plan("crossing", False, None, [(node.lon, node.lat)])
        if tags.get("amenity") == "shelter" or tags.get("shelter_type") == "public_transport":
            self.add_plan("shelter", False, None, [(node.lon, node.lat)])
        access = wheelchair_access(tags)
        if access == BLOCKED:
            self.access[node.id] = access

    def add_edge(self, start, end, length, direction, kind, access):
        if self.access.get(start) == BLOCKED or self.access.get(end) == BLOCKED:
            access = BLOCKED
        if direction != "-1":
            destination_kind = self.crossings.get(end, kind) if kind in (SIDEWALK, PATH, GREENWAY) else kind
            edge = (length, destination_kind, access)
            previous = self.edges[start].get(end)
            if previous is None or edge[0] < previous[0]:
                self.edges[start][end] = edge
        if direction not in {"yes", "1", "true"}:
            destination_kind = self.crossings.get(start, kind) if kind in (SIDEWALK, PATH, GREENWAY) else kind
            edge = (length, destination_kind, access)
            previous = self.edges[end].get(start)
            if previous is None or edge[0] < previous[0]:
                self.edges[end][start] = edge

    def way(self, way):
        tags = way.tags
        plan = plan_kind(tags, way.is_closed())
        if plan:
            west, south, east, north = self.bounds
            points = [(node.lon, node.lat) for node in way.nodes if node.location.valid()]
            if len(points) >= 2 and any(west <= lon <= east and south <= lat <= north for lon, lat in points):
                kind, area = plan
                name = tags.get("name") if kind in {"avenue", "street", "green", "water"} else None
                self.add_plan(kind, area, name, points)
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
        direction = tags.get("oneway:foot")
        kind = way_kind(tags, highway)
        access = wheelchair_access(tags)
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
                    self.add_edge(start, self.synthetic, max(1, round(length / sections)), direction, kind, access)
                    start = self.synthetic
                    self.synthetic -= 1
                self.add_edge(start, node.ref, max(1, round(length / sections)), direction, kind, access)
            previous = (node.ref, point)


def closest(nodes, grid, point):
    x, y = cell(*point)
    candidates = (
        node for dx in (-1, 0, 1) for dy in (-1, 0, 1)
        for node in grid.get((x + dx, y + dy), ())
    )
    best = min(((distance(point, nodes[node]), node) for node in candidates), default=(1000, None))
    return (best[1], round(best[0])) if best[0] <= 110 else (None, 0)


def transfers(edges, origin, access, platforms, wheelchair=False):
    heap = [(access, origin)]
    costs = {origin: access}
    while heap:
        cost, start = heappop(heap)
        if costs[start] != cost:
            continue
        for stop, exit_cost in platforms.get(start, ()):
            if cost + exit_cost <= 650:
                yield stop, cost + exit_cost
        for end, (length, _, access) in edges.get(start, {}).items():
            if wheelchair and access == BLOCKED:
                continue
            new = cost + length
            if new <= 650 and new < costs.get(end, 651):
                costs[end] = new
                heappush(heap, (new, end))


def build(pbf, transit, output, source_url, rail=None):
    with sqlite3.connect(transit) as source:
        stops = list(source.execute("SELECT id, lon, lat FROM stops"))
    if not stops:
        raise ValueError("Aucun arrêt dans le GTFS")
    lons, lats = zip(*[(lon, lat) for _, lon, lat in stops])
    if rail:
        with sqlite3.connect(rail) as trains:
            stops.extend(trains.execute("SELECT id, lon, lat FROM stops WHERE lon BETWEEN ? AND ? AND lat BETWEEN ? AND ?",
                                        (min(lons) - .02, max(lons) + .02, min(lats) - .02, max(lats) + .02)))
    ways = WalkingWays((min(lons) - .055, min(lats) - .038, max(lons) + .055, max(lats) + .038), stops)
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
            PRAGMA user_version=4;
            CREATE TABLE node (id INTEGER PRIMARY KEY, lon REAL NOT NULL, lat REAL NOT NULL, gx INTEGER NOT NULL, gy INTEGER NOT NULL);
            CREATE TABLE edge (src INTEGER NOT NULL, dst INTEGER NOT NULL, meters INTEGER NOT NULL, kind INTEGER NOT NULL, access INTEGER NOT NULL, PRIMARY KEY(src,dst)) WITHOUT ROWID;
            CREATE TABLE platform (stop TEXT PRIMARY KEY, node INTEGER NOT NULL, meters INTEGER NOT NULL, lon REAL NOT NULL, lat REAL NOT NULL);
            CREATE TABLE footpath (src TEXT NOT NULL, dst TEXT NOT NULL, meters INTEGER NOT NULL, wheelchair_meters INTEGER, PRIMARY KEY(src,dst)) WITHOUT ROWID;
            CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE station_feature (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, area INTEGER NOT NULL,
                name TEXT, geometry TEXT NOT NULL, west REAL NOT NULL, south REAL NOT NULL, east REAL NOT NULL, north REAL NOT NULL);
            CREATE INDEX station_feature_bounds ON station_feature(west,south);
        """)
        db.executemany("INSERT INTO node VALUES (?,?,?,?,?)", (
            (node_ids[node], *point, *cell(*point)) for node, point in ways.nodes.items()
        ))
        db.executemany("INSERT INTO edge VALUES (?,?,?,?,?)", (
            (node_ids[src], node_ids[dst], *edge) for src, ends in ways.edges.items() for dst, edge in ends.items()
        ))
        db.executemany("INSERT INTO platform VALUES (?,?,?,?,?)", (
            (stop, node_ids[node], cost, lon, lat) for stop, node, cost, lon, lat in attachments
        ))
        db.executemany("INSERT INTO station_feature(kind,area,name,geometry,west,south,east,north) VALUES (?,?,?,?,?,?,?,?)", ways.plan)
        def footpaths():
            for stop, node, cost, _, _ in attachments:
                step_free = dict(transfers(ways.edges, node, cost, platforms, wheelchair=True))
                for other, length in transfers(ways.edges, node, cost, platforms):
                    if stop != other:
                        yield stop, other, length, step_free.get(other)

        db.executemany("INSERT INTO footpath VALUES (?,?,?,?)", footpaths())
        db.executemany("INSERT INTO metadata VALUES (?,?)", (
            ("source", source_url),
            ("licence", "ODbL 1.0, © les contributeurs OpenStreetMap"),
            ("generatedAt", datetime.now(timezone.utc).isoformat()),
        ))
        db.execute("CREATE INDEX node_grid ON node(gx,gy)")
    pending.replace(output)
    print(f"{len(ways.nodes)} nœuds, {len(attachments)}/{len(stops)} quais connectés, {len(ways.plan)} éléments de plan")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("--transit", type=Path, default=Path("assets/transit.db"))
    parser.add_argument("--rail", type=Path)
    parser.add_argument("--output", type=Path, default=Path("assets/walking.db"))
    parser.add_argument("--source", default="https://download.geofabrik.de/europe/france/pays-de-la-loire-latest.osm.pbf")
    args = parser.parse_args()
    build(args.pbf, args.transit, args.output, args.source, args.rail)
