import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/api";
import { siteUrl } from "@/lib/site-url";
import { getBrand } from "@/services/brand";
import { normalizePhone, type Actor } from "@/services/pos";
import { botToken, missingUpdates, telegramConfigured, tgCall, verifyInitData, webhookSecret, WANTED_UPDATES, type TgUser } from "@/lib/telegram";
import { linkPayload } from "@/lib/tg-link";
import { linkVerdict, orderLinkPayload } from "@/lib/order-link";
import { getNewYear } from "@/services/newyear";
import { staffHelp } from "@/lib/bot-sales-messages";
import { handlePurchaseCallback, handlePurchaseMessage, type TgCallback } from "@/services/bot-purchase";
import { handleStaffGroupText, handleStaffText, linkStaff, staffFor } from "@/services/bot-sales";
import { handleReportMessage } from "@/services/daily-report";
import { handleGroupCommand, handleOrderGroupCallback } from "@/services/order-group";
import { nearestLocation, roundCoord, validCoord, kmLabel } from "@/lib/geo";
import { greeting, helpText, nearText, thanksGeo, kindForStatus, locationsMessage, orderMessage, ordersMessage, NY_WISH, orderLinkTexts, orderLinkedMessage, thanksPhone, unknownText, type OrderKind } from "@/lib/telegram-messages";

// ───────────── Mini App: кто открыл приложение ─────────────

/** Пользователь Telegram по initData из Mini App. Без токена бота или с неверной подписью — null. */
export function tgIdentity(initData: unknown): TgUser | null {
  if (typeof initData !== "string" || !telegramConfigured()) return null;
  return verifyInitData(initData, botToken());
}

async function saveUser(u: { id: string; firstName: string; lastName?: string | null; username?: string | null; languageCode?: string | null }, blocked?: boolean) {
  await prisma.telegramUser.upsert({
    where: { id: u.id },
    create: { id: u.id, firstName: u.firstName, lastName: u.lastName ?? null, username: u.username ?? null, languageCode: u.languageCode ?? null },
    update: { firstName: u.firstName, lastName: u.lastName ?? null, username: u.username ?? null, languageCode: u.languageCode ?? null, ...(blocked === undefined ? {} : { blocked }) },
  });
}

/** Имя и телефон для формы заказа: подтверждённый Telegram номер, иначе данные прошлого заказа этого пользователя. */
export type TgPrefill = { name: string; phone: string; /** телефон подтверждён Telegram */ hasPhone: boolean; hasGeo: boolean };
export async function tgPrefill(initData: unknown): Promise<TgPrefill | null> {
  const u = tgIdentity(initData);
  if (!u) return null;
  await saveUser(u).catch(() => undefined);
  const [row, last] = await Promise.all([
    prisma.telegramUser.findUnique({ where: { id: u.id }, select: { phone: true, lat: true } }),
    prisma.order.findFirst({ where: { telegramId: u.id, customerId: { not: null } }, orderBy: { createdAt: "desc" }, select: { customer: { select: { name: true, phone: true } } } }),
  ]);
  return { name: last?.customer?.name ?? [u.firstName, u.lastName].filter(Boolean).join(" "), phone: row?.phone ?? last?.customer?.phone ?? "", hasPhone: !!row?.phone, hasGeo: row?.lat != null };
}

export type NearestInfo = { id: string; name: string; km: number; label: string } | null;

/** Запомнить геопозицию (округлённую) и найти ближайшую активную точку с координатами. */
async function saveGeo(telegramId: string, lat: unknown, lng: unknown): Promise<{ saved: boolean; nearest: NearestInfo }> {
  if (!validCoord(lat, lng)) return { saved: false, nearest: null };
  const at = { lat: roundCoord(lat), lng: roundCoord(lng as number) };
  await prisma.telegramUser.update({ where: { id: telegramId }, data: { lat: at.lat, lng: at.lng, locatedAt: new Date() } });
  const locs = await prisma.location.findMany({ where: { isActive: true }, select: { id: true, name: true, lat: true, lng: true } });
  const n = nearestLocation(locs, at);
  return { saved: true, nearest: n ? { id: n.loc.id, name: n.loc.name, km: n.km, label: kmLabel(n.km) } : null };
}

/** Геопозиция из Mini App: пользователь подтверждён подписью Telegram */
export async function tgSaveLocation(initData: unknown, lat: unknown, lng: unknown): Promise<{ saved: boolean; nearest: NearestInfo } | null> {
  const u = tgIdentity(initData);
  if (!u) return null;
  await saveUser(u);
  return saveGeo(u.id, lat, lng);
}

/** Координаты для заказа на доставку: берём сохранённые у подтверждённого пользователя, а не присланные браузером. */
export async function tgDeliveryPoint(telegramId: string): Promise<{ lat: number; lng: number } | null> {
  const r = await prisma.telegramUser.findUnique({ where: { id: telegramId }, select: { lat: true, lng: true } });
  return r?.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : null;
}

// ───────────── Бот: отправка и обработка сообщений ─────────────

const openApp = (path: string, text: string) => ({ text, web_app: { url: `${siteUrl()}${path}` } });

async function send(chatId: string, text: string, extra: Record<string, unknown> = {}) {
  const r = await tgCall("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...extra });
  // пользователь заблокировал бота: больше не пишем ему
  if (!r.ok && (r.code === 403 || /blocked|deactivated|chat not found/i.test(r.description))) await prisma.telegramUser.updateMany({ where: { id: chatId }, data: { blocked: true } }).catch(() => undefined);
  return r;
}

const replyKeyboard = (hasPhone: boolean, hasGeo: boolean) => {
  const ask = [...(hasPhone ? [] : [{ text: "📱 Поделиться номером", request_contact: true }]), ...(hasGeo ? [] : [{ text: "🧭 Где я", request_location: true }])];
  return {
    reply_markup: {
      resize_keyboard: true, is_persistent: true,
      keyboard: [[openApp("/menu", "🍹 Меню"), { text: "📦 Мои заказы" }], [{ text: "📍 Точки" }], ...(ask.length ? [ask] : [])],
    },
  };
};
const menuButton = { reply_markup: { inline_keyboard: [[openApp("/menu", "Открыть меню")]] } };

type TgMessage = {
  message_id?: number; chat: { id: number; type: string }; from?: { id: number; is_bot?: boolean; first_name?: string; last_name?: string; username?: string; language_code?: string };
  reply_to_message?: { message_id?: number };
  text?: string; contact?: { phone_number: string; user_id?: number }; location?: { latitude: number; longitude: number };
};
export type TgUpdate = { message?: TgMessage; callback_query?: TgCallback; my_chat_member?: { chat: { id: number; type: string }; new_chat_member?: { status?: string } } };

async function ordersFor(telegramId: string) {
  const rows = await prisma.order.findMany({ where: { telegramId }, orderBy: { createdAt: "desc" }, take: 5, include: { items: { include: { product: { select: { name: true } } } } } });
  return rows;
}

/** Рабочая группа: отвечаем только на продажи привязанных сотрудников, чужих и обычные разговоры не трогаем (и не сохраняем участников группы) */
async function handleGroup(m: TgMessage): Promise<void> {
  const text = (m.text ?? "").trim();
  if (!text || !m.from) return;
  const staff = await staffFor(String(m.from.id));
  if (!staff) return;
  const clean = text.replace(/@\w+/g, " ");
  const bound = await handleGroupCommand(staff, String(m.chat.id), clean);
  if (bound) { await send(String(m.chat.id), bound, m.message_id ? { reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } } : {}); return; }
  const rep = await handleReportMessage(staff, clean, String(m.chat.id), true, String(m.from.id));
  if (rep) {
    for (const reply of rep) await send(String(m.chat.id), reply, m.message_id ? { reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } } : {});
    return;
  }
  if (await handlePurchaseMessage(staff, { ...m, text: clean.trim() })) return;
  for (const reply of await handleStaffGroupText(staff, clean)) {
    await send(String(m.chat.id), reply, m.message_id ? { reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } } : {});
  }
}

/** Один входящий апдейт от Telegram. Ошибки наружу не пробрасываем: вебхук всегда отвечает 200, иначе Telegram будет слать апдейт повторно. */
export async function handleUpdate(update: TgUpdate): Promise<void> {
  if (update.callback_query) {
    if (!(await handleOrderGroupCallback(update.callback_query))) await handlePurchaseCallback(update.callback_query);
    return;
  }
  const my = update.my_chat_member;
  if (my && my.chat.type === "private") {
    const gone = my.new_chat_member?.status === "kicked";
    await prisma.telegramUser.updateMany({ where: { id: String(my.chat.id) }, data: { blocked: gone } });
    return;
  }
  const m = update.message;
  if (m?.from && !m.from.is_bot && (m.chat.type === "group" || m.chat.type === "supergroup")) { await handleGroup(m); return; }
  if (!m?.from || m.from.is_bot || m.chat.type !== "private") return;
  const chatId = String(m.chat.id);
  const me = { id: String(m.from.id), firstName: m.from.first_name || "Гость", lastName: m.from.last_name, username: m.from.username, languageCode: m.from.language_code };
  await saveUser(me, false); // пишет боту, значит не заблокировал

  if (m.contact) {
    // принимаем только свой номер: Telegram сверяет user_id, чужой контакт можно переслать вручную
    const phone = m.contact.user_id === m.from.id ? normalizePhone(m.contact.phone_number.startsWith("+") ? m.contact.phone_number : `+${m.contact.phone_number}`) : null;
    if (!phone) { await send(chatId, "Нужен именно ваш номер: нажмите кнопку «Поделиться номером»."); return; }
    const row = await prisma.telegramUser.update({ where: { id: me.id }, data: { phone }, select: { lat: true } });
    await send(chatId, thanksPhone, replyKeyboard(true, row.lat != null));
    return;
  }

  if (m.location) {
    const g = await saveGeo(me.id, m.location.latitude, m.location.longitude);
    const row = await prisma.telegramUser.findUnique({ where: { id: me.id }, select: { phone: true } });
    await send(chatId, g.saved ? `${thanksGeo}${g.nearest ? `\n${nearText(g.nearest.name, g.nearest.label)}` : ""}` : "Не удалось определить место, попробуйте ещё раз.", { ...replyKeyboard(!!row?.phone, g.saved) });
    return;
  }

  const text = (m.text ?? "").trim();
  const cmd = text.startsWith("/") ? text.slice(1).split(/[\s@]/)[0].toLowerCase() : text.replace(/^[^\p{L}]+/u, "").toLowerCase();
  const prof = await prisma.telegramUser.findUnique({ where: { id: me.id }, select: { phone: true, lat: true } });
  const hasPhone = !!prof?.phone, hasGeo = prof?.lat != null;

  if (cmd === "start") {
    const token = linkPayload(text.split(/\s+/)[1]);
    if (token) { await send(chatId, await linkStaff(token, me.id)); return; }
    const orderId = orderLinkPayload(text.split(/\s+/)[1]);
    if (orderId && (await linkOrder(orderId, me.id, chatId))) return;
  }
  if (cmd === "start") { const [brand, ny] = await Promise.all([getBrand(), getNewYear()]); await send(chatId, greeting(brand.name, me.firstName, ny.on ? ny.daysLeft : null), replyKeyboard(hasPhone, hasGeo)); await send(chatId, "Меню и заказ в один клик:", menuButton); return; }
  if (cmd === "menu") { await send(chatId, "Всё меню здесь:", menuButton); return; }
  if (cmd === "orders" || cmd === "мои заказы") {
    const rows = await ordersFor(me.id);
    await send(chatId, ordersMessage(rows.map((o) => ({ number: o.number, status: o.status, total: Number(o.total), at: o.createdAt, summary: o.items.map((i) => `${i.quantity}× ${i.product.name}`).join(", ") }))),
      rows.length ? { reply_markup: { inline_keyboard: rows.map((o) => [openApp(`/order/${o.id}`, `Заказ №${o.number}`)]) } } : menuButton);
    return;
  }
  if (cmd === "locations" || cmd === "точки") {
    const list = await prisma.location.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { name: true, address: true, phone: true } });
    await send(chatId, locationsMessage(list), menuButton);
    return;
  }
  const staff = await staffFor(me.id);
  if (cmd === "help") { await send(chatId, staff ? `${helpText}\n\n${staffHelp}` : helpText, replyKeyboard(hasPhone, hasGeo)); return; }
  if (staff && text && (await handlePurchaseMessage(staff, m))) return;
  if (staff && text) {
    const rep = await handleReportMessage(staff, text, chatId, false, me.id);
    if (rep) { for (const reply of rep) await send(chatId, reply); return; }
    // сотрудник с привязанным Telegram: всё остальное текстом считаем записью продажи или командой кассы
    for (const reply of await handleStaffText(staff, text)) await send(chatId, reply);
    return;
  }
  await send(chatId, unknownText, menuButton);
}

/**
 * Клиент пришёл по ссылке после заказа на сайте: привязываем заказ к его Telegram, дальше статусы идут сюда.
 * true — ответили (привязали или объяснили, почему нельзя); false — заказа нет, пусть сработает обычное приветствие.
 */
export async function linkOrder(orderId: string, tgId: string, chatId: string): Promise<boolean> {
  const o = await prisma.order.findFirst({
    where: { id: orderId, source: "WEB" },
    select: { id: true, number: true, status: true, fulfillment: true, total: true, pointsEarned: true, telegramId: true, createdAt: true, location: { select: { name: true } } },
  });
  if (!o) { await send(chatId, orderLinkTexts.gone, menuButton); return true; }
  const v = linkVerdict(o, tgId);
  if (v === "taken") { await send(chatId, orderLinkTexts.taken, menuButton); return true; }
  if (v === "old") { await send(chatId, orderLinkTexts.old, menuButton); return true; }
  // условие в where: два нажатия подряд или гонка с другим аккаунтом не перезапишут чужую привязку
  if (v === "link") {
    const r = await prisma.order.updateMany({ where: { id: o.id, telegramId: null }, data: { telegramId: tgId } });
    if (r.count === 0) { await send(chatId, orderLinkTexts.taken, menuButton); return true; }
  }
  const ny = await getNewYear();
  const linked = orderLinkedMessage({ number: o.number, status: o.status, fulfillment: o.fulfillment, total: Number(o.total), pointsEarned: o.pointsEarned, location: o.location.name });
  await send(chatId, ny.on ? `${linked}\n${NY_WISH}` : linked,
    { reply_markup: { inline_keyboard: [[openApp(`/order/${o.id}`, "Открыть заказ")]] } });
  await send(chatId, "Меню и заказ в один клик:", menuButton);
  return true;
}

let cachedName: { at: number; name: string | null } | null = null;
/** Имя бота для ссылки t.me/<имя>; запоминаем на час, при сбое null (тогда кнопки «в Telegram» просто нет) */
export async function botUsername(): Promise<string | null> {
  if (!telegramConfigured()) return null;
  if (cachedName && Date.now() - cachedName.at < (cachedName.name ? 3600_000 : 60_000)) return cachedName.name;
  const me = await tgCall<{ username?: string }>("getMe").catch(() => null);
  cachedName = { at: Date.now(), name: me && me.ok ? me.result.username ?? null : null };
  return cachedName.name;
}

// ───────────── Уведомления клиенту ─────────────

/** Сообщение клиенту о заказе. Ничего не бросает: статус заказа важнее, чем доставка уведомления. */
export async function notifyOrder(orderId: string, kind: OrderKind): Promise<void> {
  try {
    if (!telegramConfigured()) return;
    const o = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, number: true, fulfillment: true, total: true, pointsEarned: true, telegramId: true, location: { select: { name: true } } } });
    if (!o?.telegramId) return;
    const u = await prisma.telegramUser.findUnique({ where: { id: o.telegramId }, select: { blocked: true } });
    if (u?.blocked) return;
    const text = orderMessage(kind, { number: o.number, fulfillment: o.fulfillment, total: Number(o.total), pointsEarned: o.pointsEarned, location: o.location.name });
    // в сезон добавляем тёплое слово к первому и к последнему сообщению о заказе
    const ny = kind === "created" || kind === "COMPLETED" ? await getNewYear() : null;
    await send(o.telegramId, ny?.on ? `${text}\n${NY_WISH}` : text,
      { reply_markup: { inline_keyboard: [[openApp(`/order/${o.id}`, "Открыть заказ")]] } });
  } catch (e) { console.error("[TELEGRAM NOTIFY]", e); }
}

/** Уведомление по смене статуса: только для важных статусов, без ожидания ответа Telegram */
export function notifyStatus(orderId: string, status: string): void {
  const k = kindForStatus(status);
  if (k) void notifyOrder(orderId, k);
}

// ───────────── Подключение бота из админки ─────────────

export type BotStatus =
  | { configured: false }
  | { configured: true; ok: false; error: string }
  | { configured: true; ok: true; username: string | null; name: string; webhookUrl: string; connected: boolean; pending: number; lastError: string | null; https: boolean };

export async function botStatus(): Promise<BotStatus> {
  if (!telegramConfigured()) return { configured: false };
  const me = await tgCall<{ username?: string; first_name: string }>("getMe");
  if (!me.ok) return { configured: true, ok: false, error: me.description };
  const wh = await tgCall<{ url: string; pending_update_count: number; last_error_message?: string }>("getWebhookInfo");
  const expected = `${siteUrl()}/api/telegram/webhook`;
  const url = wh.ok ? wh.result.url : "";
  return {
    configured: true, ok: true, username: me.result.username ?? null, name: me.result.first_name, webhookUrl: expected,
    connected: url === expected, pending: wh.ok ? wh.result.pending_update_count : 0, lastError: wh.ok ? wh.result.last_error_message ?? null : null, https: siteUrl().startsWith("https://"),
  };
}

const COMMANDS = [
  { command: "menu", description: "Открыть меню и заказать" }, { command: "orders", description: "Мои заказы" },
  { command: "locations", description: "Адреса точек" }, { command: "help", description: "Что умеет бот" },
];

/** Настроить бота: вебхук, команды, кнопка «Меню» (открывает сайт как Mini App), описание. */
export async function connectBot(user: Actor) {
  if (!telegramConfigured()) throw new ApiError(400, "Сначала добавьте токен бота в переменную TELEGRAM_BOT_TOKEN (Railway → Variables) и дождитесь перезапуска.");
  if (!siteUrl().startsWith("https://")) throw new ApiError(400, "Telegram работает только с https-адресом. Задайте SITE_URL с https:// (на Railway это домен сервиса).");
  const brand = await getBrand();
  const steps: [string, Record<string, unknown>][] = [
    ["setWebhook", { url: `${siteUrl()}/api/telegram/webhook`, secret_token: webhookSecret(), allowed_updates: [...WANTED_UPDATES], max_connections: 20 }],
    ["setMyCommands", { commands: COMMANDS }],
    ["setChatMenuButton", { menu_button: { type: "web_app", text: "Меню", web_app: { url: `${siteUrl()}/` } } }],
    ["setMyShortDescription", { short_description: `${brand.name}: меню и заказ в Telegram`.slice(0, 120) }],
    ["setMyDescription", { description: `${brand.name}. Всё меню, свой микс, акции и бронь стола в одном приложении. Нажмите «Меню», чтобы заказать, а о статусе заказа мы напишем сюда.`.slice(0, 500) }],
  ];
  for (const [method, body] of steps) {
    const r = await tgCall(method, body);
    if (!r.ok) throw new ApiError(502, `Telegram отклонил «${method}»: ${r.description}`);
  }
  await audit({ userId: user.id, action: "TELEGRAM_CONNECTED", entity: "Setting", newValue: { url: `${siteUrl()}/api/telegram/webhook` } });
}

/**
 * При запуске сервера: если вебхук уже стоит на этот сайт, но Telegram не присылает нажатия кнопок (вебхук настроен давно,
 * до появления кнопок), настраиваем заново. Чужой или отсутствующий вебхук не трогаем: подключает бота только владелец.
 */
export async function ensureWebhookUpdates(): Promise<"ok" | "fixed" | "skip"> {
  try {
    if (!telegramConfigured() || !siteUrl().startsWith("https://")) return "skip";
    const url = `${siteUrl()}/api/telegram/webhook`;
    const wh = await tgCall<{ url: string; allowed_updates?: string[] }>("getWebhookInfo");
    if (!wh.ok || wh.result.url !== url) return "skip";
    const missing = missingUpdates(wh.result.allowed_updates);
    if (missing.length === 0) return "ok";
    const r = await tgCall("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: [...WANTED_UPDATES], max_connections: 20 });
    if (!r.ok) { console.error("[TELEGRAM] не удалось обновить вебхук:", r.description); return "skip"; }
    console.log("[TELEGRAM] вебхук обновлён: теперь приходят", missing.join(", "));
    return "fixed";
  } catch (e) { console.error("[TELEGRAM] проверка вебхука", e); return "skip"; }
}

export async function disconnectBot(user: Actor) {
  if (!telegramConfigured()) throw new ApiError(400, "Токен бота не задан");
  const r = await tgCall("deleteWebhook", { drop_pending_updates: false });
  if (!r.ok) throw new ApiError(502, `Telegram отклонил запрос: ${r.description}`);
  await tgCall("setChatMenuButton", { menu_button: { type: "default" } });
  await audit({ userId: user.id, action: "TELEGRAM_DISCONNECTED", entity: "Setting" });
}
