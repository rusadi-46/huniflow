"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/primitives";
import { connectGateway, disconnectGateway } from "../wa/actions";

type Status = { state: "disconnected" | "connecting" | "qr" | "connected"; qr?: string; me?: string; queued?: number; error?: string };

/** Status koneksi WA Web + QR untuk login, diperbarui otomatis tiap 3 detik. */
export function WaGatewayPanel() {
  const [st, setSt] = useState<Status | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch("/api/wa/status", { cache: "no-store" });
        if (alive && r.ok) setSt(await r.json());
      } catch {
        /* coba lagi di tick berikutnya */
      }
    };
    tick();
    const t = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  if (!st) return <p className="text-sm text-slate-500">Memeriksa koneksi WhatsApp…</p>;

  if (st.state === "connected") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200">
        <span className="flex items-center gap-2 text-sm text-emerald-900">
          <Icon name="check" className="size-4" /> Tersambung{st.me ? <> sebagai <b>+{st.me}</b></> : null}
          {st.queued ? <span className="text-emerald-700"> · {st.queued} pesan antre</span> : null}
        </span>
        <form action={disconnectGateway}>
          <button className="text-sm font-medium text-rose-700 hover:underline">Putuskan</button>
        </form>
      </div>
    );
  }

  if (st.state === "qr" && st.qr) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl bg-slate-50 p-4 text-center ring-1 ring-slate-200 sm:flex-row sm:text-left">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={st.qr} alt="QR login WhatsApp" className="size-56 rounded-lg bg-white p-2" />
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li>Buka WhatsApp di HP yang nomornya dipakai untuk menagih.</li>
          <li>Ketuk <b>⋮ / Setelan → Perangkat tertaut → Tautkan perangkat</b>.</li>
          <li>Arahkan kamera ke QR ini. Halaman akan berubah otomatis setelah tersambung.</li>
        </ol>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
      <span className="text-sm text-amber-900">
        {st.state === "connecting" ? "Menyiapkan koneksi…" : "WhatsApp belum tersambung."}
        {st.error && st.state === "disconnected" && <span className="block text-xs text-amber-700">{st.error}</span>}
      </span>
      {st.state !== "connecting" && (
        <form action={connectGateway}>
          <button className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800">
            <Icon name="chat" className="size-4" /> Sambungkan WhatsApp
          </button>
        </form>
      )}
    </div>
  );
}
