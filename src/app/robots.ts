import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Halaman publik boleh diindeks (termasuk crawler AI untuk GEO); area privat ditutup.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/harga", "/llms.txt"], disallow: ["/dashboard", "/api/", "/pay/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
