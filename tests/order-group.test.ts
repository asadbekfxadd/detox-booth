import { describe, expect, it } from "vitest";
import { groupCommand, groupKeyboard, groupText, itemLine, parseCallback, stepsTo, type GroupOrder } from "@/lib/order-group";

const base: GroupOrder = {
  number: 128, source: "WEB", fulfillment: "PICKUP", status: "NEW", total: 56000, location: "Vitamin B · Чиланзар", address: null, geo: null, table: null,
  customerName: "Азиз", phone: "+998901112233", note: null, scheduledFor: null, pay: { method: "CASH", status: "PENDING" },
  items: [{ name: "Яблоко-морковь", quantity: 2, modifiers: [{ name: "0,5 л" }] }, { name: "Чай «Янги Юль»", quantity: 1, modifiers: [] }],
};

describe("сообщение «Поступил заказ»", () => {
  it("точка, состав и сумма", () => {
    const t = groupText(base);
    expect(t).toContain("Поступил заказ №128");
    expect(t).toContain("📍 Точка: Vitamin B · Чиланзар");
    expect(t).toContain("2× Яблоко-морковь (0,5 л)");
    expect(t).toContain("1× Чай «Янги Юль»");
    expect(t).toMatch(/56\s000 сум/);
    expect(t).toContain("Самовывоз");
  });
  it("доставка с адресом, стол и время «к»", () => {
    expect(groupText({ ...base, fulfillment: "DELIVERY", address: "Мирзо Улугбек, 5" })).toContain("🏠 Мирзо Улугбек, 5");
    expect(groupText({ ...base, source: "TABLE", table: 7 })).toContain("Стол №7");
    expect(groupText({ ...base, scheduledFor: new Date("2026-11-29T10:30:00Z") })).toContain("К 15:30");
  });
  it("доставка: куда отправлять, ссылки на карту с меткой клиента", () => {
    const t = groupText({ ...base, fulfillment: "DELIVERY", geo: { lat: 41.311081, lng: 69.240562 }, address: "3 подъезд, 5 этаж" });
    expect(t).toContain("Куда отправлять");
    expect(t).toContain("yandex.com/maps/?pt=69.240562,41.311081&amp;z=17&amp;l=map"); // & экранирован для разметки Telegram
    expect(t).toContain("google.com/maps?q=41.311081,69.240562");
    expect(t).toContain("🏠 3 подъезд, 5 этаж");
  });
  it("доставка без метки и адреса просит позвонить клиенту; самовывоз без «куда»", () => {
    expect(groupText({ ...base, fulfillment: "DELIVERY" })).toContain("Место не указано, позвоните клиенту");
    expect(groupText(base)).not.toContain("Куда отправлять");
  });
  it("текст от людей экранируется", () => {
    const t = groupText({ ...base, customerName: "<b>Вася</b>", note: "без <льда> & сахара", items: [{ name: "Мохито <b>", quantity: 1, modifiers: [] }] });
    expect(t).not.toContain("<b>Вася");
    expect(t).toContain("&lt;b&gt;Вася");
    expect(t).toContain("без &lt;льда&gt; &amp; сахара");
    expect(t).toContain("Мохито &lt;b&gt;");
  });
  it("онлайн-оплата показывает ожидание оплаты", () => {
    expect(groupText({ ...base, pay: { method: "ONLINE", status: "PENDING" } })).toContain("онлайн, ждём оплату");
    expect(groupText({ ...base, pay: { method: "ONLINE", status: "PAID" } })).toContain("онлайн, оплачен");
  });
  it("после нажатия видно, кто и когда", () => {
    const t = groupText({ ...base, status: "PREPARING" }, { name: "Иван", at: new Date("2026-11-29T10:32:00Z") });
    expect(t).toContain("В работе: Иван, 15:32");
    expect(t).not.toContain("Поступил заказ");
  });
  it("состав микса и добавки в строке позиции", () => {
    const mods = [{ kind: "mixSize", name: "0,5 л" }, { kind: "mixIng", name: "Яблоко" }, { kind: "mixIng", name: "Морковь" }];
    expect(itemLine({ name: "Свой микс", quantity: 1, modifiers: mods })).toBe("1× Свой микс (0,5 л, Яблоко + Морковь)");
    expect(itemLine({ name: "Латте", quantity: 3, modifiers: [{ name: "Овсяное" }, { name: "Сироп" }] })).toBe("3× Латте (Овсяное, Сироп)");
    expect(itemLine({ name: "Сок", quantity: 1, modifiers: "мусор" })).toBe("1× Сок");
  });
});

describe("кнопки процесса", () => {
  const cb = (status: string, o = base) => groupKeyboard("cl9abcdefghijklmnopqrstu", status, o).inline_keyboard.flat();
  it("на каждом этапе одна кнопка следующего шага", () => {
    expect(cb("NEW").map((b) => b.text)).toEqual(["🔧 Взяли в работу"]);
    expect(cb("CONFIRMED").map((b) => b.text)).toEqual(["🔧 Взяли в работу"]);
    expect(cb("PREPARING").map((b) => b.text)).toEqual(["📦 Отгрузили"]);
    expect(cb("READY", { ...base, fulfillment: "DELIVERY" }).map((b) => b.text)).toEqual(["✅ Отправили"]);
    expect(cb("READY").map((b) => b.text)).toEqual(["✅ Выдали"]);
  });
  it("после выдачи и при отмене кнопок нет", () => {
    expect(cb("COMPLETED")).toEqual([]);
    expect(cb("CANCELLED")).toEqual([]);
  });
  it("callback_data короче лимита Telegram и разбирается обратно", () => {
    for (const status of ["NEW", "PREPARING", "READY"]) {
      const [b] = cb(status);
      expect(new TextEncoder().encode(b.callback_data).length).toBeLessThanOrEqual(64);
      expect(parseCallback(b.callback_data)?.orderId).toBe("cl9abcdefghijklmnopqrstu");
    }
    expect(parseCallback("og:w:cl9abcdefghijklmnopqrstu")).toEqual({ action: "w", orderId: "cl9abcdefghijklmnopqrstu" });
    expect(parseCallback("ap:pick:1")).toBeNull();
    expect(parseCallback("og:x:cl9abcdefghijklmnopqrstu")).toBeNull();
    expect(parseCallback("og:w:../../etc")).toBeNull();
    expect(parseCallback(undefined)).toBeNull();
  });
});

describe("какие статусы пройти", () => {
  it("«Взяли в работу» из нового проходит через «Подтверждён»", () => {
    expect(stepsTo("NEW", "w")).toEqual(["CONFIRMED", "PREPARING"]);
    expect(stepsTo("CONFIRMED", "w")).toEqual(["PREPARING"]);
  });
  it("старая кнопка не откатывает заказ назад", () => {
    expect(stepsTo("PREPARING", "w")).toEqual([]);
    expect(stepsTo("READY", "r")).toEqual([]);
    expect(stepsTo("COMPLETED", "s")).toEqual([]);
  });
  it("«Отгрузили» и «Отправили» догоняют пропущенные шаги", () => {
    expect(stepsTo("PREPARING", "r")).toEqual(["READY"]);
    expect(stepsTo("NEW", "r")).toEqual(["CONFIRMED", "PREPARING", "READY"]);
    expect(stepsTo("READY", "s")).toEqual(["COMPLETED"]);
  });
  it("отменённый заказ трогать нельзя", () => {
    expect(stepsTo("CANCELLED", "w")).toBeNull();
    expect(stepsTo("???", "w")).toBeNull();
  });
});

describe("команда привязки группы", () => {
  it("включить", () => {
    for (const t of ["/ordergroup", "заказы сюда", "Заказы  сюда", "группа заказов", "/order_group"]) expect(groupCommand(t), t).toBe("on");
  });
  it("выключить", () => {
    for (const t of ["/ordergroup off", "заказы не сюда", "группа заказов выкл"]) expect(groupCommand(t), t).toBe("off");
  });
  it("обычные сообщения не трогаем", () => {
    for (const t of ["яблоко морковь х2", "закуп", "заказы", "заказы сюда пожалуйста"]) expect(groupCommand(t), t).toBeNull();
  });
});
