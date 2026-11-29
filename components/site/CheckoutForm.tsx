"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/lib/cart-store";
import { useMounted } from "@/lib/use-mounted";
import { nowMs } from "@/lib/time";
import { buildSlots } from "@/lib/slots";
import { rememberOrder } from "@/lib/order-history";
import { sum } from "@/lib/format";
import { checkoutQuoteAction, placeOrderAction, quoteCartAction, tgPrefillAction } from "@/app/(site)/actions";
import { getInitData } from "@/lib/tg-client";
import type { WebQuote } from "@/services/web-orders";
import type { ZoneLike } from "@/lib/delivery";
import type { QuotedLine } from "@/services/catalog";
import { bridgePicks, deliveryGap, type UpsellPick } from "@/lib/upsell";
import { GoalBar, PickRow } from "./CartAdvice";
import dynamic from "next/dynamic";
import type { Pin } from "./LocationPicker";

// карта грузится только когда выбрана доставка, и только в браузере
const LocationPicker = dynamic(() => import("./LocationPicker").then((m) => m.LocationPicker), { ssr: false, loading: () => <p className="text-sm text-forest/60">Загружаем карту…</p> });

const field = "w-full rounded-xl border border-forest/20 bg-white px-4 py-3 text-sm font-medium text-forest outline-none placeholder:text-forest/45 focus:border-orange";
const LS = "detox-customer";

const slotLabel = (iso: string, nowIso: string) => {
  const day = (d: string) => new Date(d).toLocaleDateString("ru-RU", { timeZone: "Asia/Tashkent" });
  const t = new Date(iso).toLocaleTimeString("ru-RU", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit" });
  return day(iso) === day(nowIso) ? t : `завтра, ${t}`;
};

export function CheckoutForm({ locationName, locationId, center = null, leadMin = 15, providers = [], zones = [] }: { locationName: string; locationId: string; center?: Pin | null; leadMin?: number; providers?: { id: string; label: string }[]; zones?: ZoneLike[] }) {
  const router = useRouter();
  const { lines, clear } = useCart();
  const mounted = useMounted();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [referrer, setReferrer] = useState("");
  const [fulfillment, setFulfillment] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [address, setAddress] = useState("");
  const [pin, setPin] = useState<Pin | null>(null);
  const [zoneId, setZoneId] = useState(zones[0]?.id ?? "");
  const zone = fulfillment === "DELIVERY" && zones.length > 0 ? zoneId : undefined;
  const online = providers.length > 0;
  const [method, setMethod] = useState<"CASH" | "CARD" | "ONLINE">("CASH");
  const [providerId, setProviderId] = useState(providers[0]?.id ?? "");
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<string | null>(null);
  const [promoMsg, setPromoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [quote, setQuote] = useState<WebQuote | null>(null);
  const [view, setView] = useState<QuotedLine[]>([]);
  const [companions, setCompanions] = useState<UpsellPick[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [when, setWhen] = useState("asap");
  const [note, setNote] = useState("");
  const { slots, nowIso } = useMemo(() => { const n = nowMs(); return { slots: mounted ? buildSlots(n, leadMin) : [], nowIso: new Date(n).toISOString() }; }, [mounted, leadMin]);
  const lock = useRef(false);

  // имя и телефон из прошлого заказа (необязательно); читаем после гидратации, не в теле эффекта
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => {
      if (!alive) return;
      try { const s = JSON.parse(localStorage.getItem(LS) ?? "null"); if (s) { setName(s.name ?? ""); setPhone(s.phone ?? ""); } } catch { /* необязательно */ }
    });
    // в Telegram подставляем имя и подтверждённый номер (то, что человек уже ввёл сам, не затираем)
    getInitData().then((d) => d ? tgPrefillAction(d) : null).then((p) => {
      if (!alive || !p) return;
      setName((cur) => cur || p.name); setPhone((cur) => cur || p.phone);
    });
    return () => { alive = false; };
  }, []);

  const phoneKey = phone.replace(/\D/g, "").length >= 12 ? phone : null;
  const sig = JSON.stringify([lines, promo, fulfillment, zone, phoneKey]);
  useEffect(() => {
    if (!mounted || lines.length === 0) return;
    let alive = true;
    (async () => {
      const [c, q] = await Promise.all([quoteCartAction(lines), checkoutQuoteAction({ items: lines, promoCode: promo, fulfillment, zoneId: zone, phone: phoneKey })]);
      if (!alive) return;
      if ("quote" in c) { setView(c.quote.lines); setCompanions(c.quote.companions); }
      if ("error" in q) { setProblem(q.error); setQuote(null); } else { setProblem(null); setQuote(q.quote); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, sig, locationId]);

  async function applyPromo() {
    const code = promoInput.trim();
    if (!code) { setPromo(null); setPromoMsg(null); return; }
    const r = await checkoutQuoteAction({ items: lines, promoCode: code, fulfillment, zoneId: zone, phone: phoneKey });
    if ("error" in r) { setPromoMsg({ ok: false, text: r.error }); return; }
    setPromo(code); setPromoMsg({ ok: true, text: `Промокод применён: −${sum(r.quote.discount)}` });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    if (fulfillment === "DELIVERY" && !pin && address.trim().length < 6) { setError("Отметьте на карте, куда привезти заказ"); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      const r = await placeOrderAction({ items: lines, promoCode: promo, fulfillment, zoneId: zone, name, phone, address: fulfillment === "DELIVERY" ? address : undefined, lat: fulfillment === "DELIVERY" ? pin?.lat : undefined, lng: fulfillment === "DELIVERY" ? pin?.lng : undefined, method, provider: method === "ONLINE" ? providerId || undefined : undefined, referrerPhone: referrer || undefined, scheduledFor: when === "asap" ? null : when, note: note || undefined }, await getInitData());
      if ("error" in r) { setError(r.error); return; }
      try { localStorage.setItem(LS, JSON.stringify({ name, phone })); } catch { /* необязательно */ }
      rememberOrder(r.orderId);
      clear();
      // на онлайн-оплату уходим сразу; иначе страница заказа и оттуда переход в бота (там придут статусы)
      if (r.payUrl) window.location.assign(r.payUrl); else router.push(`/order/${r.orderId}${r.botUrl ? "?tg=1" : ""}`);
    } catch {
      setError("Не удалось оформить заказ. Проверьте соединение и попробуйте ещё раз.");
    } finally { lock.current = false; setBusy(false); }
  }

  if (!mounted) return <p className="py-16 text-center text-forest/60">Загружаем…</p>;
  if (lines.length === 0)
    return (
      <div className="rounded-2xl bg-white p-10 text-center pop">
        <p className="text-lg font-bold">Корзина пуста</p>
        <Link href="/menu" className="btn btn-primary pop mt-4">В меню</Link>
      </div>
    );

  const bad = view.find((l) => l.problem);
  // до бесплатной доставки: считаем от суммы после скидок, как и сервер
  const zoneNow = fulfillment === "DELIVERY" ? zones.find((z) => z.id === zoneId) : undefined;
  const gap = quote && zoneNow ? deliveryGap(zoneNow, quote.subtotal - quote.discount) : null;
  const radio = (on: boolean) => `flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm ${on ? "border-forest bg-forest font-bold text-white" : "border-forest/20 bg-white"}`;
  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <section className="space-y-3 rounded-2xl bg-white p-5 pop">
          <h2 className="font-bold">Ваши данные</h2>
          <input className={field} aria-label="Имя" placeholder="Имя" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} maxLength={80} />
          <input className={field} aria-label="Телефон" placeholder="Телефон, например +998 90 123 45 67" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" required />
          <input className={field} aria-label="Телефон друга, который вас пригласил" placeholder="Телефон друга, пригласившего вас (необязательно)" value={referrer} onChange={(e) => setReferrer(e.target.value)} inputMode="tel" />
          <p className="text-xs text-forest/60">Если вы у нас впервые и вас пригласил друг, укажите его номер — бонус получите оба после вашего первого заказа.</p>
        </section>

        <section className="space-y-3 rounded-2xl bg-white p-5 pop">
          <h2 className="font-bold">Как получить заказ</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={radio(fulfillment === "PICKUP")}><input type="radio" name="f" checked={fulfillment === "PICKUP"} onChange={() => setFulfillment("PICKUP")} />Самовывоз</label>
            <label className={radio(fulfillment === "DELIVERY")}><input type="radio" name="f" checked={fulfillment === "DELIVERY"} onChange={() => setFulfillment("DELIVERY")} />Доставка</label>
          </div>
          <p className="text-sm text-forest/60">Точка: <b>{locationName}</b>{fulfillment === "PICKUP" ? " — заберёте заказ здесь." : " — заказ отправим отсюда."} Сменить точку можно в шапке сайта.</p>
          {fulfillment === "DELIVERY" && zones.length > 0 && (
            <select className={field} aria-label="Зона доставки" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
              {zones.map((z) => <option key={z.id} value={z.id}>{z.name} · {z.fee > 0 ? sum(z.fee) : "бесплатно"}{z.minOrder > 0 ? ` · от ${sum(z.minOrder)}` : ""}{z.freeFrom ? ` · бесплатно от ${sum(z.freeFrom)}` : ""}</option>)}
            </select>
          )}
          {fulfillment === "DELIVERY" && (
            <div className="space-y-3">
              <LocationPicker value={pin} onChange={(p) => { setPin(p); if (p) setError(null); }} center={center} />
              <input className={field} aria-label="Подъезд, этаж, ориентир" placeholder={pin ? "Подъезд, этаж, ориентир (необязательно)" : "Если карта не открылась, напишите адрес: улица, дом, ориентир"} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} />
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl bg-white p-5 pop">
          <h2 className="font-bold">Когда</h2>
          <select className={field} aria-label="Время получения" value={when} onChange={(e) => setWhen(e.target.value)}>
            <option value="asap">Как можно скорее</option>
            {slots.map((s) => <option key={s} value={s}>{slotLabel(s, nowIso)}</option>)}
          </select>
          <textarea className={field} aria-label="Комментарий к заказу" rows={2} maxLength={300} placeholder="Комментарий: например, без льда или меньше сахара (необязательно)" value={note} onChange={(e) => setNote(e.target.value)} />
        </section>

        <section className="space-y-3 rounded-2xl bg-white p-5 pop">
          <h2 className="font-bold">Оплата</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={radio(method === "CASH")}><input type="radio" name="m" checked={method === "CASH"} onChange={() => setMethod("CASH")} />Наличными при получении</label>
            <label className={radio(method === "CARD")}><input type="radio" name="m" checked={method === "CARD"} onChange={() => setMethod("CARD")} />Картой при получении</label>
            {online && <label className={radio(method === "ONLINE")}><input type="radio" name="m" checked={method === "ONLINE"} onChange={() => setMethod("ONLINE")} />Онлайн сейчас</label>}
          </div>
          {online && method === "ONLINE" && providers.length > 1 && (
            <div role="group" aria-label="Платёжный сервис" className="flex flex-wrap gap-2">
              {providers.map((p) => <button type="button" key={p.id} aria-pressed={providerId === p.id} onClick={() => setProviderId(p.id)} className={`rounded-full border px-5 py-2 text-sm font-bold ${providerId === p.id ? "border-forest bg-forest text-white" : "border-forest/25 bg-white hover:border-forest"}`}>{p.label}</button>)}
            </div>
          )}
          <p className="text-xs text-forest/60">{method === "ONLINE" ? `После оформления вы перейдёте на страницу оплаты${providers.find((p) => p.id === providerId) ? ` ${providers.find((p) => p.id === providerId)!.label}` : ""}.` : "Оплата происходит при получении заказа."}</p>
        </section>
      </div>

      <aside className="h-fit space-y-3 rounded-2xl bg-white p-5 pop lg:sticky lg:top-24">
        <h2 className="text-lg font-bold">Ваш заказ</h2>
        <ul className="space-y-1 text-sm">
          {view.map((l) => (
            <li key={`${l.productId}${l.optionIds.join()}`} className="flex justify-between gap-3">
              <span>{l.quantity} × {l.name}{l.optionNames.length > 0 && <span className="text-forest/60"> ({l.optionNames.join(", ")})</span>}</span>
              <span className="whitespace-nowrap">{l.problem ? "—" : sum(l.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 border-t pt-3">
          <input className={`${field} py-2`} aria-label="Промокод" placeholder="Промокод" value={promoInput} onChange={(e) => { setPromoInput(e.target.value); if (promo) { setPromo(null); setPromoMsg(null); } }} />
          <button type="button" onClick={applyPromo} className="btn btn-ghost !px-4 text-sm">Применить</button>
        </div>
        {promoMsg && <p role="status" className={`text-xs font-semibold ${promoMsg.ok ? "text-forest" : "text-red-700"}`}>{promoMsg.text}</p>}
        {quote && (
          <div className="space-y-1 border-t pt-3 text-sm">
            <p className="flex justify-between"><span>Сумма</span><span>{sum(quote.subtotal)}</span></p>
            {quote.promotions.map((a) => <p key={a.id} className="flex justify-between font-semibold text-forest"><span>Акция «{a.name}»</span><span>−{sum(a.amount)}</span></p>)}
            {quote.discount - quote.promotions.reduce((x, a) => x + a.amount, 0) > 0 && <p className="flex justify-between font-semibold text-forest"><span>Промокод</span><span>−{sum(quote.discount - quote.promotions.reduce((x, a) => x + a.amount, 0))}</span></p>}
            {fulfillment === "DELIVERY" && <p className="flex justify-between"><span>Доставка</span><span>{quote.freeDelivery || quote.deliveryFee === 0 ? "бесплатно" : sum(quote.deliveryFee)}</span></p>}
            <p className="flex justify-between border-t pt-2 text-lg font-bold"><span>Итого</span><span>{sum(quote.total)}</span></p>
            {quote.points > 0 && <p className="text-xs text-forest/60">+{quote.points} баллов после получения заказа</p>}
            {gap && (
              <div className="space-y-2 rounded-xl bg-sun/30 p-3">
                <p className="font-bold text-forest-deep">Добавьте ещё {sum(gap.left)} — доставка бесплатно (сэкономите {sum(gap.save)})</p>
                <GoalBar current={gap.target - gap.left} target={gap.target} label="Сколько набрано до бесплатной доставки" />
                <ul className="space-y-2">{bridgePicks(companions, gap.left, 2, true).map((p) => <PickRow key={p.id} pick={p} />)}</ul>
              </div>
            )}
            {quote.hints.length > 0 && (
              <ul aria-label="Подсказки по акциям" className="space-y-2 pt-2">
                {quote.hints.map((h) => <li key={h.id + h.text} className="rounded-xl bg-sun/30 px-3 py-2 font-semibold text-forest-deep">{h.text}</li>)}
              </ul>
            )}
          </div>
        )}
        {bad && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{bad.name}: {bad.problem}. <Link href="/cart" className="font-semibold underline">Вернуться в корзину</Link></p>}
        {!bad && problem && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{problem}</p>}
        {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button disabled={busy || !quote || !!bad} className="btn btn-primary pop w-full">
          {busy ? "Оформляем…" : quote ? `Заказать · ${sum(quote.total)}` : "Заказать"}
        </button>
      </aside>
    </form>
  );
}
