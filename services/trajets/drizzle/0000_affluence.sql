CREATE TABLE occupancy (
  trip TEXT NOT NULL,
  service_day TEXT NOT NULL,
  reporter TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('low', 'medium', 'high')),
  seen INTEGER NOT NULL,
  PRIMARY KEY (trip, service_day, reporter)
);
--> statement-breakpoint
CREATE INDEX occupancy_seen ON occupancy(seen);
--> statement-breakpoint
CREATE INDEX occupancy_reporter ON occupancy(reporter, seen);
