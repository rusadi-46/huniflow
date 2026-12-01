// Unduh paket ekstensi. Setiap unduhan membuat token baru, sehingga hanya paket terakhir yang berlaku.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { issueToken } from "@/lib/services/wa-queue";
import { buildExtensionZip, isBrowser } from "@/lib/wa-package";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "OWNER") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Route handler tidak mendapat pemeriksaan origin otomatis seperti server action.
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const browser = String((await req.formData()).get("browser") ?? "");
  if (!isBrowser(browser)) return NextResponse.json({ error: "Browser tidak dikenal" }, { status: 400 });

  const token = await issueToken(session.organizationId);
  const zip = await buildExtensionZip(browser, process.env.APP_URL || origin, token);
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="huniflow-wa-${browser}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
