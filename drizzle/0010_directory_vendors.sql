CREATE TABLE "directory_vendors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"source_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"vendor_type" text,
	"year_established" integer,
	"city" text,
	"state" text,
	"zip" text,
	"country" text,
	"lat" double precision,
	"lon" double precision,
	"location_approximate" boolean DEFAULT true NOT NULL,
	"website" text,
	"social_profiles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"products" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"product_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"farm" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pending_photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"photos_synced_at" timestamp with time zone,
	"indexable" boolean DEFAULT false NOT NULL,
	"claimed_vendor_id" uuid,
	"hidden_at" timestamp with time zone,
	"source_updated_at" timestamp with time zone,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "directory_vendors" ADD CONSTRAINT "directory_vendors_claimed_vendor_id_vendors_id_fk" FOREIGN KEY ("claimed_vendor_id") REFERENCES "public"."vendors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "directory_vendors_source_idx" ON "directory_vendors" USING btree ("source","source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "directory_vendors_slug_idx" ON "directory_vendors" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "directory_vendors_geo_idx" ON "directory_vendors" USING btree ("lat","lon");--> statement-breakpoint
CREATE INDEX "directory_vendors_indexable_idx" ON "directory_vendors" USING btree ("indexable","slug");--> statement-breakpoint
CREATE INDEX "directory_vendors_claimed_idx" ON "directory_vendors" USING btree ("claimed_vendor_id");