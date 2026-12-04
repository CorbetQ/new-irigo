import { around, connections, getStop, lineNineTripVia, meters, type Connection, type Metadata, type Point, type Reader } from './network';
import type { Feed } from './realtime';

export type Place = Point & { name: string; stop?: string };
export type WalkPart = { from: Point; to: Point; meters: number; kind: number; access: number };
export type Walk = {
  kind: 'walk'; from: string; to: string; fromStop?: string; toStop?: string;
  meters: number; departure: number; arrival: number; trace?: Point[]; parts?: WalkPart[];
};
export type Ride = {
  kind: 'ride'; from: string; to: string; route: string; headsign: string; departure: number; arrival: number; live: boolean;
  tripId: string; date: string; epoch: number; boardStop: string; boardSeq: number; alightStop: string; alightSeq: number;
  scheduledDeparture: number; vehicleAccess: number; boardAccess: number; alightAccess: number;
  scheduledArrival?: number;
  via?: string;
};
export type Leg = Walk | Ride;
export type WalkingPreferences = { maxWalkMeters?: number; avoidObstacles?: boolean };
export type Journey = { departure: number; arrival: number; legs: Leg[]; boardings: number; wheelchair?: boolean; walking?: WalkingPreferences };
export type PlanningOptions = WalkingPreferences & { arriveBy?: number; lastReturn?: boolean; includeRail?: boolean };

type Link = { id: string; meters: number; trace?: Point[]; parts?: WalkPart[] };
type Footpath = { src: string; dst: string; meters: number };
type Node = Point & { id: number };
type Edge = { src: number; dst: number; meters: number; kind: number; access: number };
type Label = { time: number; walking: number; legs: Leg[] };
type Option = { journey: Journey; walking: number; score: number };

const reach = 1300;
const maxBoardings = 3;
const transferSeconds = 55;
const transferPenalty = 180;
const walkTime = (length: number, wheelchair: boolean) => Math.ceil(length / (wheelchair ? 1 : 1.25));

class MinHeap {
  private entries: [number, number][] = [];
  push(entry: [number, number]) {
    const entries = this.entries;
    let index = entries.length;
    entries.push(entry);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (entries[parent][0] <= entry[0]) break;
      entries[index] = entries[parent];
      index = parent;
    }
    entries[index] = entry;
  }
  pop() {
    const entries = this.entries;
    if (!entries.length) return;
    const first = entries[0];
    const last = entries.pop()!;
    if (!entries.length) return first;
    let index = 0;
    while (index * 2 + 1 < entries.length) {
      let child = index * 2 + 1;
      if (child + 1 < entries.length && entries[child + 1][0] < entries[child][0]) child++;
      if (entries[child][0] >= last[0]) break;
      entries[index] = entries[child];
      index = child;
    }
    entries[index] = last;
    return first;
  }
}

async function walkingLinks(
  graph: Reader, transit: Reader, place: Place, reverse: boolean, wheelchair: boolean, peer?: Place, directOnly = false,
  settings: WalkingPreferences = {},
) {
  const accessible = wheelchair || settings.avoidObstacles;
  const distanceLimit = Math.min(reach, settings.maxWalkMeters ?? reach);
  const limits = [
    Math.floor((place.lon - .020) * 100), Math.floor((place.lon + .020) * 100),
    Math.floor((place.lat - .014) * 100), Math.floor((place.lat + .014) * 100),
  ];
  const region = 'gx BETWEEN ? AND ? AND gy BETWEEN ? AND ?';
  const [nodes, edges, stops] = await Promise.all([
    graph.all<Node>(`SELECT id, lat, lon FROM node WHERE ${region}`, limits),
    graph.all<Edge>(`SELECT e.src, e.dst, e.meters, e.kind, e.access FROM node n JOIN edge e ON e.src = n.id WHERE ${region}`, limits),
    directOnly ? Promise.resolve([]) : around(transit, place, distanceLimit),
  ]);
  const cells = new Map<number, Node[]>();
  const grid = (point: Point) => [Math.floor(point.lat * 1200), Math.floor(point.lon * 1200)];
  const gridKey = (y: number, x: number) => y * 1_000_000 + x;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const node of nodes) {
    const [y, x] = grid(node);
    const key = gridKey(y, x);
    const cell = cells.get(key) ?? [];
    cell.push(node);
    cells.set(key, cell);
  }
  function snap(point: Point) {
    const [y, x] = grid(point);
    let best: { id: number; meters: number } | undefined;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (const node of cells.get(gridKey(y + dy, x + dx)) ?? []) {
          if (accessible && !adjacent.has(node.id)) continue;
          const length = meters(point, node);
          if (length <= 110 && (!best || length < best.meters)) best = { id: node.id, meters: length };
        }
      }
    }
    return best;
  }
  const adjacent = new Map<number, (Omit<Edge, 'src' | 'dst'> & { id: number })[]>();
  for (const edge of edges) {
    if (!byId.has(edge.dst) || (accessible && edge.access === 2)) continue;
    const origin = reverse ? edge.dst : edge.src;
    const destination = reverse ? edge.src : edge.dst;
    const list = adjacent.get(origin) ?? [];
    list.push({ id: destination, meters: edge.meters, kind: edge.kind, access: edge.access });
    adjacent.set(origin, list);
  }
  const root = snap(place);
  const links: Link[] = place.stop ? [{ id: place.stop, meters: 0 }] : [];
  if (!root) return { links, direct: undefined };
  const costs = new Map<number, { score: number; meters: number }>([[root.id, { score: root.meters, meters: root.meters }]]);
  const parents = new Map<number, { id: number; meters: number; kind: number; access: number }>();
  const heap = new MinHeap();
  heap.push([root.meters, root.id]);
  let step = heap.pop();
  while (step) {
    const [score, from] = step;
    const current = costs.get(from);
    if (current?.score === score) {
      for (const edge of adjacent.get(from) ?? []) {
        const length = current.meters + edge.meters;
        const nextScore = score + edge.meters * (edge.kind === 0 ? 1.15 : 1) * (accessible && edge.access === 0 ? 1.15 : 1);
        if (length <= distanceLimit && nextScore < (costs.get(edge.id)?.score ?? Infinity)) {
          costs.set(edge.id, { score: nextScore, meters: length });
          parents.set(edge.id, { ...edge, id: from });
          heap.push([nextScore, edge.id]);
        }
      }
    }
    step = heap.pop();
  }

  function link(point: Point, id: string): Link | undefined {
    const anchor = snap(point);
    if (!anchor) return;
    const length = (costs.get(anchor.id)?.meters ?? Infinity) + anchor.meters;
    if (length > distanceLimit) return;
    const part = (from: Point, to: Point, meters: number, kind = 0, access = 0) => ({ from, to, meters, kind, access });
    const reverseParts = [part(point, byId.get(anchor.id)!, anchor.meters)];
    for (let node = anchor.id, parent = parents.get(node); parent; parent = parents.get(node)) {
      reverseParts.push(part(byId.get(node)!, byId.get(parent.id)!, parent.meters, parent.kind, parent.access));
      node = parent.id;
    }
    reverseParts.push(part(byId.get(root!.id)!, place, root!.meters));
    const ordered = reverse ? reverseParts : reverseParts.reverse().map((entry) => ({ ...entry, from: entry.to, to: entry.from }));
    return { id, meters: Math.round(length), trace: [ordered[0].from, ...ordered.map((entry) => entry.to)], parts: ordered };
  }
  for (const stop of stops) {
    if (stop.id === place.stop || (accessible && stop.wheelchair === 2)) continue;
    const walk = link(stop, stop.id);
    if (walk) links.push(walk);
  }
  return { links, direct: peer ? link(peer, peer.name) : undefined };
}

function keepLabel(labels: Map<string, Label[]>, stop: string, candidate: Label) {
  const previous = labels.get(stop) ?? [];
  if (previous.some((label) => label.time <= candidate.time && label.walking <= candidate.walking)) return false;
  labels.set(stop, [...previous.filter((label) => label.time < candidate.time || label.walking < candidate.walking), candidate]);
  return true;
}

export function scan(
  timetable: Connection[], entrances: Link[], exits: Link[], transfers: Footpath[], from: Place, to: Place,
  depart: number, labels: Map<string, string>, direct?: Link, wheelchair = false, settings: PlanningOptions = {},
): Journey[] {
  const walkLimit = settings.maxWalkMeters ?? Infinity;
  const stepFree = wheelchair || settings.avoidObstacles;
  const ready: Map<string, Label[]>[] = Array.from({ length: maxBoardings + 1 }, () => new Map());
  const riding: Map<string, { before: Label; ride: Ride }>[] = Array.from({ length: maxBoardings + 1 }, () => new Map());
  const destinations = new Map(exits.map((exit) => [exit.id, exit]));
  const footpaths = new Map<string, Footpath[]>();
  const best = new Map<number, Option>();
  let fastest: Option | undefined;
  const name = (id: string) => labels.get(id) ?? id;
  const compare = (a: Option, b: Option) => a.score - b.score || a.journey.arrival - b.journey.arrival ||
    a.journey.boardings - b.journey.boardings;
  const propose = (legs: Leg[], walking: number, arrival: number, boardings: number) => {
    if (walking > walkLimit) return;
    const option = { journey: { departure: legs[0].departure, arrival, legs, boardings, wheelchair,
      walking: { maxWalkMeters: settings.maxWalkMeters, avoidObstacles: settings.avoidObstacles } },
      walking, score: arrival + walkTime(walking, wheelchair) + Math.max(0, boardings - 1) * transferPenalty };
    const previous = best.get(boardings);
    if (!previous || compare(option, previous) < 0) best.set(boardings, option);
    if (!fastest || arrival < fastest.journey.arrival || arrival === fastest.journey.arrival && compare(option, fastest) < 0) {
      fastest = option;
    }
  };
  for (const path of transfers) {
    const outgoing = footpaths.get(path.src) ?? [];
    outgoing.push(path);
    footpaths.set(path.src, outgoing);
  }
  const walk = (origin: string, destination: string, length: number, departure: number, link?: Link, fromStop?: string, toStop?: string): Walk =>
    ({ kind: 'walk', from: origin, to: destination, meters: length, departure, arrival: departure + walkTime(length, wheelchair),
      trace: link?.trace, parts: link?.parts, fromStop, toStop });
  for (const access of entrances) {
    const leg = walk(from.name, name(access.id), access.meters, depart, access, from.stop, access.id);
    if (access.meters <= walkLimit) keepLabel(ready[0], access.id, { time: leg.arrival, walking: access.meters, legs: access.meters ? [leg] : [] });
  }
  if (direct && direct.meters > 0 && !settings.lastReturn) {
    const leg = walk(from.name, to.name, direct.meters, depart, direct, from.stop, to.stop);
    propose([leg], direct.meters, leg.arrival, 0);
  }
  for (const service of timetable) {
    if (wheelchair && service.vehicleAccess === 2) continue;
    for (let boardings = 1; boardings <= maxBoardings; boardings++) {
      let current = riding[boardings].get(service.trip);
      if (current && (current.ride.alightSeq !== service.seq || current.ride.arrival > service.departure)) current = undefined;
      if (service.board && (!stepFree || service.fromAccess !== 2)) {
        const change = boardings === 1 ? 0 : transferSeconds;
        let before: Label | undefined;
        // The same vehicle can be boarded farther down the line with a shorter walk.
        for (const candidate of ready[boardings - 1].get(service.from) ?? []) {
          if (candidate.time + change <= service.departure &&
            candidate.walking < (before?.walking ?? current?.before.walking ?? Infinity)) before = candidate;
        }
        if (before) {
          current = {
            before,
            ride: {
              kind: 'ride', from: name(service.from), to: name(service.from), route: service.route, headsign: service.headsign,
              departure: service.departure, arrival: service.departure, live: false,
              scheduledDeparture: service.scheduledDeparture, tripId: service.tripId, date: service.date, epoch: service.epoch,
              boardStop: service.from, boardSeq: service.seq, alightStop: service.from, alightSeq: service.seq,
              vehicleAccess: service.vehicleAccess, boardAccess: service.fromAccess, alightAccess: service.toAccess,
            },
          };
        }
      }
      if (!current) continue;
      const ride = {
        ...current.ride, to: name(service.to), arrival: service.arrival, scheduledArrival: service.scheduledArrival,
        live: service.live || current.ride.live,
        alightStop: service.to, alightSeq: service.nextSeq, alightAccess: service.toAccess,
      };
      riding[boardings].set(service.trip, { before: current.before, ride });
      if (!service.alight || (stepFree && service.toAccess === 2)) continue;
      const legs = [...current.before.legs, ride];
      const walking = current.before.walking;
      const exit = destinations.get(service.to);
      if (exit) {
        const last = walk(name(service.to), to.name, exit.meters, service.arrival, exit, service.to, to.stop);
        propose(exit.meters ? [...legs, last] : legs, walking + exit.meters, last.arrival, boardings);
      }
      const stored = ready[boardings];
      if (!keepLabel(stored, service.to, { time: service.arrival, walking, legs })) continue;
      for (const path of footpaths.get(service.to) ?? []) {
        if (walking + path.meters > walkLimit) continue;
        const transfer = walk(name(path.src), name(path.dst), path.meters, service.arrival, undefined, path.src, path.dst);
        keepLabel(stored, path.dst, {
          time: transfer.arrival, walking: walking + path.meters, legs: [...legs, transfer],
        });
      }
    }
  }
  const options = [...best.values()];
  if (fastest && !options.includes(fastest)) options.push(fastest);
  const ranked = options.filter((option) => !options.some((other) => other !== option &&
    other.journey.arrival <= option.journey.arrival && other.journey.boardings <= option.journey.boardings &&
    (other.journey.boardings < option.journey.boardings ? other.score <= option.score : other.walking <= option.walking))).sort(compare);
  const chosen = ranked.slice(0, 3);
  if (fastest && ranked.includes(fastest) && !chosen.includes(fastest)) chosen[2] = fastest;
  return chosen.map(({ journey }) => journey);
}

function reversePath<T extends { trace?: Point[]; parts?: WalkPart[] }>(path: T) {
  return { ...path, trace: path.trace?.slice().reverse(),
    parts: path.parts?.slice().reverse().map((part) => ({ ...part, from: part.to, to: part.from })) };
}

export function scanArrival(
  timetable: Connection[], entrances: Link[], exits: Link[], transfers: Footpath[], from: Place, to: Place,
  deadline: number, notBefore: number, labels: Map<string, string>, direct?: Link, wheelchair = false, settings: PlanningOptions = {},
) {
  const reversed = timetable.filter((service) => service.arrival <= deadline).map((service) => ({
    ...service, from: service.to, to: service.from, seq: service.nextSeq, nextSeq: service.seq,
    departure: -service.arrival, arrival: -service.departure,
    scheduledDeparture: -(service.scheduledArrival ?? service.arrival), scheduledArrival: -service.scheduledDeparture,
    board: service.alight, alight: service.board, fromAccess: service.toAccess, toAccess: service.fromAccess,
  })).sort((a, b) => a.departure - b.departure || b.seq - a.seq);
  const journeys = scan(reversed, exits.map(reversePath), entrances.map(reversePath),
    transfers.map((path) => ({ ...path, src: path.dst, dst: path.src })), to, from, -deadline, labels,
    direct && reversePath(direct), wheelchair, settings);
  return journeys.map((journey) => {
    const legs: Leg[] = [];
    for (const leg of journey.legs.slice().reverse()) {
      if (leg.kind === 'walk') {
        const departure = legs.at(-1)?.arrival ?? -leg.arrival;
        legs.push({ ...reversePath(leg), from: leg.to, to: leg.from, fromStop: leg.toStop, toStop: leg.fromStop,
          departure, arrival: departure + leg.arrival - leg.departure });
      } else {
        legs.push({ ...leg, from: leg.to, to: leg.from, departure: -leg.arrival, arrival: -leg.departure,
          boardStop: leg.alightStop, boardSeq: leg.alightSeq, alightStop: leg.boardStop, alightSeq: leg.boardSeq,
          boardAccess: leg.alightAccess, alightAccess: leg.boardAccess,
          scheduledDeparture: -(leg.scheduledArrival ?? leg.arrival), scheduledArrival: -leg.scheduledDeparture });
      }
    }
    return { ...journey, legs, departure: legs[0].departure, arrival: legs.at(-1)!.arrival };
  }).filter((journey) => journey.departure >= notBefore && journey.arrival <= deadline)
    .sort((a, b) => b.departure - a.departure || a.arrival - b.arrival);
}

export async function planJourney(
  db: Reader, graph: Reader, meta: Metadata, from: Place, to: Place, departure: number, now: number, live?: Feed, wheelchair = false,
  settings: PlanningOptions = {},
) {
  const rail = settings.includeRail === false ? undefined : db.rail;
  const network: Reader = settings.includeRail === false && db.rail ? { all: db.all, first: db.first } : db;
  const end = settings.arriveBy ?? departure + 5 * 3600;
  const [access, exit, paths, local, stops, trains, stations] = await Promise.all([
    walkingLinks(graph, network, from, false, wheelchair, to, false, settings),
    walkingLinks(graph, network, to, true, wheelchair, undefined, false, settings),
    graph.all<Footpath>(wheelchair || settings.avoidObstacles
      ? 'SELECT src, dst, wheelchair_meters AS meters FROM footpath WHERE wheelchair_meters IS NOT NULL'
      : 'SELECT src, dst, meters FROM footpath'),
    connections(db, meta, departure, end, live, now),
    db.all<{ id: string; name: string }>('SELECT id, name FROM stops'),
    rail ? connections(rail.reader, rail.info, departure, end, undefined, now) : [],
    rail?.reader.all<{ id: string; name: string }>('SELECT id, name FROM stops') ?? [],
  ]);
  const timetable = trains.length ? [...local, ...trains].sort((a, b) => a.departure - b.departure || a.seq - b.seq) : local;
  const labels = new Map([...stops, ...stations].map(({ id, name }) => [id, name]));
  const options = settings.arriveBy === undefined
    ? scan(timetable, access.links, exit.links, paths, from, to, departure, labels, access.direct, wheelchair, settings)
    : scanArrival(timetable, access.links, exit.links, paths, from, to, settings.arriveBy, departure, labels, access.direct, wheelchair, settings);
  const trips = new Set(options.flatMap((option) => option.legs.flatMap((leg) => leg.kind === 'ride' && leg.route === '09' ? [leg.tripId] : [])));
  const vias = new Map(await Promise.all([...trips].map(async (trip) => [trip, (await lineNineTripVia(db, trip))?.via] as const)));
  for (const option of options) for (const leg of option.legs) {
    if (leg.kind !== 'ride') continue;
    const via = vias.get(leg.tripId);
    if (via) leg.via = via;
  }
  return options;
}

export async function walkingTrace(db: Reader, graph: Reader, from: Place, to: Place, wheelchair: boolean, settings?: WalkingPreferences) {
  return (await walkingLinks(graph, db, from, false, wheelchair, to, false, settings)).direct?.trace;
}

export async function transferFootsteps(db: Reader, graph: Reader, fromId: string, toId: string, wheelchair: boolean, settings?: WalkingPreferences) {
  const [from, to] = await Promise.all([getStop(db, fromId), getStop(db, toId)]);
  if (!from || !to) return;
  return (await walkingLinks(graph, db, from, false, wheelchair, to, true, settings)).direct;
}

export async function searchAddresses(query: string, signal: AbortSignal): Promise<Place[]> {
  const response = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(query)}&limit=5&lat=47.4717&lon=-0.5516`, { signal });
  if (!response.ok) throw new Error('Recherche d’adresses indisponible');
  const data = await response.json() as { features?: { geometry?: { coordinates?: number[] }; properties?: { label?: string } }[] };
  return (data.features ?? []).flatMap(({ geometry, properties }) => {
    const [lon, lat] = geometry?.coordinates ?? [];
    const name = properties?.label;
    return name && lat > 47.29 && lat < 47.67 && lon > -.83 && lon < -.22 ? [{ name, lat, lon }] : [];
  });
}
