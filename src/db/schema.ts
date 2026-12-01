// HuniFlow — skema data generik.
// Organisasi -> Properti -> Unit -> Sewa (lease) -> Tagihan -> Pembayaran
// Dipakai untuk kos, kontrakan, dan (nanti) perumahan.
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const propertyType = pgEnum("property_type", ["KOS", "KONTRAKAN", "PERUMAHAN"]);
export const userRole = pgEnum("user_role", ["OWNER", "STAFF"]);
export const billingCycle = pgEnum("billing_cycle", ["DAILY", "MONTHLY", "YEARLY"]);
export const leaseStatus = pgEnum("lease_status", ["ACTIVE", "ENDED"]);
export const invoiceStatus = pgEnum("invoice_status", ["UNPAID", "PAID", "CANCELLED"]);
export const paymentMethod = pgEnum("payment_method", ["GATEWAY", "CASH", "TRANSFER"]);
export const messageKind = pgEnum("message_kind", ["INVOICE", "REMINDER", "RECEIPT"]);
export const waQueueStatus = pgEnum("wa_queue_status", ["QUEUED", "SENDING", "SENT", "FAILED", "UNVERIFIED", "NO_WA", "CANCELLED"]);

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  plan: text("plan").notNull().default("FREE"),
  planExpiresAt: date("plan_expires_at"), // null = tanpa masa berlaku (gratis). Lewat tanggal ini paket kembali ke Gratis.
  // Jadwal pengiriman otomatis (zona WIB)
  autoInvoice: boolean("auto_invoice").notNull().default(true),
  invoiceLeadDays: integer("invoice_lead_days").notNull().default(3), // tagihan dikirim H-n sebelum jatuh tempo
  autoReminder: boolean("auto_reminder").notNull().default(true),
  reminderOffsets: integer("reminder_offsets").array().notNull().default([0, 3, 7, 14]), // H+n setelah jatuh tempo
  autoReceipt: boolean("auto_receipt").notNull().default(true),
  sendHour: integer("send_hour").notNull().default(8), // jam kirim (0-23 WIB)
  scheduleLastRunOn: date("schedule_last_run_on"),
  // Pengiriman lewat ekstensi browser memakai nomor pemilik sendiri. Terisi = mode ekstensi aktif.
  // Hanya hash token yang disimpan; token asli ada di paket ekstensi yang diunduh.
  waTokenHash: text("wa_token_hash").unique(),
  waDailyCap: integer("wa_daily_cap").notNull().default(50),
  waLastSeenAt: timestamp("wa_last_seen_at", { withTimezone: true }), // terakhir ekstensi meminta antrean
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("OWNER"),
  createdAt: createdAt(),
});

export const properties = pgTable(
  "properties",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: propertyType("type").notNull().default("KOS"),
    address: text("address"),
    createdAt: createdAt(),
  },
  (t) => [index("properties_org_idx").on(t.organizationId)],
);

export const units = pgTable(
  "units",
  {
    id: id(),
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // "Kamar 1A", "Blok C-12"
    defaultRent: integer("default_rent").notNull(), // Rupiah
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("units_property_name_uq").on(t.propertyId, t.name)],
);

export const occupants = pgTable(
  "occupants",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(), // format 62xxxxxxxxxx
    waInvalidPhone: text("wa_invalid_phone"), // nomor yang terbukti tidak terdaftar di WhatsApp; berlaku selama sama dengan phone
    idNumber: text("id_number"), // NIK (opsional)
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("occupants_org_idx").on(t.organizationId)],
);

export const leases = pgTable(
  "leases",
  {
    id: id(),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    occupantId: text("occupant_id")
      .notNull()
      .references(() => occupants.id, { onDelete: "cascade" }),
    rentAmount: integer("rent_amount").notNull(), // Rupiah per siklus
    cycle: billingCycle("cycle").notNull().default("MONTHLY"),
    startDate: date("start_date").notNull(), // "YYYY-MM-DD"
    endDate: date("end_date"),
    deposit: integer("deposit").notNull().default(0),
    status: leaseStatus("status").notNull().default("ACTIVE"),
    // Awal periode berikutnya yang belum ditagih. Cron memajukan nilai ini.
    nextBillDate: date("next_bill_date").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("leases_due_idx").on(t.status, t.nextBillDate), index("leases_unit_idx").on(t.unitId), index("leases_occupant_idx").on(t.occupantId)],
);

// Biaya tambahan berulang per sewa (parkir, wifi, listrik flat, dll.)
export const leaseCharges = pgTable("lease_charges", {
  id: id(),
  leaseId: text("lease_id")
    .notNull()
    .references(() => leases.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  amount: integer("amount").notNull(),
});

export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leaseId: text("lease_id")
      .notNull()
      .references(() => leases.id, { onDelete: "cascade" }),
    number: text("number").notNull().unique(), // INV-202611-AB12CD
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    dueDate: date("due_date").notNull(),
    total: integer("total").notNull(),
    status: invoiceStatus("status").notNull().default("UNPAID"),
    // Token acak untuk halaman publik /pay/[token] (penghuni tanpa login)
    publicToken: text("public_token").notNull().unique(),
    gatewayRef: text("gateway_ref"),
    gatewayUrl: text("gateway_url"),
    lastRemindedAt: timestamp("last_reminded_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("invoices_lease_period_uq").on(t.leaseId, t.periodStart), // cegah tagihan ganda
    index("invoices_org_status_idx").on(t.organizationId, t.status),
  ],
);

export const invoiceItems = pgTable("invoice_items", {
  id: id(),
  invoiceId: text("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  amount: integer("amount").notNull(),
});

export const payments = pgTable(
  "payments",
  {
  id: id(),
  invoiceId: text("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  method: paymentMethod("method").notNull(),
  gatewayRef: text("gateway_ref").unique(), // idempotensi webhook
  paidAt: timestamp("paid_at", { withTimezone: true }).notNull().defaultNow(),
  note: text("note"),
  },
  (t) => [index("payments_invoice_idx").on(t.invoiceId), index("payments_paid_at_idx").on(t.paidAt)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    propertyId: text("property_id").references(() => properties.id, { onDelete: "set null" }),
    category: text("category").notNull(),
    amount: integer("amount").notNull(),
    date: date("date").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("expenses_org_date_idx").on(t.organizationId, t.date)],
);

export const messageLogs = pgTable(
  "message_logs",
  {
  id: id(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  invoiceId: text("invoice_id"),
  kind: messageKind("kind").notNull(),
  to: text("to").notNull(),
  body: text("body").notNull(),
  ok: boolean("ok").notNull(),
  error: text("error"),
  createdAt: createdAt(),
  },
  (t) => [index("message_logs_org_created_idx").on(t.organizationId, t.createdAt), index("message_logs_invoice_idx").on(t.invoiceId)],
);

// Antrean pesan untuk ekstensi browser. Hasil akhirnya disalin ke message_logs sebagai riwayat.
export const waQueue = pgTable(
  "wa_queue",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    kind: messageKind("kind").notNull(),
    to: text("to").notNull(),
    body: text("body").notNull(),
    status: waQueueStatus("status").notNull().default("QUEUED"),
    error: text("error"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("wa_queue_org_status_idx").on(t.organizationId, t.status, t.createdAt),
    index("wa_queue_org_claimed_idx").on(t.organizationId, t.claimedAt),
    // Satu tagihan tidak boleh punya dua pesan sejenis yang sama-sama menunggu.
    uniqueIndex("wa_queue_pending_uq").on(t.invoiceId, t.kind).where(sql`${t.status} in ('QUEUED', 'SENDING')`),
  ],
);

// Pengajuan upgrade paket dari pemilik usaha; disetujui/ditolak oleh admin platform.
export const planRequests = pgTable(
  "plan_requests",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    requestedPlan: text("requested_plan").notNull(), // STARTER | PRO
    period: text("period").notNull(), // MONTHLY | YEARLY
    amount: integer("amount").notNull(), // nominal yang harus dibayar (Rp), dihitung server
    note: text("note"),
    status: text("status").notNull().default("PENDING"), // PENDING | APPROVED | REJECTED
    adminNote: text("admin_note"),
    createdAt: createdAt(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [index("plan_requests_status_idx").on(t.status, t.createdAt), index("plan_requests_org_idx").on(t.organizationId)],
);

// Catatan audit: setiap aksi admin platform atas nama klien (transparansi & keamanan).
export const adminAudit = pgTable(
  "admin_audit",
  {
    id: id(),
    adminEmail: text("admin_email").notNull(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    action: text("action").notNull(), // mis. "CREATE_PROPERTY"
    detail: text("detail"),
    createdAt: createdAt(),
  },
  (t) => [index("admin_audit_org_idx").on(t.organizationId, t.createdAt)],
);

// Pembatas percobaan (login/daftar). Berbasis DB agar berlaku lintas instance serverless.
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

// ---- Relasi (untuk db.query.*) ----
export const organizationsRelations = relations(organizations, ({ many }) => ({
  users: many(users),
  planRequests: many(planRequests),
  properties: many(properties),
  occupants: many(occupants),
}));
export const propertiesRelations = relations(properties, ({ one, many }) => ({
  organization: one(organizations, { fields: [properties.organizationId], references: [organizations.id] }),
  units: many(units),
}));
export const unitsRelations = relations(units, ({ one, many }) => ({
  property: one(properties, { fields: [units.propertyId], references: [properties.id] }),
  leases: many(leases),
}));
export const occupantsRelations = relations(occupants, ({ many }) => ({
  leases: many(leases),
}));
export const leasesRelations = relations(leases, ({ one, many }) => ({
  unit: one(units, { fields: [leases.unitId], references: [units.id] }),
  occupant: one(occupants, { fields: [leases.occupantId], references: [occupants.id] }),
  extraCharges: many(leaseCharges),
  invoices: many(invoices),
}));
export const leaseChargesRelations = relations(leaseCharges, ({ one }) => ({
  lease: one(leases, { fields: [leaseCharges.leaseId], references: [leases.id] }),
}));
export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  organization: one(organizations, { fields: [invoices.organizationId], references: [organizations.id] }),
  lease: one(leases, { fields: [invoices.leaseId], references: [leases.id] }),
  items: many(invoiceItems),
  payments: many(payments),
}));
export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, { fields: [invoiceItems.invoiceId], references: [invoices.id] }),
}));
export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(invoices, { fields: [payments.invoiceId], references: [invoices.id] }),
}));
export const expensesRelations = relations(expenses, ({ one }) => ({
  property: one(properties, { fields: [expenses.propertyId], references: [properties.id] }),
}));
export const planRequestsRelations = relations(planRequests, ({ one }) => ({
  organization: one(organizations, { fields: [planRequests.organizationId], references: [organizations.id] }),
}));
