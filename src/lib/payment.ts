import { safeEqual } from "./safe-compare";
// Payment gateway (QRIS / Virtual Account / e-wallet).
// - XENDIT_SECRET_KEY diset -> buat Xendit Invoice (halaman bayar Xendit)
// - tidak diset             -> mode simulasi: tombol "Simulasi bayar" di halaman /pay/[token]

export interface PaymentLinkInput {
  externalId: string; // = invoice.id kita
  amount: number;
  description: string;
  customerName: string;
  customerPhone: string;
  successUrl: string;
}

export interface PaymentLink {
  ref: string | null;
  url: string | null;
}

export const isGatewayEnabled = () => Boolean(process.env.XENDIT_SECRET_KEY);

export async function createPaymentLink(input: PaymentLinkInput): Promise<PaymentLink> {
  const key = process.env.XENDIT_SECRET_KEY;
  if (!key) return { ref: null, url: null };

  const res = await fetch("https://api.xendit.co/v2/invoices", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(key + ":").toString("base64"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      external_id: input.externalId,
      amount: input.amount,
      currency: "IDR",
      description: input.description,
      invoice_duration: 60 * 60 * 24 * 30, // 30 hari
      customer: { given_names: input.customerName, mobile_number: "+" + input.customerPhone },
      success_redirect_url: input.successUrl,
    }),
  });
  if (!res.ok) throw new Error(`Xendit error ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { id: string; invoice_url: string };
  return { ref: data.id, url: data.invoice_url };
}

/** Xendit mengirim header x-callback-token yang harus sama dengan token di dashboard Xendit. */
export function verifyXenditCallback(headerToken: string | null): boolean {
  const expected = process.env.XENDIT_CALLBACK_TOKEN;
  return Boolean(expected) && safeEqual(headerToken, expected);
}

export interface XenditInvoiceCallback {
  id: string;
  external_id: string;
  status: "PAID" | "SETTLED" | "EXPIRED" | "PENDING";
  paid_amount?: number;
  amount: number;
  payment_method?: string;
}
