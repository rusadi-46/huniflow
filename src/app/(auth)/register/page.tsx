import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin";
import { getSession } from "@/lib/auth";
import { BackLink, Card, Logo } from "@/components/ui";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Daftar gratis", robots: { index: false, follow: true }, alternates: { canonical: "/register" } };

export default async function RegisterPage() {
  if (await getSession()) redirect((await getAdmin()) ? "/admin" : "/dashboard");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-8">
      <Link href="/" className="mb-6 flex justify-center text-2xl"><Logo /></Link>
      <div className="mb-3"><BackLink href="/">Kembali ke beranda</BackLink></div>
      <Card className="sm:p-8">
        <h1 className="text-xl font-bold tracking-tight">Daftar gratis</h1>
        <p className="mt-1 mb-5 text-sm text-slate-500">Gratis untuk 5 kamar pertama. Tanpa kartu kredit.</p>
        <AuthForm mode="register" />
        <p className="mt-5 text-center text-sm text-slate-600">
          Sudah punya akun? <Link href="/login" className="font-semibold text-brand-700 hover:underline">Masuk</Link>
        </p>
      </Card>
    </main>
  );
}
