"use client";

import { useEffect, useState } from "react";

const FORM_ID = "bulk-wa";

/** Centang semua tagihan di halaman ini + jumlah yang dipilih untuk kirim WA massal. */
export function BulkSelectAll() {
  const [n, setN] = useState(0);
  const [all, setAll] = useState(false);

  const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[form="${FORM_ID}"][name="invoiceIds"]`));

  useEffect(() => {
    const sync = () => {
      const b = boxes();
      const c = b.filter((x) => x.checked).length;
      setN(c);
      setAll(b.length > 0 && c === b.length);
    };
    document.addEventListener("change", sync);
    sync();
    return () => document.removeEventListener("change", sync);
  }, []);

  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        checked={all}
        onChange={(e) => {
          boxes().forEach((b) => (b.checked = e.target.checked));
          setAll(e.target.checked);
          setN(e.target.checked ? boxes().length : 0);
        }}
        className="size-4 accent-brand-600"
      />
      Pilih semua di halaman ini {n > 0 && <span className="font-semibold text-brand-700">({n} dipilih)</span>}
    </label>
  );
}
