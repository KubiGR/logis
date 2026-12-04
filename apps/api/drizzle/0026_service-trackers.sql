CREATE TABLE "service_trackers" (
	"client" text NOT NULL,
	"event_id" text NOT NULL,
	"refresh" text NOT NULL,
	"tracked_since" timestamp with time zone NOT NULL,
	CONSTRAINT "service_trackers_client_event_id_pk" PRIMARY KEY("client","event_id")
);
--> statement-breakpoint
CREATE INDEX "service_trackers_event_idx" ON "service_trackers" USING btree ("event_id");