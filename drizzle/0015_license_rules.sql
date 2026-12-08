CREATE TABLE IF NOT EXISTS "vendor_document_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"pathname" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"expires_on" date,
	"uploaded_at" timestamp with time zone NOT NULL,
	"replaced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vendor_document_requests" (
	"application_id" uuid NOT NULL,
	"requirement_key" text NOT NULL,
	"asked_by" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_document_requests_application_id_requirement_key_pk" PRIMARY KEY("application_id","requirement_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "compliance_reminders" (
	"kind" text NOT NULL,
	"subject_id" text NOT NULL,
	"period" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "compliance_reminders_kind_subject_id_period_pk" PRIMARY KEY("kind","subject_id","period")
);
--> statement-breakpoint
ALTER TABLE "vendor_document_versions" ADD CONSTRAINT "vendor_document_versions_document_id_vendor_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."vendor_documents"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "vendor_document_requests" ADD CONSTRAINT "vendor_document_requests_application_id_vendor_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."vendor_applications"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendor_document_versions_document_idx" ON "vendor_document_versions" USING btree ("document_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "vendor_document_versions_pathname_idx" ON "vendor_document_versions" USING btree ("pathname");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendor_document_expiry_idx" ON "vendor_documents" USING btree ("expires_on") WHERE "expires_on" IS NOT NULL;
