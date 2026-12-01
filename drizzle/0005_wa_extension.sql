CREATE TYPE "public"."wa_queue_status" AS ENUM('QUEUED', 'SENDING', 'SENT', 'FAILED', 'UNVERIFIED', 'NO_WA', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "wa_queue" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"invoice_id" text NOT NULL,
	"kind" "message_kind" NOT NULL,
	"to" text NOT NULL,
	"body" text NOT NULL,
	"status" "wa_queue_status" DEFAULT 'QUEUED' NOT NULL,
	"error" text,
	"claimed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "occupants" ADD COLUMN "wa_invalid_phone" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "wa_token_hash" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "wa_daily_cap" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "wa_last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "wa_queue" ADD CONSTRAINT "wa_queue_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wa_queue" ADD CONSTRAINT "wa_queue_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wa_queue_org_status_idx" ON "wa_queue" USING btree ("organization_id","status","created_at");--> statement-breakpoint
CREATE INDEX "wa_queue_org_claimed_idx" ON "wa_queue" USING btree ("organization_id","claimed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wa_queue_pending_uq" ON "wa_queue" USING btree ("invoice_id","kind") WHERE "wa_queue"."status" in ('QUEUED', 'SENDING');--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_wa_token_hash_unique" UNIQUE("wa_token_hash");