CREATE TABLE "market_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"vendor_id" uuid NOT NULL,
	"day" date NOT NULL,
	"vendor_status" text,
	"vendor_note" text,
	"vendor_updated_at" timestamp with time zone,
	"check_in" text,
	"checked_at" timestamp with time zone,
	"checked_by" text,
	"stall_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_stall_layouts" (
	"market_id" text PRIMARY KEY NOT NULL,
	"layout" jsonb DEFAULT '{"rows":[]}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "stall_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"stall_id" text NOT NULL,
	"vendor_id" uuid,
	"weekday" text,
	"day" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "stall_assignments_scope_check" CHECK (("stall_assignments"."weekday" is null) <> ("stall_assignments"."day" is null))
);
--> statement-breakpoint
ALTER TABLE "market_attendance" ADD CONSTRAINT "market_attendance_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_attendance" ADD CONSTRAINT "market_attendance_checked_by_user_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stall_assignments" ADD CONSTRAINT "stall_assignments_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "market_attendance_market_vendor_day_idx" ON "market_attendance" USING btree ("market_id","vendor_id","day");--> statement-breakpoint
CREATE INDEX "market_attendance_market_day_idx" ON "market_attendance" USING btree ("market_id","day");--> statement-breakpoint
CREATE INDEX "market_attendance_vendor_idx" ON "market_attendance" USING btree ("vendor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stall_assignments_weekday_stall_idx" ON "stall_assignments" USING btree ("market_id","weekday","stall_id") WHERE "stall_assignments"."weekday" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "stall_assignments_day_stall_idx" ON "stall_assignments" USING btree ("market_id","day","stall_id") WHERE "stall_assignments"."day" is not null;--> statement-breakpoint
CREATE INDEX "stall_assignments_vendor_idx" ON "stall_assignments" USING btree ("vendor_id");