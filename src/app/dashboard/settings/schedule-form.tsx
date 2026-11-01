"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { Button, Card, cx, Field, Icon, Select, Toggle } from "@/components/ui";
import { updateSchedule } from "../actions";

const LEAD_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30];
const OFFSET_OPTIONS = [0, 1, 2, 3, 5, 7, 10, 14, 21, 30];
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}.00 WIB`;
const leadLabel = (n: number) => (n === 0 ? "Pada hari jatuh tempo" : `H-${n} (${n} hari sebelum jatuh tempo)`);
const offsetLabel = (n: number) => (n === 0 ? "H (jatuh tempo)" : `H+${n}`);

export type ScheduleValues = {
  autoInvoice: boolean;
  invoiceLeadDays: number;
  autoReminder: boolean;
  reminderOffsets: number[];
  autoReceipt: boolean;
  sendHour: number;
};

export function ScheduleForm({ initial, locked = false }: { initial: ScheduleValues; locked?: boolean }) {
  const [v, setV] = useState(initial);
  const set = <K extends keyof ScheduleValues>(k: K, val: ScheduleValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const toggleOffset = (n: number) =>
    set("reminderOffsets", v.reminderOffsets.includes(n) ? v.reminderOffsets.filter((x) => x !== n) : [...v.reminderOffsets, n].sort((a, b) => a - b));

  // Pratinjau garis waktu
  const steps: { when: string; text: string; on: boolean }[] = [
    { when: v.invoiceLeadDays === 0 ? "H" : `H-${v.invoiceLeadDays}`, text: "Tagihan + link bayar dikirim", on: v.autoInvoice },
    ...[...v.reminderOffsets].sort((a, b) => a - b).map((n) => ({ when: n === 0 ? "H" : `H+${n}`, text: "Pengingat jika belum lunas", on: v.autoReminder })),
    { when: "Saat lunas", text: "Kuitansi dikirim", on: v.autoReceipt },
  ];

  return (
    <ActionForm action={updateSchedule} resetOnSuccess={false} className="grid gap-5 lg:grid-cols-[1fr_20rem] lg:items-start">
      <fieldset disabled={locked} className={cx("min-w-0 space-y-5 border-0 p-0", locked && "opacity-60")}>
        <Card title="Tagihan otomatis">
          <div className="space-y-4">
            <Toggle name="autoInvoice" label="Buat & kirim tagihan otomatis" description="Tagihan dibuat dan dikirim lewat WhatsApp sebelum jatuh tempo." checked={v.autoInvoice} onChange={(e) => set("autoInvoice", e.target.checked)} />
            <div className={cx("transition", !v.autoInvoice && "pointer-events-none opacity-50")}>
              <Field label="Kapan tagihan dikirim?">
                <Select name="invoiceLeadDays" value={v.invoiceLeadDays} onChange={(e) => set("invoiceLeadDays", Number(e.target.value))}>
                  {LEAD_OPTIONS.map((n) => <option key={n} value={n}>{leadLabel(n)}</option>)}
                </Select>
              </Field>
            </div>
          </div>
        </Card>

        <Card title="Pengingat otomatis">
          <div className="space-y-4">
            <Toggle name="autoReminder" label="Ingatkan penghuni yang belum bayar" description="Satu pesan per penghuni, berisi total tunggakan." checked={v.autoReminder} onChange={(e) => set("autoReminder", e.target.checked)} />
            <fieldset className={cx("transition", !v.autoReminder && "pointer-events-none opacity-50")}>
              <legend className="mb-2 text-sm font-medium text-slate-700">Kirim pengingat pada</legend>
              <div className="flex flex-wrap gap-2">
                {OFFSET_OPTIONS.map((n) => {
                  const on = v.reminderOffsets.includes(n);
                  return (
                    <label key={n} className={cx("cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition select-none has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-200", on ? "border-brand-600 bg-brand-600 text-white shadow-[var(--shadow-pop)]" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}>
                      <input type="checkbox" name="reminderOffsets" value={n} checked={on} onChange={() => toggleOffset(n)} className="sr-only" />
                      {offsetLabel(n)}
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-slate-500">H+3 artinya 3 hari setelah jatuh tempo. Berhenti otomatis begitu tagihan lunas.</p>
            </fieldset>
          </div>
        </Card>

        <Card title="Kuitansi & jam kirim">
          <div className="space-y-5">
            <Toggle name="autoReceipt" label="Kirim kuitansi saat lunas" description="Dikirim otomatis begitu pembayaran diterima atau ditandai lunas." checked={v.autoReceipt} onChange={(e) => set("autoReceipt", e.target.checked)} />
            <Field label="Jam pengiriman harian" hint="Tagihan dan pengingat dikirim sekali sehari pada jam ini (paling lambat 1 jam setelahnya). Kuitansi dikirim langsung.">
              <Select name="sendHour" value={v.sendHour} onChange={(e) => set("sendHour", Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </Select>
            </Field>
          </div>
        </Card>

        <Button type="submit" className="w-full sm:w-auto">Simpan jadwal</Button>
      </fieldset>

      {/* Pratinjau */}
      <Card title="Pratinjau jadwal" className="lg:sticky lg:top-6">
        <p className="mb-4 flex items-center gap-1.5 text-sm text-slate-500"><Icon name="clock" className="size-4" /> Dikirim pukul {hourLabel(v.sendHour)}</p>
        <ol className="relative space-y-4 border-l-2 border-slate-100 pl-5">
          {steps.map((st, i) => (
            <li key={i} className={cx("relative transition", !st.on && "opacity-40")}>
              <span className={cx("absolute top-1 -left-[1.6rem] size-3 rounded-full ring-4 ring-white", st.on ? "bg-brand-600" : "bg-slate-300")} />
              <div className="text-sm font-bold text-slate-900">{st.when}</div>
              <div className="text-sm text-slate-500">{st.on ? st.text : `${st.text} (nonaktif)`}</div>
            </li>
          ))}
        </ol>
        <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">H = tanggal jatuh tempo (awal periode sewa).</p>
      </Card>
    </ActionForm>
  );
}
