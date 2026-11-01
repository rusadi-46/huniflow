import "server-only";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "./auth";
import { safeEqual } from "./safe-compare";

/** Admin platform = pemilik aplikasi. Ditentukan lewat env ADMIN_EMAILS (pisahkan dengan koma). Kosong = tidak ada admin. */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

/** Apakah email ini milik admin platform (dipakai untuk memblokir pendaftaran & mengarahkan login). */
export function isAdminEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return adminEmails().includes(e);
}

/** Email pengguna yang sedang login jika dia admin, selain itu null. Di-cache per request. */
export const getAdmin = cache(async (): Promise<{ userId: string; email: string; name: string } | null> => {
  const s = await getSession();
  if (!s) return null;
  const allow = adminEmails();
  if (allow.length === 0) return null;
  const u = await db.query.users.findFirst({ where: eq(users.id, s.userId) });
  if (!u) return null;
  const email = u.email.toLowerCase();
  // Bandingkan aman-timing; daftar kecil sehingga aman diiterasi seluruhnya.
  const ok = allow.reduce((acc, a) => (safeEqual(a, email) ? true : acc), false);
  return ok ? { userId: u.id, email, name: u.name } : null;
});

/** Wajib admin. Selain admin mendapat 404 (keberadaan halaman tidak diungkap). */
export async function requireAdmin() {
  const a = await getAdmin();
  if (!a) notFound();
  return a;
}
