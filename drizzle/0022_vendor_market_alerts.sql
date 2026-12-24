CREATE TABLE "vendor_market_alerts" (
	"user_id" text PRIMARY KEY NOT NULL,
	"area" text NOT NULL,
	"lat_hundredths" integer NOT NULL,
	"lon_hundredths" integer NOT NULL,
	"radius_miles" integer NOT NULL,
	"baseline" text[] DEFAULT '{}' NOT NULL,
	"revision" uuid DEFAULT gen_random_uuid() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "delivery_key" text;--> statement-breakpoint
ALTER TABLE "vendor_market_alerts" ADD CONSTRAINT "vendor_market_alerts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_delivery_idx" ON "notifications" USING btree ("user_id","delivery_key") WHERE "notifications"."delivery_key" is not null;