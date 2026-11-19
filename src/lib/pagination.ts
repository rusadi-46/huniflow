// Pagination sederhana berbasis ?page=N (server-rendered, bisa dibagikan lewat URL).

export const parsePage = (raw: string | undefined): number => Math.min(Math.max(Number.parseInt(raw ?? "1", 10) || 1, 1), 10_000);

export interface PageInfo { page: number; pages: number; offset: number; size: number; total: number; from: number; to: number }

/** Hitung halaman aktif (dijepit ke rentang valid), offset, dan rentang "a–b dari N". */
export function pageInfo(total: number, requested: number, size: number): PageInfo {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(requested, pages);
  const offset = (page - 1) * size;
  return { page, pages, offset, size, total, from: total ? offset + 1 : 0, to: Math.min(total, offset + size) };
}

/** Nomor halaman yang ditampilkan: 1 … (cur-1) cur (cur+1) … last. null = elipsis. */
export function pageWindow(page: number, pages: number): (number | null)[] {
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push(null);
    out.push(n);
  });
  return out;
}
