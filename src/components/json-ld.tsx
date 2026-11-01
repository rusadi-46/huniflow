/** Sisipkan data terstruktur (schema.org) sebagai JSON-LD. `<` di-escape agar aman dari injeksi </script>. */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
