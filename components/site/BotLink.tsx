"use client";
import { useEffect, useState } from "react";

const KEY = "vb-tg-auto:";
const WAIT = 3;

/**
 * «Получать статус в Telegram». После заказа (auto) через пару секунд сами открываем бота: заказ привяжется
 * к вашему Telegram, и статусы придут туда. Один раз на заказ: после возврата или обновления страница не уводит снова.
 */
export function BotLink({ url, orderId, auto }: { url: string; orderId: string; auto: boolean }) {
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!auto) return;
    try { if (sessionStorage.getItem(KEY + orderId)) return; sessionStorage.setItem(KEY + orderId, "1"); } catch { /* без хранилища уведёт один раз за открытие страницы */ }
    const t = setTimeout(() => setLeft(WAIT), 0);
    return () => clearTimeout(t);
  }, [auto, orderId]);

  useEffect(() => {
    if (left === null) return;
    if (left <= 0) { window.location.assign(url); return; }
    const t = setTimeout(() => setLeft((n) => (n === null ? n : n - 1)), 1000);
    return () => clearTimeout(t);
  }, [left, url]);

  const counting = left !== null && left > 0;
  return (
    <section className="rounded-2xl bg-forest p-5 text-white pop" aria-label="Статус заказа в Telegram">
      <p className="text-lg font-extrabold">{counting ? `Открываем Telegram через ${left}…` : "Статус заказа придёт в Telegram"}</p>
      <p className="mt-1 text-sm text-white/80">Нажмите «Начать» в боте: напишем, когда заказ подтвердят, приготовят и выдадут.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={url} className="btn btn-primary pop" data-testid="bot-link">Открыть в Telegram</a>
        {counting && <button type="button" className="rounded-full border border-white/40 px-5 py-2.5 text-sm font-bold text-white hover:bg-white/10" onClick={() => setLeft(null)}>Не сейчас</button>}
      </div>
    </section>
  );
}
