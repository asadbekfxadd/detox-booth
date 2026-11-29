/**
 * Показатели, по которым рестораторы и финансисты оценивают точку (prime cost, food cost, точка безубыточности и др.).
 * Здесь только арифметика без базы: все цифры приходят готовыми, поэтому формулы легко проверять тестами.
 */
export type KpiInput = {
  revenue: number; cogs: number; gross: number; discounts: number; orders: number;
  writeOffs: number; expenses: number;
  /** Расходы периода по категориям (RENT, SALARY, UTILITIES, MARKETING, DELIVERY, OTHER) */
  expenseBy: Record<string, number>;
  /** Дней в периоде */
  days: number;
  /** Налог с оборота, % от выручки (0 — не считать) */
  taxRate: number;
  /** Завершённые заказы без себестоимости (у продукта нет рецепта): прибыль по ним завышена */
  uncosted: { orders: number; revenue: number };
};

export type Tone = "good" | "warn" | "bad";
export type Kpi = { key: string; label: string; value: number | null; unit: "pct" | "money" | "num"; note: string; tone?: Tone };

const div = (a: number, b: number) => (b > 0 ? a / b : null);
const pc = (a: number, b: number) => { const v = div(a, b); return v == null ? null : v * 100; };

/** Выше порога — плохо: до порога хорошо, в пределах 10% сверху — внимание, дальше — плохо */
const upper = (v: number | null, limit: number): Tone | undefined => (v == null ? undefined : v <= limit ? "good" : v <= limit * 1.1 ? "warn" : "bad");

export function financeKpis(i: KpiInput) {
  const salary = i.expenseBy.SALARY ?? 0;
  const occupancy = (i.expenseBy.RENT ?? 0) + (i.expenseBy.UTILITIES ?? 0);
  const marketing = i.expenseBy.MARKETING ?? 0;
  const tax = Math.max(0, i.taxRate) / 100 * Math.max(0, i.revenue);
  const net = i.gross - i.writeOffs - i.expenses;
  const netAfterTax = net - tax;

  // Точка безубыточности: расходы периода делим на долю выручки, которая остаётся после продуктов и списаний (и налога)
  const keep = i.revenue > 0 ? (i.gross - i.writeOffs) / i.revenue - Math.max(0, i.taxRate) / 100 : 0;
  const breakEven = keep > 0 ? i.expenses / keep : null;
  const safety = breakEven != null && i.revenue > 0 ? ((i.revenue - breakEven) / i.revenue) * 100 : null;

  const foodCost = pc(i.cogs, i.revenue);
  const prime = pc(i.cogs + salary, i.revenue);
  const writeOffPct = pc(i.writeOffs, i.revenue);
  const occupancyPct = pc(occupancy, i.revenue);
  const discountPct = pc(i.discounts, i.revenue + i.discounts);
  const coverage = i.revenue > 0 ? ((i.revenue - i.uncosted.revenue) / i.revenue) * 100 : null;

  // если у заметной части выручки нет себестоимости, food cost и prime cost занижены: «хорошо» им ставить нельзя
  const reliable = coverage == null || coverage >= 95;
  const warnCost = reliable ? "" : "; занижен: у части заказов нет рецепта";
  const kpis: Kpi[] = [
    { key: "avgCheck", label: "Средний чек", value: div(i.revenue, i.orders), unit: "money", note: "выручка ÷ заказы" },
    { key: "perDay", label: "Выручка в день", value: div(i.revenue, i.days), unit: "money", note: `за ${i.days} дн.` },
    { key: "profitPerOrder", label: "Прибыль с заказа", value: div(i.gross, i.orders), unit: "money", note: `после стоимости продуктов${warnCost.replace("занижен", "завышена")}` },
    { key: "foodCost", label: "Food cost", value: foodCost, unit: "pct", note: `продукты ÷ выручка; норма 28–35%${warnCost}`, tone: reliable ? upper(foodCost, 35) : "warn" },
    { key: "prime", label: "Prime cost", value: prime, unit: "pct", note: `продукты + зарплата ÷ выручка; цель до 60%${warnCost}`, tone: reliable ? upper(prime, 60) : "warn" },
    { key: "occupancy", label: "Аренда и коммунальные", value: occupancyPct, unit: "pct", note: "доля выручки; норма 5–10%", tone: upper(occupancyPct, 10) },
    { key: "marketing", label: "Маркетинг", value: pc(marketing, i.revenue), unit: "pct", note: "доля выручки" },
    { key: "writeOffs", label: "Списания", value: writeOffPct, unit: "pct", note: "порча и брак ÷ выручка; норма до 3%", tone: upper(writeOffPct, 3) },
    { key: "discounts", label: "Скидки", value: discountPct, unit: "pct", note: "доля от суммы до скидок" },
    { key: "breakEven", label: "Точка безубыточности", value: breakEven, unit: "money", note: breakEven == null ? "нет маржи, считать нечего" : `выручка за период, чтобы выйти в ноль${i.taxRate > 0 ? " с налогом" : ""}` },
    { key: "safety", label: "Запас прочности", value: safety, unit: "pct", note: "насколько выручка выше безубыточности", tone: safety == null ? undefined : safety >= 20 ? "good" : safety >= 0 ? "warn" : "bad" },
  ];
  return { kpis, tax, net, netAfterTax, netAfterTaxMargin: pc(netAfterTax, i.revenue) ?? 0, breakEven, safety, costCoverage: coverage };
}

/** Изменение к прошлому периоду, %. null — сравнивать не с чем (в прошлом периоде ноль). */
export function change(now: number, prev: number): number | null {
  if (!(Math.abs(prev) > 0)) return null;
  return ((now - prev) / Math.abs(prev)) * 100;
}

/** Предыдущий период такой же длины, заканчивающийся там, где начался текущий */
export function previousRange(from: Date, to: Date): { from: Date; to: Date } {
  const len = to.getTime() - from.getTime();
  return { from: new Date(from.getTime() - len), to: new Date(from.getTime()) };
}
