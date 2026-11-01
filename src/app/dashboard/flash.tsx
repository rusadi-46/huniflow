import { Flash } from "@/components/ui";

export type SP = Promise<Record<string, string | undefined>>;

/** Tampilkan pesan ?ok= / ?error= dari server action. */
export async function PageFlash({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <>
      <Flash message={sp.ok} />
      <Flash message={sp.error} tone="error" />
    </>
  );
}
