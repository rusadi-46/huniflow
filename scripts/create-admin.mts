// Membuat / memperbarui akun admin platform (pemilik aplikasi) LANGSUNG di database — tanpa form pendaftaran.
//
// Pakai:
//   npm run admin:create -- email@domain.com                (password acak dibuat & ditampilkan sekali)
//   npm run admin:create -- email@domain.com 'PasswordKuat123!' "Nama Admin"
//
// Setelah itu pastikan email yang sama ada di env ADMIN_EMAILS (server production juga).
import nextEnv from "@next/env";
import { randomBytes } from "node:crypto";

nextEnv.loadEnvConfig(process.cwd());

const [emailArg, passwordArg, nameArg] = process.argv.slice(2);
const email = emailArg?.trim().toLowerCase();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Pakai: npm run admin:create -- email@domain.com [password] [nama]");
  process.exit(1);
}
if (passwordArg && passwordArg.length < 12) {
  console.error("Password admin minimal 12 karakter.");
  process.exit(1);
}

const { default: bcrypt } = await import("bcryptjs");
const { eq } = await import("drizzle-orm");
const { db } = await import("../src/db/index");
const { organizations, users } = await import("../src/db/schema");

const generated = !passwordArg;
const password = passwordArg ?? randomBytes(12).toString("base64url");
const passwordHash = await bcrypt.hash(password, 12);

const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
if (existing) {
  await db.update(users).set({ passwordHash }).where(eq(users.id, existing.id));
  console.log(`Akun ${email} sudah ada: password diperbarui.`);
} else {
  await db.transaction(async (tx) => {
    // Usaha internal agar akun bisa login; paket Pro tanpa masa berlaku, tidak dihitung sebagai pelanggan.
    const [org] = await tx.insert(organizations).values({ name: "HuniFlow Admin", plan: "PRO" }).returning();
    await tx.insert(users).values({ organizationId: org.id, name: nameArg?.trim() || "Admin HuniFlow", email, passwordHash, role: "OWNER" });
  });
  console.log(`Akun admin ${email} dibuat.`);
}
if (generated) console.log(`Password (simpan sekarang, tidak ditampilkan lagi): ${password}`);

const allowed = (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(",").map((e) => e.trim());
if (!allowed.includes(email)) console.warn(`PERHATIAN: ${email} belum ada di ADMIN_EMAILS — tambahkan agar bisa membuka /admin.`);
process.exit(0);
