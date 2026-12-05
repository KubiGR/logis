ALTER TABLE "fetch_queue" ALTER COLUMN "round" SET DATA TYPE real;--> statement-breakpoint
ALTER TABLE "games" ALTER COLUMN "round" SET DATA TYPE real;--> statement-breakpoint
ALTER TABLE "team_matchups" ALTER COLUMN "round" SET DATA TYPE real;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "extra_rounds" real[] DEFAULT '{}'::real[] NOT NULL;