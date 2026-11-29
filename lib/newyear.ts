/**
 * Новогоднее оформление: включается само с 25 ноября и выключается после 20 января (по времени Ташкента).
 * Владелец может выключить его настройкой «site.newYear». Здесь только чистые функции.
 */
const TZ_OFFSET_MS = 5 * 3600 * 1000; // Ташкент, UTC+5, без перехода на летнее время
const DAY = 24 * 3600 * 1000;

/** Месяц (1–12) и день по Ташкенту */
function tashkent(now: Date) {
  const t = new Date(now.getTime() + TZ_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), ms: Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) };
}

export type NewYear = { on: boolean; /** сколько дней до 1 января; 0 — уже наступил; null — вне сезона */ daysLeft: number | null };

export function newYearState(now: Date, enabled: boolean): NewYear {
  if (!enabled) return { on: false, daysLeft: null };
  const { y, m, d, ms } = tashkent(now);
  const season = (m === 11 && d >= 25) || m === 12 || (m === 1 && d <= 20);
  if (!season) return { on: false, daysLeft: null };
  if (m === 1) return { on: true, daysLeft: 0 };
  return { on: true, daysLeft: Math.round((Date.UTC(y + 1, 0, 1) - ms) / DAY) };
}

/** «1 день», «2 дня», «5 дней» */
export function daysWord(n: number): string {
  const a = Math.abs(n) % 100, b = a % 10;
  return `${n} ${a > 10 && a < 20 ? "дней" : b === 1 ? "день" : b >= 2 && b <= 4 ? "дня" : "дней"}`;
}

/** Строка про праздник для баннера и бота: «До Нового года 32 дня», в январе «С Новым годом!» */
export function newYearLine(daysLeft: number | null): string {
  if (daysLeft === null) return "";
  return daysLeft === 0 ? "С Новым годом!" : daysLeft === 1 ? "Новый год уже завтра!" : `До Нового года ${daysWord(daysLeft)}`;
}
