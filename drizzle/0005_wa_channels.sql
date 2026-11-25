CREATE TYPE "public"."wa_channel" AS ENUM('PLATFORM', 'MANUAL', 'GATEWAY');--> statement-breakpoint
ALTER TABLE "message_logs" ADD COLUMN "channel" "wa_channel" DEFAULT 'PLATFORM' NOT NULL;--> statement-breakpoint
ALTER TABLE "message_logs" ADD COLUMN "pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "message_logs" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "wa_channel" "wa_channel" DEFAULT 'PLATFORM' NOT NULL;--> statement-breakpoint
CREATE INDEX "message_logs_org_pending_idx" ON "message_logs" USING btree ("organization_id","pending");--> statement-breakpoint
UPDATE "message_logs" SET "sent_at" = "created_at" WHERE "ok" = true;