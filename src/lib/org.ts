import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { organizations } from "@/db/schema";

/** Ambil usaha sekali per request (layout + halaman berbagi hasil yang sama). */
export const getOrg = cache((id: string) => db.query.organizations.findFirst({ where: eq(organizations.id, id) }));
