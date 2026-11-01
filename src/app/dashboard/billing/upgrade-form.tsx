"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { Button, Field, Select } from "@/components/ui";
import { formatRupiah } from "@/lib/billing";
import { PLANS } from "@/lib/plans";
import { requestUpgrade } from "../actions";

export function UpgradeForm({ defaultPlan }: { defaultPlan: "STARTER" | "PRO" }) {
  const [plan, setPlan] = useState<"STARTER" | "PRO">(defaultPlan);
  const [period, setPeriod] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const price = period === "YEARLY" ? PLANS[plan].priceYearly : PLANS[plan].priceMonthly;
  return (
    <ActionForm action={requestUpgrade} className="grid gap-4 sm:grid-cols-2">
      <Field label="Paket">
        <Select name="plan" value={plan} onChange={(e) => setPlan(e.target.value as "STARTER" | "PRO")}>
          <option value="STARTER">Mulai — hingga {PLANS.STARTER.maxUnits} kamar</option>
          <option value="PRO">Pro — hingga {PLANS.PRO.maxUnits} kamar</option>
        </Select>
      </Field>
      <Field label="Periode">
        <Select name="period" value={period} onChange={(e) => setPeriod(e.target.value as "MONTHLY" | "YEARLY")}>
          <option value="MONTHLY">Bulanan</option>
          <option value="YEARLY">Tahunan (hemat 2 bulan)</option>
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Catatan (opsional)" hint="Mis. metode bayar yang kamu inginkan atau pertanyaan untuk tim kami.">
          <textarea name="note" rows={2} maxLength={300} className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-slate-900 shadow-[0_1px_2px_rgb(15_23_42/0.04)] outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-brand-50 to-violet-50 p-4 ring-1 ring-inset ring-brand-100 sm:col-span-2">
        <div>
          <div className="text-sm text-slate-500">Total yang dibayar</div>
          <div className="text-2xl font-extrabold tracking-tight text-slate-900">{formatRupiah(price)}<span className="ml-1 text-sm font-medium text-slate-500">/ {period === "YEARLY" ? "tahun" : "bulan"}</span></div>
        </div>
        <Button type="submit" className="w-full sm:w-auto">Ajukan upgrade</Button>
      </div>
    </ActionForm>
  );
}
