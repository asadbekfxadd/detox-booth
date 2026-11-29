import { describe, expect, it } from "vitest";
import { linkVerdict, orderBotUrl, orderLinkPayload, ORDER_LINK_TTL_MS } from "@/lib/order-link";
import { orderLinkedMessage } from "@/lib/telegram-messages";

const id = "cl9abcdefghijklmnopqrstu";

describe("ссылка в бота после заказа", () => {
  it("ссылка t.me с параметром o_<заказ> укладывается в лимит Telegram", () => {
    const u = orderBotUrl("VitaminB_bot", id)!;
    expect(u).toBe(`https://t.me/VitaminB_bot?start=o_${id}`);
    expect(`o_${id}`.length).toBeLessThanOrEqual(64);
  });
  it("без имени бота или с кривым id ссылки нет", () => {
    expect(orderBotUrl(null, id)).toBeNull();
    expect(orderBotUrl("bad name!", id)).toBeNull();
    expect(orderBotUrl("VitaminB_bot", "../x")).toBeNull();
  });
  it("параметр /start разбирается обратно; чужие параметры не заказы", () => {
    expect(orderLinkPayload(`o_${id}`)).toBe(id);
    expect(orderLinkPayload("link_abc")).toBeNull();
    expect(orderLinkPayload("o_short")).toBeNull();
    expect(orderLinkPayload("o_../../etc/passwd")).toBeNull();
    expect(orderLinkPayload(undefined)).toBeNull();
  });
});

describe("кому можно привязать заказ", () => {
  const now = Date.parse("2026-11-29T10:00:00Z");
  const fresh = new Date(now - 60_000);
  it("свежий заказ без Telegram: привязываем", () => expect(linkVerdict({ telegramId: null, createdAt: fresh }, "7", now)).toBe("link"));
  it("свой уже привязанный: просто покажем статус", () => expect(linkVerdict({ telegramId: "7", createdAt: fresh }, "7", now)).toBe("same"));
  it("чужой заказ не перехватить", () => expect(linkVerdict({ telegramId: "8", createdAt: fresh }, "7", now)).toBe("taken"));
  it("старый заказ не привязываем", () => expect(linkVerdict({ telegramId: null, createdAt: new Date(now - ORDER_LINK_TTL_MS - 1) }, "7", now)).toBe("old"));
});

describe("сообщение после привязки", () => {
  const o = { number: 252, fulfillment: "DELIVERY" as const, total: 56000, pointsEarned: 0, location: "Vitamin B", status: "NEW" };
  it("статус, сумма и обещание писать дальше", () => {
    const t = orderLinkedMessage(o);
    expect(t).toContain("Заказ №252");
    expect(t).toContain("принят");
    expect(t).toMatch(/56\s000 сум/);
    expect(t).toContain("Напишем здесь");
  });
  it("закрытые заказы не обещают новых уведомлений", () => {
    expect(orderLinkedMessage({ ...o, status: "COMPLETED" })).not.toContain("Напишем здесь");
    expect(orderLinkedMessage({ ...o, status: "CANCELLED" })).toContain("отменён");
  });
  it("название точки экранируется", () => expect(orderLinkedMessage({ ...o, fulfillment: "PICKUP", location: "<b>X</b>" })).toContain("&lt;b&gt;X"));
});
