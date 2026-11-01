"use client";

/** Tombol Batal: kosongkan form dan tutup panel (<details>) yang membungkusnya. */
export function CancelButton({ label = "Batal" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.currentTarget.form?.reset();
        e.currentTarget.closest("details")?.removeAttribute("open");
      }}
      className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 active:bg-slate-100 sm:w-auto"
    >
      {label}
    </button>
  );
}
