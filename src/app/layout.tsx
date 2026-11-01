import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "HuniFlow — Tagih penghuni kos otomatis lewat WhatsApp", template: "%s | HuniFlow" },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["aplikasi kos", "tagih kos otomatis", "pengingat sewa kos WhatsApp", "manajemen kos", "aplikasi kontrakan", "tagihan QRIS kos", "software pemilik kos"],
  authors: [{ name: SITE_NAME }],
  alternates: { canonical: "/" },
  openGraph: { type: "website", locale: "id_ID", siteName: SITE_NAME, url: "/", title: "HuniFlow — Tagih penghuni kos otomatis lewat WhatsApp", description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: "HuniFlow — Tagih penghuni kos otomatis lewat WhatsApp", description: SITE_DESCRIPTION },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#4f46e5" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body className="min-h-screen text-slate-900 antialiased">{children}</body>
    </html>
  );
}
