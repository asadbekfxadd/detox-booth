import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { can } from "@/lib/rbac";
import { telegramConfigured, tgCall } from "@/lib/telegram";
import { advanceOrder } from "@/services/orders";
import { staffFor, type StaffActor } from "@/services/bot-sales";
import { audit } from "@/lib/audit";
import { groupCommand, groupKeyboard, groupText, groupTexts, parseCallback, stepsTo, type GroupOrder } from "@/lib/order-group";
import type { TgCallback } from "@/services/bot-purchase";

/**
 * Группа заказов в Telegram. Привязка: сотрудник пишет в группе «заказы сюда» (бот должен быть в группе).
 * Группа хранится в Setting «telegram.orderGroups»: { "<id точки>": "<chat id>", "*": "<chat id для всех точек>" }.
 * Сотрудник точки привязывает группу своей точки, владелец без точки — общую.
 */
const KEY = "telegram.orderGroups";
type Groups = Record<string, string>;

async function readGroups(): Promise<Groups> {
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  const v = row?.value;
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === "string" && x)) as Groups;
}

/** Куда писать про заказ точки: группа этой точки, иначе общая */
export async function orderGroupChat(locationId: string): Promise<string | null> {
  const g = await readGroups();
  return g[locationId] ?? g["*"] ?? null;
}

const html = { parse_mode: "HTML", link_preview_options: { is_disabled: true } };

async function loadOrder(id: string): Promise<(GroupOrder & { id: string; locationId: string }) | null> {
  const o = await prisma.order.findUnique({
    where: { id },
    select: {
      id: true, number: true, source: true, fulfillment: true, status: true, total: true, address: true, note: true, scheduledFor: true, locationId: true,
      location: { select: { name: true } }, table: { select: { number: true } }, customer: { select: { name: true, phone: true } },
      payments: { select: { method: true, status: true }, orderBy: { createdAt: "asc" }, take: 1 },
      items: { select: { quantity: true, modifiers: true, product: { select: { name: true } } }, orderBy: { id: "asc" } },
    },
  });
  if (!o) return null;
  return {
    id: o.id, locationId: o.locationId, number: o.number, source: o.source, fulfillment: o.fulfillment, status: o.status, total: Number(o.total),
    location: o.location.name, address: o.address, table: o.table?.number ?? null, customerName: o.customer?.name ?? null, phone: o.customer?.phone ?? null,
    note: o.note, scheduledFor: o.scheduledFor, pay: o.payments[0] ?? null,
    items: o.items.map((i) => ({ name: i.product.name, quantity: i.quantity, modifiers: i.modifiers })),
  };
}

/** «Поступил заказ» в рабочую группу. Ничего не бросает: заказ важнее уведомления. */
export async function notifyOrderGroup(orderId: string): Promise<void> {
  try {
    if (!telegramConfigured()) return;
    const o = await loadOrder(orderId);
    if (!o) return;
    const chat = await orderGroupChat(o.locationId);
    if (!chat) return;
    const r = await tgCall("sendMessage", { chat_id: chat, text: groupText(o), reply_markup: groupKeyboard(o.id, o.status, o), ...html });
    if (!r.ok) console.error("[ORDER GROUP]", r.code, r.description);
  } catch (e) { console.error("[ORDER GROUP]", e); }
}

/** Команда в группе: привязать или отключить. null — это не наша команда. */
export async function handleGroupCommand(staff: StaffActor, chatId: string, text: string): Promise<string | null> {
  const cmd = groupCommand(text);
  if (!cmd) return null;
  if (!can(staff.role, "orders.manage")) return groupTexts.bindDenied;
  const key = staff.locationId ?? "*";
  const groups = await readGroups();
  if (cmd === "on") {
    groups[key] = chatId;
    await prisma.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: groups }, update: { value: groups } });
    const loc = staff.locationId ? await prisma.location.findUnique({ where: { id: staff.locationId }, select: { name: true } }) : null;
    await audit({ userId: staff.id, action: "ORDER_GROUP_BOUND", entity: "Setting", newValue: { location: key, chat: chatId } }).catch(() => undefined);
    return groupTexts.bound(loc ? `точки «${loc.name}»` : "всех точек");
  }
  if (groups[key] !== chatId) return groupTexts.unboundNothing;
  delete groups[key];
  await prisma.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: groups }, update: { value: groups } });
  await audit({ userId: staff.id, action: "ORDER_GROUP_UNBOUND", entity: "Setting", newValue: { location: key } }).catch(() => undefined);
  return groupTexts.unbound;
}

/** Нажатие «Взяли в работу / Отгрузили / Отправили». true — кнопка наша. */
export async function handleOrderGroupCallback(cb: TgCallback): Promise<boolean> {
  const p = parseCallback(cb.data);
  if (!p) return false;
  const answer = (text?: string, alert = false) => tgCall("answerCallbackQuery", { callback_query_id: cb.id, ...(text ? { text, show_alert: alert } : {}) });
  const staff = await staffFor(String(cb.from.id));
  if (!staff) { await answer(groupTexts.denied, true); return true; }
  if (!can(staff.role, "orders.manage")) { await answer(groupTexts.noRights, true); return true; }
  const before = await loadOrder(p.orderId);
  if (!before) { await answer(groupTexts.gone, true); return true; }

  const steps = stepsTo(before.status, p.action);
  let failure: string | null = null;
  if (steps === null) failure = groupTexts.cancelled;
  else {
    try {
      for (const to of steps) await advanceOrder({ id: before.id, to }, { id: staff.id, role: staff.role, locationId: staff.locationId });
    } catch (e) {
      failure = e instanceof ApiError ? e.message : "Не удалось сменить статус, попробуйте ещё раз";
      if (!(e instanceof ApiError)) console.error("[ORDER GROUP]", e);
    }
  }

  // показываем настоящее состояние заказа: и после успеха, и после ошибки (например, его уже сдвинули в админке)
  const after = (await loadOrder(p.orderId)) ?? before;
  const moved = after.status !== before.status;
  if (cb.message) {
    const by = moved ? { name: staff.name, at: new Date() } : null;
    await tgCall("editMessageText", {
      chat_id: cb.message.chat.id, message_id: cb.message.message_id, text: groupText(after, by), reply_markup: groupKeyboard(after.id, after.status, after), ...html,
    });
  }
  if (failure) await answer(failure, true);
  else await answer(steps && steps.length === 0 ? groupTexts.already : groupTexts.done);
  return true;
}
