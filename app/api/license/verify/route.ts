import { NextRequest, NextResponse } from "next/server";
import { importPKCS8, SignJWT } from "jose";
import { prisma } from "@/lib/prisma";
import { clientIp } from "@/lib/client-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Authority-эндпоинт выдачи подписанного токена лицензии.
 * Работает только там, где задан LICENSE_PRIVATE_KEY (твой центральный сервер).
 * Клиентская копия стучится сюда из lib/license.ts и проверяет подпись вшитым публичным ключом.
 */
export async function POST(req: NextRequest) {
  const privPem = process.env.LICENSE_PRIVATE_KEY;
  if (!privPem) return NextResponse.json({ error: "not a license authority" }, { status: 501 });

  let body: { key?: string; domain?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "bad request" }, { status: 400 }); }

  const key = body.key?.trim();
  const domain = body.domain?.trim().toLowerCase();
  if (!key || !domain) return NextResponse.json({ error: "key and domain required" }, { status: 400 });

  const lic = await prisma.license.findUnique({ where: { key } });
  const valid =
    !!lic &&
    lic.status === "ACTIVE" &&
    lic.domains.map((d) => d.toLowerCase()).includes(domain) &&
    lic.expiresAt > new Date();

  // отмечаем «копия на связи» — в админке видно живые и потухшие точки
  if (lic) {
    const ip = await clientIp().catch(() => "unknown");
    await prisma.license.update({ where: { id: lic.id }, data: { lastSeenAt: new Date(), lastSeenIp: ip } }).catch(() => {});
  }

  const priv = await importPKCS8(privPem, "ES256");
  const token = await new SignJWT({ valid, domain })
    .setProtectedHeader({ alg: "ES256" })
    .setSubject(key)
    .setIssuedAt()
    .setExpirationTime("7d") // столько живёт grace-период на стороне клиента
    .sign(priv);

  return NextResponse.json({ token });
}
