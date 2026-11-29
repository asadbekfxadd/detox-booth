"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSiteLocation, SITE_LOC_COOKIE } from "@/lib/site";
import { quoteCart, type CartQuote } from "@/services/catalog";
import { quoteWeb, createWebOrder, getOrdersBrief, type OrderBrief, type WebQuote } from "@/services/web-orders";
import { toMessage } from "@/lib/errors";
import { botUsername, tgIdentity, tgPrefill, tgSaveLocation, type TgPrefill, type NearestInfo } from "@/services/telegram";
import { clientIp } from "@/lib/client-ip";
import { nearestForVisitor, type SiteNearest } from "@/lib/site-locate";
import { hit } from "@/lib/rate-limit";
import { orderBotUrl } from "@/lib/order-link";
import { getCurrentTable } from "@/lib/site-table";
import { createTableOrder, requestBill } from "@/services/tables";
import { TABLE_COOKIE } from "@/lib/tables";
import { freeSlots, createReservation, cancelByGuest } from "@/services/reservations";

export async function setSiteLocation(id: string) {
  const ok = await prisma.location.findFirst({ where: { id, isActive: true }, select: { id: true } });
  if (!ok) return;
  (await cookies()).set(SITE_LOC_COOKIE, id, { path: "/", maxAge: 60 * 60 * 24 * 180, sameSite: "lax" });
}

/** Определение точки по месту посетителя: ближайшая запоминается как выбранная (cookie). Само место нигде не сохраняется. */
export async function locateMeAction(lat: number, lng: number): Promise<{ nearest: SiteNearest | null } | { error: string }> {
  try {
    const lim = hit(`site-geo:${await clientIp()}`, 30, 10 * 60_000);
    if (!lim.ok) return { error: "Слишком часто. Попробуйте чуть позже." };
    const locations = await prisma.location.findMany({ where: { isActive: true }, select: { id: true, name: true, lat: true, lng: true } });
    const nearest = nearestForVisitor(locations, lat, lng);
    if (nearest) (await cookies()).set(SITE_LOC_COOKIE, nearest.id, { path: "/", maxAge: 60 * 60 * 24 * 180, sameSite: "lax" });
    return { nearest };
  } catch (e) { return { error: toMessage(e) }; }
}

export async function quoteCartAction(items: unknown): Promise<{ quote: CartQuote } | { error: string }> {
  try {
    const { current } = await getSiteLocation();
    return { quote: await quoteCart(items, current?.id ?? null) };
  } catch (e) { return { error: toMessage(e) }; }
}

export async function checkoutQuoteAction(input: unknown): Promise<{ quote: WebQuote } | { error: string }> {
  try {
    const { current } = await getSiteLocation();
    return { quote: await quoteWeb(input, current?.id ?? null) };
  } catch (e) { return { error: toMessage(e) }; }
}

export async function placeOrderAction(input: unknown, initData?: string | null): Promise<{ orderId: string; payUrl: string | null; botUrl: string | null } | { error: string }> {
  try {
    // защита от массовых фейковых заказов: не больше 8 заказов за 10 минут с одного адреса
    const lim = hit(`order:ip:${await clientIp()}`, 8, 10 * 60_000);
    if (!lim.ok) return { error: `Слишком много заказов с вашего устройства. Повторите через ${Math.ceil(lim.retryAfterSec / 60)} мин.` };
    const { current } = await getSiteLocation();
    const tg = tgIdentity(initData);
    const r = await createWebOrder(input, current?.id ?? null, tg);
    // из браузера зовём в бота: там придут статусы заказа. В Telegram-приложении клиент уже в боте
    const botUrl = tg ? null : orderBotUrl(await botUsername(), r.orderId);
    return { orderId: r.orderId, payUrl: r.payUrl, botUrl };
  } catch (e) { return { error: toMessage(e) }; }
}

export async function myOrdersAction(ids: unknown, initData?: string | null): Promise<{ orders: OrderBrief[] } | { error: string }> {
  try { return { orders: await getOrdersBrief(ids, tgIdentity(initData)?.id ?? null) }; }
  catch (e) { return { error: toMessage(e) }; }
}

/** Заказ гостя за столом: уходит на кухню и попадает в счёт стола. Стол берём из cookie, поставленной по QR. */
export async function placeTableOrderAction(input: unknown): Promise<{ ok: true } | { error: string }> {
  try {
    const table = await getCurrentTable();
    if (!table) return { error: "Не нашли ваш стол. Отсканируйте QR-код на столе ещё раз." };
    const lim = hit(`table-order:${table.id}`, 15, 10 * 60_000);
    const ipLim = hit(`table-order:ip:${await clientIp()}`, 30, 10 * 60_000);
    if (!lim.ok || !ipLim.ok) return { error: "Слишком много заказов за короткое время. Подождите несколько минут или позовите официанта." };
    await createTableOrder(input, table);
    revalidatePath("/table");
    return { ok: true };
  } catch (e) { return { error: toMessage(e) }; }
}

/** «Попросить счёт» на странице стола. */
export async function requestBillAction(): Promise<void> {
  const table = await getCurrentTable();
  if (!table) return;
  if (!hit(`table-bill:${table.id}`, 10, 10 * 60_000).ok) return;
  try { await requestBill(table); } catch { /* нет заказов или счёт уже закрыт: страница покажет актуальное состояние */ }
  revalidatePath("/table");
}

/** «Это не мой стол»: отвязать устройство от стола. */
export async function leaveTableAction(): Promise<void> {
  (await cookies()).delete(TABLE_COOKIE);
  redirect("/menu");
}

/** Свободное время для брони на выбранную дату и число гостей. */
export async function bookingSlotsAction(day: string, guests: number): Promise<{ slots: { time: string; free: boolean }[] } | { error: string }> {
  try {
    const { current } = await getSiteLocation();
    if (!current) return { error: "Выберите точку" };
    const lim = hit(`slots:ip:${await clientIp()}`, 60, 10 * 60_000);
    if (!lim.ok) return { error: "Слишком много запросов. Подождите минуту." };
    return { slots: await freeSlots(current.id, String(day), Math.max(1, Math.min(100, Math.floor(Number(guests) || 1)))) };
  } catch (e) { return { error: toMessage(e) }; }
}

export async function bookTableAction(input: unknown): Promise<{ id: string } | { error: string }> {
  try {
    const lim = hit(`book:ip:${await clientIp()}`, 5, 30 * 60_000);
    if (!lim.ok) return { error: `Слишком много броней с вашего устройства. Повторите через ${Math.ceil(lim.retryAfterSec / 60)} мин или позвоните в заведение.` };
    const { current } = await getSiteLocation();
    const r = await createReservation(input, current?.id ?? null);
    return { id: r.id };
  } catch (e) { return { error: toMessage(e) }; }
}

export async function cancelBookingAction(id: string): Promise<{ ok: true } | { error: string }> {
  try { await cancelByGuest(String(id)); return { ok: true }; }
  catch (e) { return { error: toMessage(e) }; }
}

/** Имя и телефон для формы заказа из Telegram. Вне Telegram или с неверной подписью вернёт null. */
export async function tgPrefillAction(initData: string | null): Promise<TgPrefill | null> {
  try { return await tgPrefill(initData); } catch { return null; }
}

/** Геопозиция из Mini App: сохраняем (округлив до ~100 м) и подсказываем ближайшую точку. */
export async function tgSaveLocationAction(initData: string | null, lat: number, lng: number): Promise<{ nearest: NearestInfo } | { error: string }> {
  try {
    const lim = hit(`tg-geo:${await clientIp()}`, 20, 10 * 60_000);
    if (!lim.ok) return { error: "Слишком часто. Попробуйте чуть позже." };
    const r = await tgSaveLocation(initData, lat, lng);
    if (!r) return { error: "Не удалось подтвердить Telegram. Откройте приложение заново из бота." };
    if (!r.saved) return { error: "Не удалось определить место. Попробуйте ещё раз." };
    return { nearest: r.nearest };
  } catch (e) { return { error: toMessage(e) }; }
}
