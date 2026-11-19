import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin";
import { getSession } from "@/lib/auth";
import { BackLink, Card, Logo } from "@/components/ui";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Masuk", robots: { index: false, follow: true }, alternates: { canonical: "/login" } };

export default async function LoginPage() {
  if (await getSession()) redirect((await getAdmin()) ? "/admin" : "/dashboard");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-8">
      <Link href="/" className="mb-6 flex justify-center text-2xl"><Logo /></Link>
      <div className="mb-3"><BackLink href="/">Kembali ke beranda</BackLink></div>
      <Card className="sm:p-8">
        <h1 className="text-xl font-bold tracking-tight">Masuk</h1>
        <p className="mt-1 mb-5 text-sm text-slate-500">Kelola tagihan kos kamu dari satu tempat.</p>
        <AuthForm mode="login" />
        <p className="mt-5 text-center text-sm text-slate-600">
          Belum punya akun? <Link href="/register" className="font-semibold text-brand-700 hover:underline">Daftar gratis</Link>
        </p>
      </Card>
    </main>
  );
}
