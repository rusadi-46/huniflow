// Form tambah data yang dipakai bersama dashboard klien dan panel admin (mode bantuan).
// `action` = server action; `orgId` hanya diisi di panel admin (disisipkan sebagai hidden input).
import { formatRupiah, todayJakarta } from "@/lib/billing";
import { ActionForm } from "./action-form";
import { Button, Field, FormActions, Input, Select } from "./ui";

type Action = (prev: { error?: string; ok?: string } | undefined, form: FormData) => Promise<{ error?: string; ok?: string } | undefined>;

function Org({ orgId }: { orgId?: string }) {
  return orgId ? <input type="hidden" name="organizationId" value={orgId} /> : null;
}

export function PropertyForm({ action, orgId }: { action: Action; orgId?: string }) {
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2">
      <Org orgId={orgId} />
      <Field label="Nama properti" hint="Nama kos / lokasi, mis. Kos Melati">
        <Input name="name" required placeholder="Kos Melati" />
      </Field>
      <Field label="Jenis">
        <Select name="type" defaultValue="KOS">
          <option value="KOS">Kos</option>
          <option value="KONTRAKAN">Kontrakan / rumah sewa</option>
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Alamat (opsional)">
          <Input name="address" placeholder="Jl. Melati No. 5" />
        </Field>
      </div>
      <FormActions className="sm:col-span-2 sm:justify-end">
        <Button type="submit" className="w-full sm:w-auto">Simpan properti</Button>
      </FormActions>
    </ActionForm>
  );
}

export function UnitsForm({ action, propertyId, orgId }: { action: Action; propertyId: string; orgId?: string }) {
  return (
    <ActionForm action={action} className="grid gap-4 rounded-xl bg-slate-50/70 p-4 ring-1 ring-inset ring-slate-100 sm:grid-cols-2">
      <Org orgId={orgId} />
      <input type="hidden" name="propertyId" value={propertyId} />
      <Field label="Nama kamar" hint='Satu kamar: "A1". Banyak sekaligus: "1-10" atau "A1, A2, B1"'>
        <Input name="names" required placeholder="1-10" />
      </Field>
      <Field label="Harga sewa per bulan (Rp)" hint="Bisa diubah per penghuni nanti">
        <Input name="defaultRent" type="number" min={0} step={1000} required placeholder="800000" />
      </Field>
      <FormActions className="sm:col-span-2 sm:justify-end">
        <Button type="submit" className="w-full sm:w-auto">Simpan kamar</Button>
      </FormActions>
    </ActionForm>
  );
}

export type VacantUnit = { p: { name: string }; u: { id: string; name: string; defaultRent: number } };

export function LeaseForm({ action, vacant, orgId }: { action: Action; vacant: VacantUnit[]; orgId?: string }) {
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2">
      <Org orgId={orgId} />
      <Field label="Kamar">
        <Select name="unitId" required>
          {vacant.map(({ p, u }) => (
            <option key={u.id} value={u.id}>{u.name} — {p.name} ({formatRupiah(u.defaultRent)})</option>
          ))}
        </Select>
      </Field>
      <Field label="Nama penghuni">
        <Input name="name" required />
      </Field>
      <Field label="No. WhatsApp" hint="Tagihan & pengingat dikirim ke nomor ini">
        <Input name="phone" required inputMode="tel" placeholder="0812xxxxxxx" />
      </Field>
      <Field label="NIK (opsional)">
        <Input name="idNumber" inputMode="numeric" />
      </Field>
      <Field label="Harga sewa (Rp)">
        <Input name="rentAmount" type="number" min={0} step={1000} required defaultValue={vacant[0]?.u.defaultRent} />
      </Field>
      <Field label="Siklus">
        <Select name="cycle" defaultValue="MONTHLY">
          <option value="MONTHLY">Bulanan</option>
          <option value="YEARLY">Tahunan</option>
          <option value="DAILY">Harian</option>
        </Select>
      </Field>
      <Field label="Tanggal mulai sewa" hint="Tagihan pertama dikirim sesuai jadwal otomatis">
        <Input name="startDate" type="date" required defaultValue={todayJakarta()} />
      </Field>
      <Field label="Deposit (Rp, opsional)">
        <Input name="deposit" type="number" min={0} step={1000} defaultValue={0} />
      </Field>
      <Field label="Biaya tambahan rutin (opsional)">
        <Input name="chargeLabel" placeholder="Wifi / parkir / listrik" />
      </Field>
      <Field label="Jumlah biaya tambahan (Rp)">
        <Input name="chargeAmount" type="number" min={0} step={1000} />
      </Field>
      <FormActions className="sm:col-span-2 sm:justify-end">
        <Button type="submit" className="w-full sm:w-auto">Simpan penghuni</Button>
      </FormActions>
    </ActionForm>
  );
}

export const EXPENSE_CATEGORIES = ["Listrik", "Air", "Internet", "Kebersihan", "Perbaikan", "Gaji penjaga", "Pajak", "Lainnya"];

export function ExpenseForm({ action, properties, orgId }: { action: Action; properties: { id: string; name: string }[]; orgId?: string }) {
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-3">
      <Org orgId={orgId} />
      <Field label="Kategori">
        <Select name="category">{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
      </Field>
      <Field label="Jumlah (Rp)">
        <Input name="amount" type="number" min={0} step={500} required />
      </Field>
      <Field label="Tanggal">
        <Input name="date" type="date" required defaultValue={todayJakarta()} />
      </Field>
      {properties.length > 1 && (
        <Field label="Properti">
          <Select name="propertyId">
            <option value="">Semua / umum</option>
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      )}
      <Field label="Catatan">
        <Input name="note" placeholder="Token listrik lantai 2" />
      </Field>
      <FormActions className="sm:col-span-3 sm:justify-end">
        <Button type="submit" className="w-full sm:w-auto">Simpan</Button>
      </FormActions>
    </ActionForm>
  );
}
