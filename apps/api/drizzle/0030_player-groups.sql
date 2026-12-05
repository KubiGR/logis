ALTER TABLE "players" ADD COLUMN "group_id" integer;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "pod" integer;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "country_code" text;--> statement-breakpoint
UPDATE "players" SET
  "group_id" = CASE WHEN jsonb_typeof("raw"->'groupID') = 'number' AND ("raw"->>'groupID') ~ '^-?[0-9]{1,9}$' THEN ("raw"->>'groupID')::int END,
  "region" = CASE WHEN jsonb_typeof("raw"->'groupName') = 'string' THEN NULLIF(trim("raw"->>'groupName'), '') END,
  "pod" = CASE WHEN jsonb_typeof("raw"->'podNum') = 'number' AND ("raw"->>'podNum') ~ '^-?[0-9]{1,9}$' THEN ("raw"->>'podNum')::int END,
  "country_code" = CASE WHEN jsonb_typeof("raw"->'countryCode') = 'string' THEN NULLIF(trim("raw"->>'countryCode'), '') END
WHERE "raw" ?| array['groupID', 'groupName', 'podNum', 'countryCode'];
