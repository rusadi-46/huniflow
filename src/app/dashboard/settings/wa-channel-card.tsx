import { Button, Card } from "@/components/ui";
import { isPlatformSimulated } from "@/lib/whatsapp";
import { isGatewayConfigured } from "@/lib/wa-gateway";
import { setWaChannel } from "../wa/actions";
import { WaGatewayPanel } from "./wa-gateway-panel";

type Channel = "PLATFORM" | "MANUAL" | "GATEWAY";

/** Pilihan cara kirim WhatsApp per usaha. */
export function WaChannelCard({ channel }: { channel: Channel }) {
  const gatewayReady = isGatewayConfigured();
  const options: { value: Channel; title: string; desc: string; disabled?: boolean; tag?: string }[] = [
    {
      value: "MANUAL",
      title: "Manual lewat HP kamu",
      tag: "Gratis",
      desc: "Pesan masuk antrean. Tekan \"Kirim via WA\", WhatsApp terbuka dengan nomor & isi tagihan sudah terisi, tinggal tekan Kirim. Bisa kirim berurutan untuk banyak penghuni sekaligus.",
    },
    {
      value: "GATEWAY",
      title: "Otomatis lewat WA Web kamu",
      tag: "Gratis",
      desc: gatewayReady
        ? "Sambungkan WhatsApp kamu sekali dengan scan QR. Tagihan & pengingat terkirim sendiri di belakang layar dari nomor kamu. Cara tidak resmi: pakai nomor khusus usaha dan jangan untuk spam."
        : "Belum tersedia di server ini. Pasang layanan wa-gateway lalu isi WA_GATEWAY_URL dan WA_GATEWAY_TOKEN.",
      disabled: !gatewayReady,
    },
    {
      value: "PLATFORM",
      title: "Otomatis lewat nomor HuniFlow",
      desc: isPlatformSimulated()
        ? "Dikirim dari nomor resmi HuniFlow (Fonnte). Saat ini mode simulasi: FONNTE_TOKEN belum diisi, pesan tidak benar-benar terkirim."
        : "Dikirim otomatis dari nomor resmi HuniFlow, tanpa perlu HP kamu.",
    },
  ];

  return (
    <div id="wa" className="scroll-mt-24">
      <Card title="Cara kirim WhatsApp">
        <form action={setWaChannel} className="space-y-2">
          {options.map((o) => (
            <label
              key={o.value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition has-[:checked]:border-brand-400 has-[:checked]:bg-brand-50/60 ${o.disabled ? "cursor-not-allowed opacity-60" : "border-slate-200 hover:bg-slate-50"}`}
            >
              <input type="radio" name="channel" value={o.value} defaultChecked={channel === o.value} disabled={o.disabled} className="mt-1 size-4 accent-brand-600" />
              <span className="min-w-0 text-sm">
                <span className="flex items-center gap-2 font-semibold text-slate-900">
                  {o.title}
                  {o.tag && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{o.tag}</span>}
                </span>
                <span className="mt-0.5 block text-slate-500">{o.desc}</span>
              </span>
            </label>
          ))}
          <Button type="submit" className="mt-2">Simpan cara kirim</Button>
        </form>

        {channel === "GATEWAY" && gatewayReady && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <WaGatewayPanel />
          </div>
        )}
      </Card>
    </div>
  );
}
