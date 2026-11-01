ALTER TABLE "organizations" ADD COLUMN "auto_invoice" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "invoice_lead_days" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "auto_reminder" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "reminder_offsets" integer[] DEFAULT '{0,3,7,14}' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "auto_receipt" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "send_hour" integer DEFAULT 8 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "schedule_last_run_on" date;