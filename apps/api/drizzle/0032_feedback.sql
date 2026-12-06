CREATE TYPE "public"."feedback_kind" AS ENUM('bug', 'improvement');--> statement-breakpoint
CREATE TABLE "feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" "feedback_kind" NOT NULL,
	"message" text NOT NULL,
	"page" text DEFAULT '' NOT NULL,
	"user_id" integer,
	"username" text,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_open_idx" ON "feedback" USING btree ("done_at","created_at" desc);