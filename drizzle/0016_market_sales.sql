CREATE TABLE "market_sales_settings" (
	"market_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"splits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_token_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"issued_cents" integer DEFAULT 0 NOT NULL,
	"transactions" integer,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_token_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"vendor_id" uuid,
	"vendor_name" text NOT NULL,
	"redeemed_cents" integer DEFAULT 0 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vendor_sales_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vendor_id" uuid NOT NULL,
	"market_id" text NOT NULL,
	"day" date NOT NULL,
	"absent" boolean DEFAULT false NOT NULL,
	"total_cents" integer DEFAULT 0 NOT NULL,
	"cash_cents" integer,
	"card_cents" integer,
	"snap_cents" integer,
	"token_cents" integer,
	"incentive_cents" integer,
	"note" text,
	"source" text DEFAULT 'vendor' NOT NULL,
	"entered_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "market_sales_settings" ADD CONSTRAINT "market_sales_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_token_issues" ADD CONSTRAINT "market_token_issues_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_token_redemptions" ADD CONSTRAINT "market_token_redemptions_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_token_redemptions" ADD CONSTRAINT "market_token_redemptions_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_sales_reports" ADD CONSTRAINT "vendor_sales_reports_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_sales_reports" ADD CONSTRAINT "vendor_sales_reports_entered_by_user_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "market_token_issues_market_day_kind_idx" ON "market_token_issues" USING btree ("market_id","day","kind");--> statement-breakpoint
CREATE INDEX "market_token_redemptions_market_day_idx" ON "market_token_redemptions" USING btree ("market_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_sales_reports_vendor_market_day_idx" ON "vendor_sales_reports" USING btree ("vendor_id","market_id","day");--> statement-breakpoint
CREATE INDEX "vendor_sales_reports_market_day_idx" ON "vendor_sales_reports" USING btree ("market_id","day");