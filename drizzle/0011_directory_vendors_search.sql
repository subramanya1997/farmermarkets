CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
ALTER TABLE "directory_vendors" ADD COLUMN "search_text" text;--> statement-breakpoint
UPDATE "directory_vendors" SET "search_text" = lower(concat_ws(' ', "name", "city", "state", "vendor_type", (SELECT string_agg(p->>'name', ' ') FROM jsonb_array_elements("products") p)));--> statement-breakpoint
CREATE INDEX "directory_vendors_search_idx" ON "directory_vendors" USING gin ("search_text" gin_trgm_ops);
