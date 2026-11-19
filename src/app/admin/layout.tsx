import type { Metadata } from "next";
import { Icon, Logo } from "@/components/ui";
import { requireAdmin } from "@/lib/admin";
import { logoutAction } from "../(auth)/actions";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[88rem] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white">ADMIN</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden max-w-[14rem] truncate text-slate-500 sm:inline">{admin.email}</span>
            <form action={logoutAction}>
              <button className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 shadow-sm hover:bg-slate-50">
                <Icon name="logout" className="size-4" /> Keluar
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[88rem] space-y-5 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
