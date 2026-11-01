import { ImageResponse } from "next/og";

export const alt = "HuniFlow — Tagih penghuni kos otomatis lewat WhatsApp";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(135deg,#312e81 0%,#4f46e5 55%,#7c3aed 100%)", color: "white" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 40, fontWeight: 800 }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: "rgba(255,255,255,0.18)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 36 }}>K</div>
          HuniFlow
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>Tagih kos otomatis lewat WhatsApp.</div>
          <div style={{ fontSize: 34, opacity: 0.85 }}>Tagihan, pengingat & kuitansi terkirim sendiri. Gratis untuk 5 kamar.</div>
        </div>
      </div>
    ),
    size,
  );
}
