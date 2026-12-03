import NextAuth from "next-auth";
import type { NextFetchEvent, NextRequest } from "next/server";
import { authConfig } from "./auth.config";
import { licenseGate } from "@/lib/license";

const { auth } = NextAuth(authConfig);
const authMiddleware = auth as unknown as (req: NextRequest, ev: NextFetchEvent) => ReturnType<typeof auth>;

// Лицензионный гейт идёт ПЕРЕД авторизацией: нелицензированная копия целиком уводится на /license-invalid.
export default async function proxy(req: NextRequest, ev: NextFetchEvent) {
  const blocked = await licenseGate(req);
  if (blocked) return blocked;
  return authMiddleware(req, ev);
}

export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"] };
