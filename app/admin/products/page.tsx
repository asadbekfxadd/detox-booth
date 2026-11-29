import { FilterForm } from "@/components/admin/FilterForm";
import Link from "next/link";
import { currentSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/rbac";
import { money, pct } from "@/lib/format";
import { listProducts } from "@/services/products";
import { RowAction } from "@/components/admin/RowAction";
import { archiveAction, restoreAction, availabilityAction, deleteAction, addCoffeeMenuAction, addTeaMenuAction } from "./actions";

type SP = { q?: string; category?: string; status?: string; coffee?: string; tea?: string };
const btn = "rounded-lg border border-neutral-200 px-3 py-1 text-xs hover:bg-neutral-50";

function coffeeNote(v?: string): { ok: boolean; text: string } | null {
  if (!v) return null;
  if (v.startsWith("err:")) return { ok: false, text: v.slice(4) };
  const m = /^ok:(\d+):(\d+)$/.exec(v);
  if (!m) return null;
  const [created, skipped] = [Number(m[1]), Number(m[2])];
  return { ok: true, text: created ? `Кофейное меню добавлено: ${created} поз.${skipped ? `, ещё ${skipped} уже были` : ""}. Проверьте цены и задайте цену кофе в зёрнах на складе, чтобы считалась себестоимость.` : "Все кофейные позиции уже есть, ничего не добавлено." };
}

function teaNote(v?: string): { ok: boolean; text: string } | null {
  if (!v) return null;
  if (v.startsWith("err:")) return { ok: false, text: v.slice(4) };
  const m = /^ok:(\d+):(\d+)$/.exec(v);
  if (!m) return null;
  const [created, skipped] = [Number(m[1]), Number(m[2])];
  return { ok: true, text: created ? `Чайное меню добавлено: ${created} поз.${skipped ? `, ещё ${skipped} уже были` : ""}. Проверьте цены и задайте цену чая и фруктов на складе, чтобы считалась себестоимость.` : "Все чаи уже есть, ничего не добавлено." };
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = (await currentSession())!.user;
  const showCost = can(user.role, "products.cost");
  const canCoffee = can(user.role, "products.edit") && can(user.role, "recipes.edit") && can(user.role, "inventory.edit");
  const coffee = coffeeNote(sp.coffee);
  const tea = teaNote(sp.tea);
  const [products, categories] = await Promise.all([
    listProducts({ q: sp.q, categoryId: sp.category, status: sp.status }, showCost),
    prisma.category.findMany({ orderBy: { sort: "asc" } }),
  ]);
  const input = "rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm";
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Продукты</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/products/photos" className="rounded-xl border border-neutral-200 bg-white px-5 py-2 text-sm font-semibold hover:bg-neutral-50">Сочные фото напиткам</Link>
          <Link href="/admin/products/quick" className="rounded-xl bg-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-green-800">+ Создать по описанию</Link>
          <Link href="/admin/products/new" className="rounded-xl border border-neutral-200 bg-white px-5 py-2 text-sm font-semibold hover:bg-neutral-50">+ Вручную</Link>
        </div>
      </div>
      {coffee && <div className={`rounded-xl px-4 py-3 text-sm ${coffee.ok ? "bg-lime-50 text-green-900" : "bg-red-50 text-red-800"}`}>{coffee.text}</div>}
      {tea && <div className={`rounded-xl px-4 py-3 text-sm ${tea.ok ? "bg-lime-50 text-green-900" : "bg-red-50 text-red-800"}`}>{tea.text}</div>}
      {canCoffee && (
        <form action={addTeaMenuAction} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
          <p className="max-w-2xl text-sm text-neutral-600"><b>Чайное меню.</b> Одной кнопкой добавит категорию «Чай» и 8 авторских чаёв на 300 и 500 мл: апельсин-имбирь, гранат-каркаде, кок чой лимон-мята, облепиха-апельсин, айва-имбирь, чабрец-лимон, айс-ти апельсин-гранат и фирменный «Янги Юль». Рецепты, подача (горячий или со льдом) и добавки уже внутри. Повторное нажатие ничего не дублирует.</p>
          <button className="rounded-xl bg-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-green-800">Добавить чайное меню</button>
        </form>
      )}
      {canCoffee && (
        <form action={addCoffeeMenuAction} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
          <p className="max-w-2xl text-sm text-neutral-600"><b>Кофейное меню.</b> Одной кнопкой добавит категорию «Кофе» и 10 позиций со средними ценами: эспрессо, американо, капучино, латте, флэт уайт, раф, мокко, какао, айс-латте, колд брю. Размеры, выбор молока и рецепты уже внутри. Цены и граммы потом правятся в карточке. Повторное нажатие ничего не дублирует.</p>
          <button className="rounded-xl bg-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-green-800">Добавить кофейное меню</button>
        </form>
      )}
      <FilterForm key={JSON.stringify(sp)} className="flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Поиск по названию" className={input} />
        <select name="category" defaultValue={sp.category ?? ""} className={input}>
          <option value="">Все категории</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="status" defaultValue={sp.status ?? "active"} className={input}>
          <option value="active">Активные</option><option value="archived">В архиве</option><option value="all">Все</option>
        </select>
        <button className="rounded-lg bg-white px-4 py-2 text-sm shadow-sm hover:bg-neutral-50">Фильтр</button>
        {(sp.q || sp.category || (sp.status && sp.status !== "active")) && <Link href="/admin/products" className="px-3 py-2 text-sm text-neutral-500 underline">Сбросить</Link>}
      </FilterForm>
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500">
            <th className="p-3">Продукт</th><th>Категория</th><th className="text-right">Цена</th>
            {showCost && <><th className="text-right">Себестоимость</th><th className="text-right">Маржа</th></>}
            <th className="text-center">Доступен</th><th className="p-3 text-right">Действия</th>
          </tr></thead>
          <tbody>
            {products.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-neutral-500">Ничего не найдено</td></tr>}
            {products.map((p) => (
              <tr key={p.id} className={`border-t border-neutral-100 ${p.isArchived ? "opacity-60" : ""}`}>
                <td className="p-3 font-medium">{p.name}{p.isArchived && <span className="ml-2 rounded bg-neutral-100 px-1.5 text-xs">архив</span>}</td>
                <td>{p.category}</td>
                <td className="text-right">{money(p.price)}</td>
                {showCost && <>
                  <td className="text-right">{p.cost == null ? <Link href={`/admin/recipes/${p.id}`} title="Себестоимость считается по рецепту: добавьте рецепт и цены продуктов" className="text-xs text-amber-700 underline">задать рецепт</Link> : money(p.cost)}</td>
                  <td className="text-right">{p.cost == null || !p.price ? "—" : pct(((p.price - p.cost) / p.price) * 100)}</td>
                </>}
                <td className="text-center">
                  <RowAction action={availabilityAction.bind(null, p.id, !p.isAvailable)} disabled={p.isArchived} label={p.isAvailable ? "Да" : "Нет"} className={`rounded-full px-3 py-0.5 text-xs font-semibold ${p.isAvailable ? "bg-lime-100 text-green-900" : "bg-neutral-100 text-neutral-500"}`} />
                </td>
                <td className="p-3">
                  <div className="flex justify-end gap-2">
                    <Link href={`/admin/products/${p.id}`} className={btn}>Изменить</Link>
                    <RowAction action={(p.isArchived ? restoreAction : archiveAction).bind(null, p.id)} label={p.isArchived ? "Восстановить" : "В архив"} className={btn} />
                    {p.orders === 0 && <RowAction action={deleteAction.bind(null, p.id)} label="Удалить" confirmText="Удалить продукт без возможности восстановления?" className={`${btn} text-red-700`} />}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
