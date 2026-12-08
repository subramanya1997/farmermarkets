CREATE TABLE IF NOT EXISTS "market_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"kind" text NOT NULL,
	"summary" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"ref_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reverted_at" timestamp with time zone,
	"reverted_by" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "market_settings" (
	"market_id" text PRIMARY KEY NOT NULL,
	"review_required" boolean DEFAULT false NOT NULL,
	"setup_dismissed_at" timestamp with time zone,
	"setup_listing_checked_at" timestamp with time zone,
	"setup_link_shared_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "market_team_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"email" text NOT NULL,
	"role" text DEFAULT 'helper' NOT NULL,
	"invited_by" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"send_count" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	"accepted_by" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "market_vendor_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"email" text NOT NULL,
	"business_name" text DEFAULT '' NOT NULL,
	"products" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" text NOT NULL,
	"status" text DEFAULT 'invited' NOT NULL,
	"send_count" integer DEFAULT 0 NOT NULL,
	"last_sent_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"accepted_user_id" text,
	"vendor_id" uuid,
	"application_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"href" text NOT NULL,
	"market_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "market_managers" ADD COLUMN IF NOT EXISTS "role" text DEFAULT 'owner' NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "market_audit_log_created_idx" ON "market_audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "market_audit_log_market_idx" ON "market_audit_log" USING btree ("market_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "market_team_invites_market_idx" ON "market_team_invites" USING btree ("market_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "market_team_invites_email_idx" ON "market_team_invites" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "market_team_invites_open_idx" ON "market_team_invites" USING btree ("market_id","email") WHERE status = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "market_vendor_invites_market_email_idx" ON "market_vendor_invites" USING btree ("market_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "market_vendor_invites_token_idx" ON "market_vendor_invites" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "market_vendor_invites_application_idx" ON "market_vendor_invites" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");