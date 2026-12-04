"""Extract the regional trains serving Angers from the public SNCF GTFS."""
import csv
import io
import sys
from collections import defaultdict
from zipfile import ZIP_DEFLATED, ZipFile


def extract(source, output):
    with ZipFile(source) as feed:
        def rows(table):
            with feed.open(table + ".txt") as entry:
                yield from csv.DictReader(io.TextIOWrapper(entry, encoding="utf-8-sig"))

        def nearby(stop):
            return 47.28 <= float(stop["stop_lat"] or 0) <= 47.67 and -.81 <= float(stop["stop_lon"] or 0) <= -.23

        stations = {stop["stop_id"]: stop for stop in rows("stops") if stop["stop_id"].startswith("StopPoint:OCETrain TER-")}
        local = {stop for stop, position in stations.items() if nearby(position)}
        lines = {route["route_id"]: route for route in rows("routes") if route["route_type"] == "2"}
        trains = {trip["trip_id"]: trip for trip in rows("trips") if trip["route_id"] in lines}
        visits_angers = set()
        for event in rows("stop_times"):
            if event["stop_id"] in local and event["trip_id"] in trains:
                visits_angers.add(event["trip_id"])
        times = defaultdict(list)
        for event in rows("stop_times"):
            if event["trip_id"] in visits_angers:
                times[event["trip_id"]].append(event)
        times = {key: events for key, events in times.items() if len(events) >= 2 and
                 all(event["stop_id"] in stations for event in events)}
        trips = [trains[key] for key in times]
        services = {trip["service_id"] for trip in trips}
        routes = {trip["route_id"] for trip in trips}
        stops = {event["stop_id"] for events in times.values() for event in events}
        if len(local & stops) < 3 or len(trips) < 100:
            raise ValueError("Le flux SNCF ne couvre pas suffisamment les gares autour d’Angers")

        def ter(value):
            return "ter:" + value

        with ZipFile(output, "w", ZIP_DEFLATED) as reduced:
            def write(table, records):
                records = iter(records)
                first = next(records)
                stream = io.StringIO(newline="")
                writer = csv.DictWriter(stream, fieldnames=first.keys())
                writer.writeheader()
                writer.writerow(first)
                writer.writerows(records)
                reduced.writestr(table + ".txt", stream.getvalue())

            write("agency", [dict(agency_id="ter", agency_name="SNCF Voyageurs", agency_url="https://www.sncf.com", agency_timezone="Europe/Paris")])
            write("feed_info", rows("feed_info"))
            write("routes", (dict(lines[key], route_id=ter(key), agency_id="ter", route_short_name="TER") for key in sorted(routes)))
            write("stops", (dict(stop_id=ter(key), stop_code=key.rsplit("-", 1)[-1],
                                 stop_name=station["stop_name"], stop_lat=station["stop_lat"],
                                 stop_lon=station["stop_lon"], wheelchair_boarding=0)
                            for key, station in sorted(stations.items()) if key in stops))
            write("trips", (dict(trip, route_id=ter(trip["route_id"]), trip_id=ter(trip["trip_id"]),
                                 service_id=ter(trip["service_id"]), shape_id="",
                                 trip_headsign=stations[max(times[trip["trip_id"]], key=lambda event: int(event["stop_sequence"]))["stop_id"]]["stop_name"])
                            for trip in trips))
            write("calendar_dates", (dict(day, service_id=ter(day["service_id"])) for day in rows("calendar_dates") if day["service_id"] in services))
            write("stop_times", (dict(event, trip_id=ter(key), stop_id=ter(event["stop_id"]))
                                for key, events in times.items() for event in events))


if __name__ == "__main__":
    extract(sys.argv[1], sys.argv[2])
