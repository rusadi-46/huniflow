import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { getAdmin } from "@/lib/admin";
import { getOrg } from "@/lib/org";
import { Icon, Logo } from "@/components/ui";
import { logoutAction } from "../(auth)/actions";
import { MobileShell } from "./mobile-shell";
import { SidebarNav } from "./nav";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  // Panel admin terpisah dari dashboard klien: admin tidak memakai dashboard klien.
  if (await getAdmin()) redirect("/admin");
  const org = await getOrg(s.organizationId);
  const logout = (
    <form action={logoutAction}>
      <button className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">
        <Icon name="logout" /> Keluar
      </button>
    </form>
  );
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[17rem_1fr]">
      {/* Sidebar desktop */}
      <aside className="hidden border-r border-slate-200/70 bg-white/80 p-4 shadow-[1px_0_0_rgb(15_23_42/0.02)] backdrop-blur-xl lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <Link href="/dashboard" className="px-2 py-2"><Logo className="text-lg" /></Link>
        <div className="mx-2 mt-4 mb-5 rounded-xl bg-gradient-to-br from-brand-50 to-violet-50 px-3 py-2.5 ring-1 ring-inset ring-brand-100">
          <div className="text-xs text-slate-500">Usaha</div>
          <div className="truncate text-sm font-semibold text-slate-900">{org?.name}</div>
        </div>
        <SidebarNav />
        <div className="mt-auto border-t border-slate-100 pt-3">
          <div className="truncate px-3 pb-2 text-xs text-slate-500">{s.name}</div>
          {logout}
        </div>
      </aside>

      <div className="min-w-0">
        <MobileShell orgName={org?.name} userName={s.name} logout={logoutAction} />
        <main className="mx-auto max-w-[88rem] space-y-5 px-4 py-5 pb-32 sm:px-6 sm:py-8 lg:px-8 lg:pb-10">{children}</main>
      </div>
    </div>
  );
}
