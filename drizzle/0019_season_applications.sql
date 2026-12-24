CREATE TABLE "season_application_drafts" (
	"vendor_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"draft" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "season_application_drafts_vendor_id_season_id_pk" PRIMARY KEY("vendor_id","season_id")
);
--> statement-breakpoint
CREATE TABLE "season_application_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"submission" jsonb NOT NULL,
	"decisions" jsonb NOT NULL,
	"status" "vendor_application_status" NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "season_form_history" (
	"season_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"form" jsonb NOT NULL,
	CONSTRAINT "season_form_history_season_id_revision_pk" PRIMARY KEY("season_id","revision")
);
--> statement-breakpoint
ALTER TABLE "vendor_applications" ADD COLUMN "season_submission" jsonb;--> statement-breakpoint
ALTER TABLE "vendor_applications" ADD COLUMN "season_decisions" jsonb;--> statement-breakpoint
ALTER TABLE "market_seasons" ADD COLUMN "legacy_form" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "market_seasons" ADD COLUMN "offer_draft" jsonb;--> statement-breakpoint
ALTER TABLE "market_seasons" ADD COLUMN "published_form" jsonb;--> statement-breakpoint
ALTER TABLE "market_seasons" ADD COLUMN "form_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "market_seasons" ADD COLUMN "intake_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "season_application_drafts" ADD CONSTRAINT "season_application_drafts_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_application_drafts" ADD CONSTRAINT "season_application_drafts_season_id_market_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."market_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_application_history" ADD CONSTRAINT "season_application_history_application_id_vendor_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."vendor_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_form_history" ADD CONSTRAINT "season_form_history_season_id_market_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."market_seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "season_application_history_idx" ON "season_application_history" USING btree ("application_id");
--> statement-breakpoint
-- Local registration dates are inclusive. Convert each midnight independently
-- so a daylight-saving transition can yield a 23- or 25-hour registration day.
CREATE FUNCTION season_registration_instants() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  f jsonb := NEW.published_form;
  zone_name text := f #>> '{offer,timezone}';
  first_day date := (f->>'applicationsOpenOn')::date;
  last_day date := coalesce(f->>'applicationsCloseOn', f->>'endsOn')::date;
BEGIN
  NEW.published_form := f || jsonb_build_object(
    'opensAt', to_char((first_day::timestamp AT TIME ZONE zone_name) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'closesAt', to_char(((last_day + 1)::timestamp AT TIME ZONE zone_name) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER season_registration_instants BEFORE UPDATE OF published_form ON market_seasons
FOR EACH ROW WHEN (NEW.published_form IS NOT NULL) EXECUTE FUNCTION season_registration_instants();
--> statement-breakpoint
-- Lock only the target form during finalization. A concurrent pause or republish
-- either precedes this check or waits for the complete application to commit.
CREATE FUNCTION check_season_intake() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s market_seasons%ROWTYPE;
  local_day text;
BEGIN
  IF NEW.season_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO STRICT s FROM market_seasons WHERE id = NEW.season_id AND market_id = NEW.market_id FOR SHARE;
  IF s.status = 'past' THEN RAISE EXCEPTION 'season_intake_changed'; END IF;
  IF s.legacy_form THEN RETURN NEW; END IF;
  local_day := to_char(statement_timestamp() AT TIME ZONE (s.published_form #>> '{offer,timezone}'), 'YYYY-MM-DD');
  IF s.intake_paused OR s.published_form IS NULL
     OR s.published_form->'revision' IS DISTINCT FROM NEW.season_submission #> '{request,revision}'
     OR statement_timestamp() < (s.published_form->>'opensAt')::timestamptz
     OR statement_timestamp() >= (s.published_form->>'closesAt')::timestamptz
     OR (NEW.season_submission #>> '{request,dates,0}') < local_day
     OR EXISTS (SELECT FROM market_vendor_checklists WHERE market_id = NEW.market_id AND settings->>'accepting' = 'false')
  THEN RAISE EXCEPTION 'season_intake_changed'; END IF;
  DELETE FROM season_application_drafts WHERE vendor_id = NEW.vendor_id AND season_id = NEW.season_id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_season_intake BEFORE INSERT OR UPDATE OF season_submission ON vendor_applications
FOR EACH ROW EXECUTE FUNCTION check_season_intake();
--> statement-breakpoint
CREATE FUNCTION record_season_form() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO season_form_history (season_id,revision,form)
  VALUES (NEW.id,(NEW.published_form->>'revision')::integer,NEW.published_form);
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER record_season_form AFTER UPDATE OF published_form ON market_seasons
FOR EACH ROW WHEN (NEW.published_form IS DISTINCT FROM OLD.published_form AND NEW.published_form IS NOT NULL)
EXECUTE FUNCTION record_season_form();
--> statement-breakpoint
CREATE FUNCTION record_season_application() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO season_application_history (application_id,submission,decisions,status)
  VALUES (NEW.id,NEW.season_submission,NEW.season_decisions,NEW.status);
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER record_season_application AFTER INSERT OR UPDATE OF season_submission,season_decisions,status ON vendor_applications
FOR EACH ROW WHEN (NEW.season_submission IS NOT NULL) EXECUTE FUNCTION record_season_application();

--> statement-breakpoint
-- Serialize saves with the final submit. A delayed autosave cannot resurrect
-- a sent application or replace the draft after a different revision opened.
CREATE FUNCTION guard_season_draft() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  revision jsonb;
BEGIN
  SELECT published_form->'revision' INTO revision FROM market_seasons
    WHERE id = NEW.season_id AND status <> 'past' FOR UPDATE;
  IF revision IS NULL OR revision IS DISTINCT FROM NEW.draft #> '{request,revision}'
     OR EXISTS (SELECT FROM vendor_applications WHERE vendor_id = NEW.vendor_id
        AND season_id = NEW.season_id AND status IN ('pending','approved','waitlisted'))
  THEN RETURN NULL; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guard_season_draft BEFORE INSERT OR UPDATE ON season_application_drafts
FOR EACH ROW EXECUTE FUNCTION guard_season_draft();
