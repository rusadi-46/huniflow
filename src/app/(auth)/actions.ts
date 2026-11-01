"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { organizations, users } from "@/db/schema";
import { endSession, startSession } from "@/lib/auth";
import { normalizePhone } from "@/lib/billing";
import { isAdminEmail } from "@/lib/admin";
import { clientIp, rateLimit, resetLimit, tooMany } from "@/lib/rate-limit";

// Hash tiruan agar waktu respons sama untuk email yang tidak terdaftar (cegah enumerasi lewat timing).
const DUMMY_HASH = "$2b$12$q/P.Gbri2kDZ/5S1rDTYtuCAsqe6dv.6vI2FNCF7Q/nGp1CYBhnZK";
const BCRYPT_COST = 12;

export type FormState = { error?: string } | undefined;

const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 huruf"),
  businessName: z.string().trim().min(2, "Nama usaha/kos wajib diisi"),
  email: z.string().trim().toLowerCase().email("Email tidak valid"),
  phone: z.string().trim(),
  password: z.string().min(8, "Kata sandi minimal 8 karakter"),
});

export async function registerAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const lim = await rateLimit(`register:ip:${await clientIp()}`, 5, 3600);
  if (!lim.ok) return { error: tooMany(lim) };
  const { name, businessName, email, password } = parsed.data;
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { error: "Nomor WhatsApp tidak valid (contoh: 0812xxxxxxx)" };

  // Akun admin dibuat langsung oleh pemilik aplikasi (npm run admin:create), tidak lewat form publik.
  if (isAdminEmail(email)) return { error: "Email ini tidak dapat digunakan untuk mendaftar." };
  const exists = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (exists) return { error: "Email sudah terdaftar. Silakan masuk." };

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  const user = await db.transaction(async (tx) => {
    const [org] = await tx.insert(organizations).values({ name: businessName }).returning();
    const [u] = await tx
      .insert(users)
      .values({ organizationId: org.id, name, email, phone, passwordHash, role: "OWNER" })
      .returning();
    return u;
  });

  await startSession({ userId: user.id, organizationId: user.organizationId, role: user.role, name: user.name });
  redirect("/dashboard/properties?welcome=1");
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email tidak valid"),
  password: z.string().min(1, "Kata sandi wajib diisi"),
});

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const ip = await clientIp();
  const [byIp, byEmail] = await Promise.all([
    rateLimit(`login:ip:${ip}`, 30, 900),
    rateLimit(`login:email:${parsed.data.email}`, 8, 900),
  ]);
  if (!byIp.ok || !byEmail.ok) return { error: tooMany(byIp.ok ? byEmail : byIp) };
  const user = await db.query.users.findFirst({ where: eq(users.email, parsed.data.email) });
  const valid = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) return { error: "Email atau kata sandi salah" };
  await resetLimit(`login:email:${parsed.data.email}`);
  await startSession({ userId: user.id, organizationId: user.organizationId, role: user.role, name: user.name });
  redirect(isAdminEmail(user.email) ? "/admin" : "/dashboard");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}
