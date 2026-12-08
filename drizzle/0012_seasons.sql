CREATE TYPE "public"."market_season_status" AS ENUM('upcoming', 'current', 'past');--> statement-breakpoint
ALTER TYPE "public"."vendor_application_status" ADD VALUE 'waitlisted';--> statement-breakpoint
CREATE TABLE "market_seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"name" text NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"applications_open_on" date,
	"applications_close_on" date,
	"status" "market_season_status" DEFAULT 'current' NOT NULL,
	"questions" jsonb,
	"categories" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"returning_invited" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "vendor_applications_vendor_market_idx";--> statement-breakpoint
ALTER TABLE "vendor_applications" ADD COLUMN "season_id" uuid;--> statement-breakpoint
ALTER TABLE "vendor_applications" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "vendor_applications" ADD COLUMN "answers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_applications" ADD COLUMN "waitlist_position" integer;--> statement-breakpoint
CREATE INDEX "market_seasons_market_idx" ON "market_seasons" USING btree ("market_id");--> statement-breakpoint
CREATE UNIQUE INDEX "market_seasons_current_idx" ON "market_seasons" USING btree ("market_id") WHERE "market_seasons"."status" = 'current';--> statement-breakpoint
CREATE UNIQUE INDEX "market_seasons_upcoming_idx" ON "market_seasons" USING btree ("market_id") WHERE "market_seasons"."status" = 'upcoming';--> statement-breakpoint
ALTER TABLE "vendor_applications" ADD CONSTRAINT "vendor_applications_season_id_market_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."market_seasons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vendor_applications_season_idx" ON "vendor_applications" USING btree ("season_id");--> statement-breakpoint
-- Backfill: every market that already has applications gets a default current
-- season, and its applications join it, so nothing changes for vendors or pages.
INSERT INTO "market_seasons" ("market_id", "name", "status")
SELECT DISTINCT a."market_id", to_char(now(), 'YYYY') || ' season', 'current'::"market_season_status"
FROM "vendor_applications" a
WHERE NOT EXISTS (SELECT 1 FROM "market_seasons" s WHERE s."market_id" = a."market_id" AND s."status" = 'current');--> statement-breakpoint
UPDATE "vendor_applications" a
SET "season_id" = s."id"
FROM "market_seasons" s
WHERE a."season_id" IS NULL AND s."market_id" = a."market_id" AND s."status" = 'current';--> statement-breakpoint
ALTER TABLE "vendor_applications" ADD CONSTRAINT "vendor_applications_vendor_market_season_idx" UNIQUE NULLS NOT DISTINCT("vendor_id","market_id","season_id");