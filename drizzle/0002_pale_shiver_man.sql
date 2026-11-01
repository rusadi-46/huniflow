CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "leases_unit_idx" ON "leases" USING btree ("unit_id");--> statement-breakpoint
CREATE INDEX "leases_occupant_idx" ON "leases" USING btree ("occupant_id");--> statement-breakpoint
CREATE INDEX "message_logs_org_created_idx" ON "message_logs" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "message_logs_invoice_idx" ON "message_logs" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "payments_invoice_idx" ON "payments" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "payments_paid_at_idx" ON "payments" USING btree ("paid_at");