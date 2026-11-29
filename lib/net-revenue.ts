/**
 * Выручка по позициям заказа после скидки. Цена позиции × количество — это сумма до скидки, а в заказ входят ещё доставка и
 * сервисный сбор, поэтому «выручка по продуктам и категориям» раньше не сходилась с выручкой заказов.
 * Здесь скидка раскладывается на позиции пропорционально, а доставка и сервисный сбор в продукты не попадают:
 * сумма по позициям = итог заказа − доставка − сервисный сбор.
 */
export type LineIn = { quantity: number; unitPrice: number };
export type OrderMoney = { total: number; deliveryFee: number; serviceFee: number };

export function netLineRevenues(items: LineIn[], o: OrderMoney): number[] {
  const gross = items.map((i) => i.unitPrice * i.quantity);
  const sum = gross.reduce((a, b) => a + b, 0);
  const target = Math.max(0, o.total - o.deliveryFee - o.serviceFee);
  if (!(sum > 0)) return gross.map(() => 0);
  const k = target / sum;
  return gross.map((g) => g * k);
}
