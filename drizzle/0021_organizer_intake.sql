ALTER TABLE "vendor_applications" ADD COLUMN "market_business" jsonb;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "market_only" boolean DEFAULT false NOT NULL;