"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar, cx, Icon, Logo } from "@/components/primitives";
import { nav, useActive } from "./nav";

/** Header + dock melayang + sheet "Menu" untuk layar < lg. */
export function MobileShell({ orgName, userName, logout }: { orgName?: string; userName: string; logout: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const active = useActive();
  const dock = nav.filter((n) => n.dock);
  const more = nav.filter((n) => !n.dock);
  const moreActive = more.some((n) => active(n.href));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="contents lg:hidden">
      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200/60 bg-white/75 px-4 py-2.5 backdrop-blur-xl">
        <Link href="/dashboard"><Logo /></Link>
        <button onClick={() => setOpen(true)} aria-label="Buka menu akun" className="flex min-w-0 cursor-pointer items-center gap-2 rounded-full bg-slate-100/80 py-1 pr-1 pl-3 transition active:scale-95">
          <span className="max-w-[8rem] truncate text-sm font-medium text-slate-700">{orgName}</span>
          <Avatar name={userName} className="size-7 text-xs" />
        </button>
      </header>

      {/* Dock melayang */}
      <nav aria-label="Menu utama" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}>
        <ul className="pointer-events-auto flex w-full max-w-md items-center justify-between rounded-[1.75rem] border border-white/60 bg-white/85 p-1.5 shadow-[0_10px_40px_-8px_rgb(30_27_75/0.35),0_2px_6px_rgb(15_23_42/0.06)] ring-1 ring-slate-900/5 backdrop-blur-xl">
          {dock.map((n) => {
            const on = active(n.href);
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-label={n.label}
                  aria-current={on ? "page" : undefined}
                  className={cx(
                    "flex h-11 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-all duration-300",
                    on ? "bg-gradient-to-r from-brand-600 to-violet-600 px-4 text-white shadow-[var(--shadow-pop)]" : "w-11 text-slate-400 hover:text-slate-700 active:scale-90",
                  )}
                >
                  <Icon name={n.icon} className="size-5" />
                  {on && <span className="animate-fade-in">{n.short}</span>}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              onClick={() => setOpen(true)}
              aria-label="Menu lainnya"
              aria-expanded={open}
              className={cx(
                "flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-all duration-300",
                moreActive ? "bg-gradient-to-r from-brand-600 to-violet-600 px-4 text-white shadow-[var(--shadow-pop)]" : "w-11 text-slate-400 hover:text-slate-700 active:scale-90",
              )}
            >
              <Icon name="menu" className="size-5" />
              {moreActive && <span className="animate-fade-in">Menu</span>}
            </button>
          </li>
        </ul>
      </nav>

      {/* Sheet */}
      {open && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <button aria-label="Tutup menu" onClick={() => setOpen(false)} className="animate-fade-in absolute inset-0 cursor-default bg-slate-900/40 backdrop-blur-[2px]" />
          <div className="animate-sheet absolute inset-x-0 bottom-0 mx-auto max-w-md rounded-t-[2rem] bg-white p-5 shadow-2xl" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1.25rem)" }}>
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-brand-50 to-violet-50 p-3 ring-1 ring-inset ring-brand-100">
              <Avatar name={userName} className="size-11" />
              <div className="min-w-0">
                <div className="truncate font-semibold text-slate-900">{userName}</div>
                <div className="truncate text-sm text-slate-500">{orgName}</div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              {more.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  onClick={() => setOpen(false)}
                  className={cx(
                    "flex flex-col gap-3 rounded-2xl border p-4 text-sm font-semibold transition active:scale-[0.97]",
                    active(n.href) ? "border-brand-200 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-700 hover:bg-slate-50",
                  )}
                >
                  <span className={cx("grid size-10 place-items-center rounded-xl", active(n.href) ? "bg-gradient-to-br from-brand-600 to-violet-600 text-white" : "bg-slate-100 text-slate-600")}>
                    <Icon name={n.icon} />
                  </span>
                  {n.label}
                </Link>
              ))}
            </div>

            <form action={logout} className="mt-3">
              <button className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-rose-600 transition hover:bg-rose-50 active:bg-rose-100">
                <Icon name="logout" className="size-5" /> Keluar
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
