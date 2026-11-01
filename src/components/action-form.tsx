"use client";

import { useRouter, usePathname } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { Flash } from "./ui";

type State = { error?: string; ok?: string } | undefined;

/**
 * Form untuk server action yang mengembalikan { error } / { ok }.
 * - Error tampil di dalam form dan isian TIDAK dihapus (tidak memakai `action=` agar React tidak mereset form).
 * - Sukses: form dikosongkan, panel lipat ditutup, pesan sukses tampil di atas halaman.
 */
export function ActionForm({
  action,
  className,
  children,
  resetOnSuccess = true,
}: {
  action: (prev: State, form: FormData) => Promise<State>;
  className?: string;
  children: ReactNode;
  /** false = pertahankan isian setelah sukses (mis. form pengaturan). */
  resetOnSuccess?: boolean;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  const errRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) {
        ref.current?.reset();
        ref.current?.closest("details")?.removeAttribute("open");
      }
      router.replace(`${path}?ok=${encodeURIComponent(state.ok)}`, { scroll: true });
    } else if (state?.error) {
      errRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => run(fd));
      }}
    >
      {state?.error && (
        <div ref={errRef} className="col-span-full scroll-mt-24">
          <Flash message={state.error} tone="error" />
        </div>
      )}
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
    </form>
  );
}
