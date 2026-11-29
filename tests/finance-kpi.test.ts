import { describe, expect, it } from "vitest";
import { change, financeKpis, previousRange, type KpiInput } from "@/lib/finance-kpi";
import { netLineRevenues } from "@/lib/net-revenue";

const base: KpiInput = {
  revenue: 10_000_000, cogs: 3_000_000, gross: 7_000_000, discounts: 500_000, orders: 250,
  writeOffs: 200_000, expenses: 5_000_000,
  expenseBy: { RENT: 1_000_000, UTILITIES: 200_000, SALARY: 3_000_000, MARKETING: 400_000, OTHER: 400_000 },
  days: 30, taxRate: 0, uncosted: { orders: 0, revenue: 0 },
};
const get = (i: KpiInput, key: string) => financeKpis(i).kpis.find((k) => k.key === key)!;

describe("показатели финансов", () => {
  it("средний чек, выручка в день, прибыль с заказа", () => {
    expect(get(base, "avgCheck").value).toBe(40_000);
    expect(get(base, "perDay").value).toBeCloseTo(333_333.33, 1);
    expect(get(base, "profitPerOrder").value).toBe(28_000);
  });
  it("food cost и prime cost (продукты + зарплата)", () => {
    expect(get(base, "foodCost").value).toBeCloseTo(30, 6);
    expect(get(base, "prime").value).toBeCloseTo(60, 6);
    expect(get(base, "foodCost").tone).toBe("good");
    expect(get(base, "prime").tone).toBe("good");
  });
  it("тона: чуть выше нормы — внимание, сильно выше — плохо", () => {
    expect(get({ ...base, cogs: 3_700_000 }, "foodCost").tone).toBe("warn"); // 37%
    expect(get({ ...base, cogs: 4_500_000 }, "foodCost").tone).toBe("bad");
  });
  it("аренда и коммунальные, списания, скидки", () => {
    expect(get(base, "occupancy").value).toBeCloseTo(12, 6);
    expect(get(base, "occupancy").tone).toBe("bad");
    expect(get(base, "writeOffs").value).toBeCloseTo(2, 6);
    expect(get(base, "discounts").value).toBeCloseTo((500_000 / 10_500_000) * 100, 6);
  });
  it("точка безубыточности: расходы ÷ доля выручки после продуктов и списаний", () => {
    // после продуктов и списаний остаётся 68% выручки: 5 000 000 / 0.68
    const r = financeKpis(base);
    expect(r.breakEven).toBeCloseTo(7_352_941.18, 1);
    expect(r.safety).toBeCloseTo(26.47, 1);
    // ровно в безубыточности чистая прибыль нулевая
    const be = r.breakEven!;
    const at = financeKpis({ ...base, revenue: be, cogs: be * 0.3, gross: be * 0.7, writeOffs: be * 0.02 });
    expect(at.net).toBeCloseTo(0, 0);
  });
  it("налог входит в безубыточность и уменьшает прибыль", () => {
    const r = financeKpis({ ...base, taxRate: 1 });
    expect(r.tax).toBe(100_000);
    expect(r.netAfterTax).toBe(r.net - 100_000);
    expect(r.breakEven).toBeCloseTo(5_000_000 / 0.67, 1);
  });
  it("нет маржи — безубыточность не считается", () => {
    const r = financeKpis({ ...base, gross: 100_000, writeOffs: 200_000 });
    expect(r.breakEven).toBeNull();
    expect(r.safety).toBeNull();
  });
  it("пустой период не даёт NaN и деления на ноль", () => {
    const r = financeKpis({ ...base, revenue: 0, cogs: 0, gross: 0, discounts: 0, orders: 0, writeOffs: 0, expenses: 0, expenseBy: {} });
    for (const k of r.kpis) expect(k.value === null || Number.isFinite(k.value), k.key).toBe(true);
    expect(r.netAfterTaxMargin).toBe(0);
    expect(r.costCoverage).toBeNull();
  });
  it("без себестоимости у части заказов food cost не получает «хорошо»", () => {
    const i = { ...base, cogs: 1_000_000, uncosted: { orders: 100, revenue: 4_000_000 } };
    expect(get(i, "foodCost").tone).toBe("warn");
    expect(get(i, "foodCost").note).toContain("нет рецепта");
    expect(get(i, "prime").tone).toBe("warn");
    expect(get({ ...base, uncosted: { orders: 2, revenue: 200_000 } }, "foodCost").tone).toBe("good"); // 98% покрытие: доверяем
  });
  it("доля выручки, у которой есть себестоимость", () => {
    expect(financeKpis({ ...base, uncosted: { orders: 25, revenue: 1_000_000 } }).costCoverage).toBeCloseTo(90, 6);
    expect(financeKpis(base).costCoverage).toBe(100);
  });
});

describe("сравнение с прошлым периодом", () => {
  it("предыдущий период той же длины встык", () => {
    const from = new Date("2026-11-08T00:00:00Z"), to = new Date("2026-11-15T00:00:00Z");
    const p = previousRange(from, to);
    expect(p.to.getTime()).toBe(from.getTime());
    expect(p.to.getTime() - p.from.getTime()).toBe(to.getTime() - from.getTime());
  });
  it("изменение в процентах", () => {
    expect(change(120, 100)).toBe(20);
    expect(change(50, 100)).toBe(-50);
    expect(change(10, 0)).toBeNull();
    expect(change(-50, -100)).toBe(50); // убыток уменьшился: рост показателя
  });
});

describe("выручка по позициям после скидки", () => {
  it("скидка раскладывается пропорционально, сумма сходится с заказом", () => {
    const r = netLineRevenues([{ quantity: 2, unitPrice: 30_000 }, { quantity: 1, unitPrice: 40_000 }], { total: 90_000, deliveryFee: 0, serviceFee: 0 });
    expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(90_000, 6); // было 100 000 до скидки 10%
    expect(r[0]).toBeCloseTo(54_000, 6);
    expect(r[1]).toBeCloseTo(36_000, 6);
  });
  it("доставка и сервисный сбор в продукты не попадают", () => {
    const r = netLineRevenues([{ quantity: 1, unitPrice: 50_000 }], { total: 60_000, deliveryFee: 10_000, serviceFee: 0 });
    expect(r[0]).toBeCloseTo(50_000, 6);
    const s = netLineRevenues([{ quantity: 1, unitPrice: 50_000 }], { total: 55_000, deliveryFee: 0, serviceFee: 5_000 });
    expect(s[0]).toBeCloseTo(50_000, 6);
  });
  it("пустые и нулевые позиции не ломают расчёт", () => {
    expect(netLineRevenues([], { total: 10, deliveryFee: 0, serviceFee: 0 })).toEqual([]);
    expect(netLineRevenues([{ quantity: 1, unitPrice: 0 }], { total: 10, deliveryFee: 0, serviceFee: 0 })).toEqual([0]);
    expect(netLineRevenues([{ quantity: 1, unitPrice: 10 }], { total: 5, deliveryFee: 10, serviceFee: 0 })).toEqual([0]);
  });
});
