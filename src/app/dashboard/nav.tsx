"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx, Icon, type IconName } from "@/components/primitives";

export const nav: { href: string; label: string; short: string; icon: IconName; dock: boolean }[] = [
  { href: "/dashboard", label: "Ringkasan", short: "Beranda", icon: "home", dock: true },
  { href: "/dashboard/invoices", label: "Tagihan", short: "Tagihan", icon: "receipt", dock: true },
  { href: "/dashboard/occupants", label: "Penghuni", short: "Penghuni", icon: "users", dock: true },
  { href: "/dashboard/properties", label: "Properti & Kamar", short: "Kamar", icon: "building", dock: false },
  { href: "/dashboard/expenses", label: "Pengeluaran", short: "Biaya", icon: "wallet", dock: true },
  { href: "/dashboard/messages", label: "Log WhatsApp", short: "WA", icon: "chat", dock: false },
  { href: "/dashboard/whatsapp", label: "WhatsApp Otomatis", short: "Kirim", icon: "chat", dock: false },
  { href: "/dashboard/settings", label: "Jadwal Otomatis", short: "Jadwal", icon: "clock", dock: false },
  { href: "/dashboard/billing", label: "Paket & Langganan", short: "Paket", icon: "crown", dock: false },
];

export function useActive() {
  const path = usePathname();
  return (href: string) => (href === "/dashboard" ? path === href : path.startsWith(href));
}

export function SidebarNav() {
  const active = useActive();
  return (
    <nav className="space-y-1" aria-label="Menu utama">
      {nav.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={active(n.href) ? "page" : undefined}
          className={cx(
            "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
            active(n.href) ? "bg-brand-600 text-white shadow-[var(--shadow-pop)]" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
          )}
        >
          <Icon name={n.icon} />
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
