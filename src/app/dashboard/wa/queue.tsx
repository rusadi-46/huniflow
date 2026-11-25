"use client";

import { useState, useTransition } from "react";
import { Avatar, Button, Chip, Icon } from "@/components/ui";
import { markSent, skip } from "./actions";

export interface QueueItem {
  id: string;
  name: string;
  unit: string | null;
  kind: "INVOICE" | "REMINDER" | "RECEIPT";
  phone: string;
  body: string;
  link: string; // https://wa.me/...
  note: string | null;
}

const KIND = { INVOICE: "Tagihan", REMINDER: "Pengingat", RECEIPT: "Kuitansi" } as const;

/**
 * Antrean kirim manual. Mode "kirim berurutan" = bulk send gratis: satu ketukan membuka WhatsApp dengan
 * pesan sudah terisi, pesan ditandai terkirim, dan pesan berikutnya langsung siap.
 */
export function ManualQueue({ items: initial }: { items: QueueItem[] }) {
  const [items, setItems] = useState(initial);
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const [, start] = useTransition();
  const total = items.length + done;
  const current = items[0];

  const finish = (id: string, action: "sent" | "skip") => {
    setItems((xs) => xs.filter((x) => x.id !== id));
    setDone((d) => d + 1);
    start(async () => {
      await (action === "sent" ? markSent([id]) : skip([id]));
    });
  };

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <Icon name="check" className="mx-auto size-8 text-emerald-600" />
        <div className="mt-2 font-semibold text-emerald-900">{done > 0 ? `Selesai! ${done} pesan diproses.` : "Tidak ada pesan yang menunggu dikirim."}</div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Kirim berurutan */}
      <section className="rounded-2xl border border-brand-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-slate-900">Kirim berurutan</h2>
            <p className="text-sm text-slate-500">Tekan tombol hijau, tekan Kirim di WhatsApp, lalu kembali ke sini untuk pesan berikutnya.</p>
          </div>
          <span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 tabular-nums">{done} / {total}</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(done / total) * 100}%` }} />
        </div>

        {!running ? (
          <Button className="mt-4 w-full sm:w-auto" onClick={() => setRunning(true)}>
            <Icon name="send" className="size-4" /> Mulai kirim ({items.length} pesan)
          </Button>
        ) : (
          <div className="mt-4 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
            <div className="flex items-center gap-3">
              <Avatar name={current.name} />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">{current.name}{current.unit && <span className="font-normal text-slate-500"> · {current.unit}</span>}</div>
                <div className="text-xs text-slate-500">{current.phone} · {KIND[current.kind]}</div>
              </div>
            </div>
            <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-white p-3 font-sans text-sm whitespace-pre-wrap text-slate-700 ring-1 ring-slate-100">{current.body}</pre>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <a
                href={current.link}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => finish(current.id, "sent")}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-base font-semibold text-white hover:bg-emerald-700"
              >
                <Icon name="chat" /> Buka WhatsApp & kirim
              </a>
              <Button variant="secondary" className="min-h-12" onClick={() => finish(current.id, "skip")}>Lewati</Button>
            </div>
          </div>
        )}
      </section>

      {/* Daftar lengkap */}
      <ul className="space-y-2">
        {items.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
            <Avatar name={m.name} />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900">{m.name}{m.unit && <span className="font-normal text-slate-500"> · {m.unit}</span>}</div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Chip>{KIND[m.kind]}</Chip>
                <span className="text-xs text-slate-500">{m.phone}</span>
              </div>
              {m.note && <div className="mt-1 text-xs text-amber-700">{m.note}</div>}
            </div>
            <a
              href={m.link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => finish(m.id, "sent")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Icon name="chat" className="size-4" /> Kirim via WA
            </a>
            <button onClick={() => finish(m.id, "skip")} className="min-h-9 rounded-xl px-2 text-sm text-slate-500 hover:bg-slate-100">Lewati</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
