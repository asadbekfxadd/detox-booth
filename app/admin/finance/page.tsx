import { pageGuard } from "@/lib/guard";
import { can } from "@/lib/rbac";
import { getScope } from "@/lib/location";
import { getFinance, EXPENSE_LABEL, REASON_LABEL } from "@/services/finance";
import { parseRange } from "@/services/dashboard";
import { RangeBar } from "@/components/admin/RangeBar";
import { FinanceChart } from "@/components/admin/charts2";
import { HBarChart } from "@/components/admin/charts";
import { FormShell, Field, fieldClass } from "@/components/admin/ops";
import { ActionButton } from "@/components/admin/ActionButton";
import { createExpenseAction, deleteExpenseAction } from "./actions";
import { money, pct, dateStr } from "@/lib/format";
import { tashkentDay } from "@/lib/time";

type SP = { range?: string; from?: string; to?: string; ok?: string };
const OK: Record<string, string> = { created: "Расход добавлен", deleted: "Расход удалён" };
const Kpi = ({ l, v, sub, tone, delta }: { l: string; v: string; sub?: string; tone?: "bad" | "good"; delta?: number | null }) => (
  <div className="rounded-2xl bg-white p-4 shadow-sm"><p className="text-xs text-neutral-500">{l}</p>
    <p className={`mt-1 text-xl font-bold ${tone === "bad" ? "text-red-700" : tone === "good" ? "text-green-800" : ""}`}>{v}</p>
    {delta != null && <p className={`text-xs font-semibold ${delta >= 0 ? "text-green-800" : "text-red-700"}`}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}% к прошлому периоду</p>}
    {sub && <p className="text-xs text-neutral-500">{sub}</p>}</div>
);
const TONE: Record<string, string> = { good: "text-green-800", warn: "text-amber-700", bad: "text-red-700" };
const Card = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="mb-3 font-semibold">{title}</h2>{children}</section>;

export default async function FinancePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await pageGuard("finance.view");
  const sp = await searchParams;
  const { locationId, locations, canSwitch } = await getScope();
  const range = parseRange(sp);
  const f = await getFinance(range, locationId);
  const edit = can(user.role, "finance.edit");
  const today = tashkentDay();
  const q = new URLSearchParams({ report: "finance", range: range.key, ...(range.key === "custom" ? { from: sp.from ?? "", to: sp.to ?? "" } : {}) }).toString();
  const row = (label: string, v: number, opts?: { bold?: boolean; minus?: boolean; note?: string }) => (
    <tr className={`border-t border-neutral-100 ${opts?.bold ? "font-bold" : ""}`}>
      <td className="py-2">{label}{opts?.note && <span className="ml-2 text-xs font-normal text-neutral-500">{opts.note}</span>}</td>
      <td className={`py-2 text-right ${v < 0 ? "text-red-700" : ""}`}>{opts?.minus ? "−" : ""}{money(Math.abs(v))}</td>
    </tr>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Финансы</h1>
        <a href={`/api/finance/export?${q}`} className="rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm hover:bg-neutral-50">Скачать CSV</a>
      </div>
      <RangeBar base="/admin/finance" range={range} />
      {sp.ok && OK[sp.ok] && <p className="rounded-xl bg-lime-100 px-4 py-2 text-sm text-green-900">{OK[sp.ok]}</p>}
      {locationId && <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">Выбрана одна точка: общие расходы компании (без привязки к точке) здесь не учитываются. Они видны в режиме «Все точки».</p>}

      {f.uncosted.orders > 0 && (
        <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">У {f.uncosted.orders} заказов ({pct(100 - (f.costCoverage ?? 100))} выручки) нет себестоимости: у проданных продуктов нет рецепта. Стоимость продуктов по ним принята за 0, поэтому прибыль и food cost показаны лучше, чем есть на самом деле. Заполните рецепты в разделе «Рецепты».</p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi l="Выручка" v={money(f.revenue)} sub={`${f.orders} заказов`} delta={f.prev?.revenueChange} />
        <Kpi l="Стоимость продуктов" v={money(f.cogs)} sub={f.revenue ? `${pct((f.cogs / f.revenue) * 100)} от выручки` : "по рецептам и ценам закупки"} />
        <Kpi l="Прибыль с продаж" v={money(f.gross)} sub={`${pct(f.grossMargin)} выручки остаётся после продуктов`} delta={f.prev?.grossChange} />
        <Kpi l="Списано (порча, брак)" v={money(f.writeOffs)} tone={f.writeOffs ? "bad" : undefined} />
        <Kpi l="Расходы" v={money(f.expenses)} sub="аренда, зарплаты и др." />
        <Kpi l="Чистая прибыль" v={money(f.net)} sub={`${pct(f.netMargin)} выручки: что остаётся вам`} tone={f.net < 0 ? "bad" : "good"} delta={f.prev?.netChange} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Сколько заработали">
          <table className="w-full text-sm"><tbody>
            {row("Выручка", f.revenue, { bold: true, note: f.delivery ? `включая доставку ${money(f.delivery)}` : undefined })}
            {row("Стоимость проданных продуктов", f.cogs, { minus: true })}
            {row("Прибыль с продаж", f.gross, { bold: true })}
            {row("Списано (порча, брак)", f.writeOffs, { minus: true })}
            {row("Расходы (аренда, зарплаты и др.)", f.expenses, { minus: true })}
            {row("Прибыль до налога", f.net, { bold: true })}
            {f.taxRate > 0 && row(`Налог ${f.taxRate}% с выручки`, f.tax, { minus: true })}
            {f.taxRate > 0 && row("Чистая прибыль после налога", f.netAfterTax, { bold: true, note: `${pct(f.netAfterTaxMargin)} выручки` })}
          </tbody></table>
          <p className="mt-3 text-xs text-neutral-500">Скидки и оплата баллами ({money(f.discounts)}) уже вычтены из выручки. Возвраты ({f.refundCount} шт., {money(f.refunds)}) в выручку не входят.{f.serviceFees > 0 && <> В выручку входит сервисный сбор за столами: {money(f.serviceFees)}.</>}{f.taxRate === 0 && <> Налог не учитывается: задайте ставку в «Настройках» (группа «Финансы»).</>}</p>
        </Card>
        <Card title="Ключевые показатели">
          <ul className="space-y-1.5 text-sm">
            {f.kpis.map((k) => (
              <li key={k.key} className="flex items-baseline justify-between gap-3 border-b border-neutral-100 pb-1.5 last:border-0">
                <span>{k.label}<span className="block text-xs text-neutral-500">{k.note}</span></span>
                <b className={`whitespace-nowrap ${k.tone ? TONE[k.tone] : ""}`}>{k.value == null ? "—" : k.unit === "pct" ? pct(k.value) : money(k.value)}</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Выручка, прибыль и расходы по дням"><FinanceChart data={f.byDay} /></Card>
        <Card title="Расходы по категориям">
          {f.expensesByCategory.length === 0 ? <p className="text-sm text-neutral-500">За период расходов нет.</p> : <HBarChart data={f.expensesByCategory} dataKey="amount" nameKey="name" />}
        </Card>
        <Card title="Оплата и прочее">
          <ul className="space-y-1 text-sm">
            <li className="flex justify-between"><span>Наличные</span><b>{money(f.payments.CASH)}</b></li>
            <li className="flex justify-between"><span>Карта</span><b>{money(f.payments.CARD)}</b></li>
            <li className="flex justify-between"><span>Онлайн</span><b>{money(f.payments.ONLINE)}</b></li>
            {f.loyaltyLiability != null && <li className="flex justify-between border-t pt-2"><span>Обязательства по баллам клиентов</span><b>{money(f.loyaltyLiability)}</b></li>}
          </ul>
          {f.writeOffsByReason.length > 0 && (
            <div className="mt-4"><p className="mb-1 text-sm font-semibold">Списания по причинам</p>
              <ul className="space-y-1 text-sm">{f.writeOffsByReason.map((w) => <li key={w.reason} className="flex justify-between"><span>{REASON_LABEL[w.reason]}</span><b>{money(w.cost)}</b></li>)}</ul></div>
          )}
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Расходы за период</h2>
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-neutral-500"><th className="p-3">Дата</th><th>Категория</th><th>Точка</th><th>Комментарий</th><th className="text-right">Сумма</th>{edit && <th />}</tr></thead>
            <tbody>
              {f.expenseRows.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-neutral-500">Расходов за период нет</td></tr>}
              {f.expenseRows.map((e) => (
                <tr key={e.id} className="border-t border-neutral-100">
                  <td className="p-3 text-neutral-500">{dateStr(e.date)}</td><td>{EXPENSE_LABEL[e.category]}</td><td>{e.location}</td><td className="text-neutral-600">{e.note}</td>
                  <td className="text-right font-semibold">{money(e.amount)}</td>
                  {edit && <td className="p-2 text-right"><ActionButton action={deleteExpenseAction} fields={{ id: e.id }} label="Удалить" danger confirmText="Удалить этот расход? Действие попадёт в журнал." /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {edit && (
        <section id="expense" className="max-w-xl scroll-mt-4 space-y-3">
          <h2 className="text-lg font-bold">Добавить расход</h2>
          <FormShell action={createExpenseAction} submitLabel="Добавить" cancelHref="/admin/finance">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Категория"><select name="category" required className={fieldClass}>{Object.entries(EXPENSE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
              <Field label="Сумма, UZS"><input name="amount" type="number" min="1" step="any" required className={fieldClass} /></Field>
              <Field label="Дата"><input name="date" type="date" defaultValue={today} max={today} required className={fieldClass} /></Field>
              {canSwitch
                ? <Field label="Точка"><select name="locationId" defaultValue={locationId ?? ""} className={fieldClass}><option value="">Общий расход (все точки)</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
                : <input type="hidden" name="locationId" value={user.locationId ?? ""} />}
            </div>
            <Field label="Комментарий"><input name="note" maxLength={200} placeholder="Например: аренда за октябрь" className={fieldClass} /></Field>
          </FormShell>
        </section>
      )}
    </div>
  );
}
