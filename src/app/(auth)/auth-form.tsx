"use client";

import { useActionState } from "react";
import { Button, Field, Flash, Input } from "@/components/ui";
import { loginAction, registerAction } from "./actions";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [state, action, pending] = useActionState(mode === "login" ? loginAction : registerAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Flash message={state?.error} tone="error" />
      {mode === "register" && (
        <>
          <Field label="Nama kamu">
            <Input name="name" required autoComplete="name" />
          </Field>
          <Field label="Nama usaha / kos">
            <Input name="businessName" required placeholder="Kos Melati" />
          </Field>
          <Field label="No. WhatsApp">
            <Input name="phone" required inputMode="tel" placeholder="0812xxxxxxx" />
          </Field>
        </>
      )}
      <Field label="Email">
        <Input name="email" type="email" required autoComplete="email" />
      </Field>
      <Field label="Kata sandi" hint={mode === "register" ? "Minimal 8 karakter" : undefined}>
        <Input name="password" type="password" required autoComplete={mode === "login" ? "current-password" : "new-password"} />
      </Field>
      <Button type="submit" disabled={pending} className="w-full min-h-11">
        {pending ? "Memproses..." : mode === "login" ? "Masuk" : "Daftar gratis"}
      </Button>
    </form>
  );
}
