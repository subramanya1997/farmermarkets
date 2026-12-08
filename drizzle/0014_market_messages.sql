CREATE TABLE "market_message_opt_outs" (
	"vendor_id" uuid NOT NULL,
	"market_id" text NOT NULL,
	"source" text DEFAULT 'settings' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_message_opt_outs_vendor_id_market_id_pk" PRIMARY KEY("vendor_id","market_id")
);
--> statement-breakpoint
CREATE TABLE "market_message_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"market_id" text NOT NULL,
	"channel" text DEFAULT 'email' NOT NULL,
	"address" text,
	"provider_id" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"detail" text,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"opened_at" timestamp with time zone,
	"bounced_at" timestamp with time zone,
	"complained_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"unsubscribe_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_message_settings" (
	"market_id" text PRIMARY KEY NOT NULL,
	"suspended_at" timestamp with time zone,
	"suspended_by" text,
	"suspended_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"market_name" text NOT NULL,
	"channel" text DEFAULT 'email' NOT NULL,
	"kind" text DEFAULT 'custom' NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"audience" jsonb NOT NULL,
	"audience_label" text NOT NULL,
	"reply_to" text NOT NULL,
	"sent_by" text NOT NULL,
	"sent_by_role" text DEFAULT 'organizer' NOT NULL,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "market_message_opt_outs" ADD CONSTRAINT "market_message_opt_outs_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_message_recipients" ADD CONSTRAINT "market_message_recipients_message_id_market_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."market_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_message_recipients" ADD CONSTRAINT "market_message_recipients_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "market_message_recipients_message_vendor_idx" ON "market_message_recipients" USING btree ("message_id","vendor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "market_message_recipients_token_idx" ON "market_message_recipients" USING btree ("unsubscribe_token");--> statement-breakpoint
CREATE INDEX "market_message_recipients_provider_idx" ON "market_message_recipients" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "market_message_recipients_vendor_idx" ON "market_message_recipients" USING btree ("vendor_id","created_at");--> statement-breakpoint
CREATE INDEX "market_messages_market_created_idx" ON "market_messages" USING btree ("market_id","created_at");--> statement-breakpoint
CREATE INDEX "market_messages_created_idx" ON "market_messages" USING btree ("created_at");