/**
 * Привязка заказа с сайта к Telegram клиента: после заказа его отправляют в бота по ссылке
 * https://t.me/<бот>?start=o_<id заказа>. Параметр start у Telegram: до 64 символов A-Z a-z 0-9 _ -.
 * id заказа (cuid) уже достаточно длинный и неугадываемый: он же открывает страницу /order/<id>.
 */
export const ORDER_PREFIX = "o_";
/** Привязать можно заказ не старше этого срока: чтобы старые ссылки не цепляли чужие заказы */
export const ORDER_LINK_TTL_MS = 3 * 24 * 3600 * 1000;

const ID = /^[a-z0-9]{20,40}$/i;

/** Параметр /start → id заказа (или null, если это не привязка заказа) */
export function orderLinkPayload(startArg: string | undefined): string | null {
  if (!startArg || !startArg.startsWith(ORDER_PREFIX)) return null;
  const id = startArg.slice(ORDER_PREFIX.length);
  return ID.test(id) ? id : null;
}

/** Ссылка «получать статусы в Telegram»; без имени бота ссылки нет */
export function orderBotUrl(username: string | null | undefined, orderId: string): string | null {
  if (!username || !/^[A-Za-z0-9_]{3,64}$/.test(username) || !ID.test(orderId)) return null;
  return `https://t.me/${username}?start=${ORDER_PREFIX}${orderId}`;
}

export type LinkVerdict = "link" | "same" | "taken" | "old";
/** Что делать с заказом: привязать, он уже ваш, привязан к другому, слишком старый */
export function linkVerdict(o: { telegramId: string | null; createdAt: Date }, tgId: string, now = Date.now()): LinkVerdict {
  if (o.telegramId) return o.telegramId === tgId ? "same" : "taken";
  return now - o.createdAt.getTime() > ORDER_LINK_TTL_MS ? "old" : "link";
}
