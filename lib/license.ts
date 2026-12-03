import { NextResponse, type NextRequest } from "next/server";
import { importSPKI, jwtVerify } from "jose";

/**
 * Защита white-label-копии от копирования/правки кода.
 *
 * Копия «звонит домой» на authority-сервер (твой центральный Vitamin B) и получает
 * ПОДПИСАННЫЙ токен. Подпись проверяется вшитым ниже публичным ключом — подделать
 * «лицензия валидна», подменив LICENSE_SERVER_URL на свой сервер, нельзя: чужая подпись
 * не пройдёт. При недоступности authority копия работает по последнему успешному ответу
 * в пределах grace-периода, чтобы твой простой не ронял клиента.
 *
 * Запускается в proxy.ts (edge): только jose + fetch, без Prisma и Node-only API.
 */

// Публичный ключ (ES256 / P-256). Приватная пара — только в env LICENSE_PRIVATE_KEY на authority.
// ВАЖНО: ключ зашит в код намеренно. Если читать его из env, клиент подменил бы и ключ, и сервер — и обошёл бы защиту.
const PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEYErks5Vf9Z6/7j8XanJrF25KpGWI
8tf18+CRvMeOqXCaTG8MlgLnWcRKaVIlmaGCO6//rqzQ57MM1T0lMUiudg==
-----END PUBLIC KEY-----`;

const INVALID_PATH = "/license-invalid";
const CHECK_TTL_MS = 60 * 60 * 1000; // как часто перепроверять при успехе — раз в час
const GRACE_MS = 7 * 24 * 60 * 60 * 1000; // сколько работать при недоступном authority — 7 дней
const FETCH_TIMEOUT_MS = 5000;

type State = { ok: boolean; okAt: number; checkedAt: number };
let state: State | null = null;

let publicKeyPromise: ReturnType<typeof importSPKI> | null = null;
const publicKey = () => (publicKeyPromise ??= importSPKI(PUBLIC_KEY_PEM, "ES256"));

async function verifyOnce(domain: string): Promise<boolean> {
  const base = process.env.LICENSE_SERVER_URL;
  const key = process.env.LICENSE_KEY;
  if (!base || !key) return false;

  const res = await fetch(`${base.replace(/\/$/, "")}/api/license/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, domain }),
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`license server http ${res.status}`);

  const { token } = (await res.json()) as { token?: string };
  if (!token) throw new Error("license server returned no token");

  // подпись не сойдётся, если токен выдан не твоим ключом — тут бросает исключение
  const { payload } = await jwtVerify(token, await publicKey(), { algorithms: ["ES256"] });
  return payload.valid === true && payload.domain === domain;
}

async function isLicensed(domain: string): Promise<boolean> {
  // Копия не настроена как клиент (нет LICENSE_KEY) — это authority или дев-среда, не трогаем.
  if (!process.env.LICENSE_KEY) return true;

  const now = Date.now();
  if (state && now - state.checkedAt < CHECK_TTL_MS) return state.ok; // недавняя проверка в силе

  try {
    const ok = await verifyOnce(domain);
    state = { ok, okAt: ok ? now : state?.okAt ?? 0, checkedAt: now };
    return ok;
  } catch {
    // authority недоступен: держимся на последнем успешном ответе в пределах grace
    if (state?.okAt && now - state.okAt < GRACE_MS) return true;
    return false;
  }
}

/** Гейт для proxy.ts: возвращает ответ-редирект для нелицензированной копии, иначе null. */
export async function licenseGate(req: NextRequest): Promise<NextResponse | null> {
  if (req.nextUrl.pathname.startsWith(INVALID_PATH)) return null; // саму заглушку не блокируем
  if (await isLicensed(req.nextUrl.host)) return null;

  const url = req.nextUrl.clone();
  url.pathname = INVALID_PATH;
  url.search = "";
  return NextResponse.rewrite(url);
}
