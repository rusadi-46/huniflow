// Pencarian sederhana untuk daftar di dashboard: ?q=... (GET, bisa dibagikan lewat URL).

/** Bersihkan input pencarian: spasi, panjang maksimal, dan karakter khusus LIKE (% _ \\). */
export function parseQ(raw: string | undefined): string {
  return (raw ?? "").replace(/[%_\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
}

/** Pola ILIKE "%q%" (q sudah dibersihkan parseQ). */
export const likePattern = (q: string) => `%${q}%`;

/** Nomor WA tersimpan sebagai 62xxxx; pengguna biasa mengetik 08xxxx. */
export function phoneQuery(q: string): string | null {
  const d = q.replace(/[\s-]/g, "");
  if (!/^\+?\d{3,}$/.test(d)) return null;
  const digits = d.replace(/^\+/, "");
  return digits.startsWith("0") ? "62" + digits.slice(1) : digits;
}

/** Cocok jika SEMUA kata di q ada di salah satu field (tanpa peduli huruf besar/kecil). */
export function matchesAll(q: string, fields: (string | null | undefined)[]): boolean {
  if (!q) return true;
  const hay = fields.filter(Boolean).join(" ").toLowerCase();
  const phone = phoneQuery(q);
  if (phone && hay.includes(phone)) return true;
  return q.toLowerCase().split(" ").every((w) => hay.includes(w));
}
