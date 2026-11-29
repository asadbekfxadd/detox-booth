import { escapeHtml } from "@/lib/telegram";
import { coordMapsUrl, googleCoordUrl } from "@/lib/geo";

/**
 * Рабочая группа точки: бот пишет «Поступил заказ» (точка, состав, сумма) и держит под сообщением кнопки процесса
 * «Взяли в работу» → «Отгрузили» → «Отправили». Здесь только чистые функции: тексты, кнопки, разбор нажатий.
 * Работа с базой и Telegram: services/order-group.ts.
 */
const e = escapeHtml;
const sum = (n: number) => `${new Intl.NumberFormat("ru-RU").format(Math.round(n))} сум`;
const time = (d: Date) => d.toLocaleTimeString("ru-RU", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit" });

export type GroupAction = "w" | "r" | "s";
export const CB = "og:";
/** Кнопка → статус, до которого она доводит заказ */
export const ACTION_TARGET: Record<GroupAction, "PREPARING" | "READY" | "COMPLETED"> = { w: "PREPARING", r: "READY", s: "COMPLETED" };
const FLOW = ["NEW", "CONFIRMED", "PREPARING", "READY", "COMPLETED"] as const;

export type GroupItem = { name: string; quantity: number; modifiers: unknown };
export type GroupOrder = {
  number: number; source: string; fulfillment: string; status: string; total: number;
  location: string; address: string | null; geo: { lat: number; lng: number } | null; table: number | null;
  customerName: string | null; phone: string | null; note: string | null; scheduledFor: Date | null;
  pay: { method: string; status: string } | null;
  items: GroupItem[];
};

const METHOD: Record<string, string> = { CASH: "наличные", CARD: "карта", ONLINE: "онлайн" };

/** Строка позиции: «2× Яблоко-морковь (0,5 л, без сахара)»; у «Свой микс» вместо скобок состав */
export function itemLine(i: GroupItem): string {
  const mods = (Array.isArray(i.modifiers) ? i.modifiers : []) as { kind?: string; name?: unknown }[];
  const names = (pick: (m: { kind?: string }) => boolean) => mods.filter((m) => m && typeof m === "object" && pick(m) && typeof m.name === "string" && m.name).map((m) => String(m.name));
  const mixSize = names((m) => m.kind === "mixSize");
  const mixIngs = names((m) => m.kind === "mixIng");
  const plain = names((m) => m.kind !== "mixSize" && m.kind !== "mixIng");
  const tail = mixSize.length || mixIngs.length ? [...mixSize, ...(mixIngs.length ? [mixIngs.join(" + ")] : []), ...plain] : plain;
  return `${i.quantity}× ${e(i.name)}${tail.length ? ` (${e(tail.join(", "))})` : ""}`;
}

const FINAL_LABEL = (o: Pick<GroupOrder, "fulfillment" | "source">) => (o.fulfillment === "DELIVERY" ? "Отправили" : "Выдали");

/** Подпись текущего этапа в сообщении */
function stateLine(o: GroupOrder, by?: { name: string; at: Date } | null): string {
  const who = by ? `: ${e(by.name)}, ${time(by.at)}` : "";
  switch (o.status) {
    case "NEW": return "🆕 Ждёт, пока возьмут в работу";
    case "CONFIRMED": case "PREPARING": return `🔧 В работе${who}`;
    case "READY": return `📦 Отгружено${who}`;
    case "COMPLETED": return `✅ ${o.fulfillment === "DELIVERY" ? "Отправлено" : "Выдано"}${who}`;
    case "CANCELLED": return "❌ Заказ отменён";
    default: return e(o.status);
  }
}

/** Текст сообщения в группе. by — кто последним двинул заказ (после нажатия кнопки). */
export function groupText(o: GroupOrder, by?: { name: string; at: Date } | null): string {
  const delivery = o.fulfillment === "DELIVERY";
  const head = o.status === "NEW" ? `🆕 <b>Поступил заказ №${o.number}</b>` : `<b>Заказ №${o.number}</b>`;
  const how = delivery ? "🛵 Доставка" : o.table != null ? `🍽 Стол №${o.table}` : "🏃 Самовывоз";
  // куда отправлять: метка клиента на карте (ссылки открывают навигатор) и, если есть, подъезд/этаж/ориентир
  const where = delivery
    ? [
        ...(o.geo ? [`📌 Куда отправлять: <a href="${e(coordMapsUrl(o.geo.lat, o.geo.lng))}">Яндекс Карты</a> · <a href="${e(googleCoordUrl(o.geo.lat, o.geo.lng))}">Google</a>`] : []),
        ...(o.address ? [`🏠 ${e(o.address)}`] : []),
        ...(!o.geo && !o.address ? ["📌 Место не указано, позвоните клиенту"] : []),
      ]
    : [];
  const lines = [
    head,
    `📍 Точка: ${e(o.location)}`,
    how,
    ...where,
    ...(o.scheduledFor ? [`⏰ К ${time(o.scheduledFor)}`] : []),
    "",
    ...o.items.map(itemLine),
    "",
    `💰 ${sum(o.total)}${o.pay ? ` · ${METHOD[o.pay.method] ?? o.pay.method}${o.pay.status === "PAID" ? ", оплачен" : o.pay.method === "ONLINE" ? ", ждём оплату" : ""}` : ""}`,
    ...(o.customerName || o.phone ? [`👤 ${[o.customerName, o.phone].filter(Boolean).map((x) => e(String(x))).join(", ")}`] : []),
    ...(o.note ? [`💬 ${e(o.note)}`] : []),
    "",
    stateLine(o, by),
  ];
  return lines.join("\n");
}

/** Кнопка следующего этапа: на каждом этапе одна, после «Выдано/Отправлено» кнопок нет */
export function groupKeyboard(orderId: string, status: string, o: Pick<GroupOrder, "fulfillment" | "source">): { inline_keyboard: { text: string; callback_data: string }[][] } {
  const btn = (action: GroupAction, text: string) => ({ inline_keyboard: [[{ text, callback_data: `${CB}${action}:${orderId}` }]] });
  switch (status) {
    case "NEW": case "CONFIRMED": return btn("w", "🔧 Взяли в работу");
    case "PREPARING": return btn("r", "📦 Отгрузили");
    case "READY": return btn("s", `✅ ${FINAL_LABEL(o)}`);
    default: return { inline_keyboard: [] };
  }
}

export function parseCallback(data: string | undefined): { action: GroupAction; orderId: string } | null {
  const m = /^og:([wrs]):([A-Za-z0-9]{10,40})$/.exec(data ?? "");
  return m ? { action: m[1] as GroupAction, orderId: m[2] } : null;
}

/**
 * Какие статусы пройти, чтобы довести заказ до цели кнопки. [] — заказ уже там или дальше (двойное нажатие),
 * null — отменён, трогать нельзя.
 */
export function stepsTo(status: string, action: GroupAction): ("CONFIRMED" | "PREPARING" | "READY" | "COMPLETED")[] | null {
  if (status === "CANCELLED") return null;
  const from = FLOW.indexOf(status as (typeof FLOW)[number]);
  const to = FLOW.indexOf(ACTION_TARGET[action]);
  if (from < 0) return null;
  return FLOW.slice(from + 1, to + 1) as ("CONFIRMED" | "PREPARING" | "READY" | "COMPLETED")[];
}

/** Команда привязки в группе: «/ordergroup», «заказы сюда»; выключить: «/ordergroup off», «заказы не сюда» */
export function groupCommand(text: string): "on" | "off" | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (/^\/?(ordergroup|order_group)$/.test(t) || /^заказы сюда$/.test(t) || /^группа заказов$/.test(t)) return "on";
  if (/^\/?(ordergroup|order_group) (off|stop)$/.test(t) || /^заказы не сюда$/.test(t) || /^группа заказов (выкл|off|стоп)$/.test(t)) return "off";
  return null;
}

export const groupTexts = {
  denied: "Эти кнопки только для сотрудников, привязанных к боту.",
  noRights: "У вас нет права менять статус заказов.",
  gone: "Заказ не найден.",
  cancelled: "Заказ отменён: двигать его нельзя.",
  already: "Уже сделано",
  working: "⏳ Обновляю заказ…",
  failed: (n: number, why: string) => `❌ Заказ №${n}: ${why}`,
  done: "Готово",
  bindDenied: "Привязать группу заказов может сотрудник с правом работать с заказами.",
  bound: (where: string) => `✅ Готово: новые заказы ${where} будут приходить сюда. Кнопки под заказом: «Взяли в работу» → «Отгрузили» → «Отправили».\nОтключить: «заказы не сюда».`,
  unbound: "Группа отключена: новые заказы сюда больше не приходят.",
  unboundNothing: "Эта группа и так не получает заказы.",
};
