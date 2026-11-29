import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { TEAS, TEA_CATEGORY, TEA_INGREDIENTS, SERVE_MODIFIER, TEA_EXTRAS_MODIFIER, serveOptions, pickStock, stockQty } from "@/lib/tea-menu";
import { createCategory } from "@/services/categories";
import { createIngredient } from "@/services/ingredients";
import { createProduct } from "@/services/products";
import { saveRecipe } from "@/services/recipes";

export type TeaResult = { created: string[]; skipped: string[]; newIngredients: string[] };

/**
 * Добавляет категорию «Чай» и 8 чаёв с размерами 300 и 500 мл, рецептами, выбором подачи и добавками.
 * Повторный запуск безопасен: позиции с тем же названием пропускаются. Существующие ингредиенты («Апельсин», «Лимон»…)
 * берутся со склада, в пересчёте единиц (г в кг); штучные не берутся: иначе рецепт списывал бы 60 штук вместо 60 граммов.
 */
export async function addTeaMenu(userId: string): Promise<TeaResult> {
  let category = await prisma.category.findFirst({ where: { name: { equals: TEA_CATEGORY, mode: "insensitive" } } });
  if (!category) {
    const max = await prisma.category.aggregate({ _max: { sort: true } });
    await createCategory({ name: TEA_CATEGORY, sort: (max._max.sort ?? 0) + 1 }, userId);
    category = await prisma.category.findFirstOrThrow({ where: { name: { equals: TEA_CATEGORY, mode: "insensitive" } } });
  }

  const stock = await prisma.ingredient.findMany({ select: { id: true, name: true, unit: true } });
  const ids = new Map<string, { id: string; factor: number }>();
  const newIngredients: string[] = [];
  for (const ing of TEA_INGREDIENTS) {
    const hit = pickStock(ing, stock);
    if (hit) { ids.set(ing.key, { id: hit.item.id, factor: hit.factor }); continue; }
    // того же названия нет, или оно штучное: заводим своё; если имя занято, пишем «(чай)»
    const taken = stock.some((x) => x.name.trim().toLowerCase() === ing.name.toLowerCase());
    const made = await createIngredient({ name: taken ? `${ing.name} (чай)` : ing.name, category: ing.category, unit: ing.unit, price: "0", minStock: "0", shelfLifeDays: null, supplierId: null }, userId);
    ids.set(ing.key, { id: made.id, factor: 1 });
    stock.push({ id: made.id, name: made.name, unit: ing.unit });
    newIngredients.push(made.name);
  }

  const created: string[] = [];
  const skipped: string[] = [];
  for (const t of TEAS) {
    if (await prisma.product.findFirst({ where: { name: { equals: t.name, mode: "insensitive" } }, select: { id: true } })) { skipped.push(t.name); continue; }
    const first = [...t.sizes].sort((a, b) => a.price - b.price)[0];
    const product = await createProduct({ name: t.name, description: t.description, categoryId: category.id, price: first.price, image: t.photo, prepMinutes: t.prep, allergens: t.allergens, isAvailable: true }, userId);
    try {
      await saveRecipe(product.id, {
        sizes: t.sizes.map((s) => ({ optionId: null, name: s.name, price: s.price, items: s.items.map((i) => { const m = ids.get(i.ing)!; return { ingredientId: m.id, quantity: stockQty(i.qty, m.factor) }; }) })),
      }, userId);
      for (const m of [{ ...SERVE_MODIFIER, options: serveOptions(t.iced), required: true, multiple: false }, { ...TEA_EXTRAS_MODIFIER, required: false, multiple: true }]) {
        await prisma.modifier.create({ data: { productId: product.id, name: m.name, multiple: m.multiple, required: m.required, options: { create: m.options.map(([name, priceDelta]) => ({ name, priceDelta, recipeMultiplier: 1 })) } } });
      }
    } catch (e) {
      await prisma.product.delete({ where: { id: product.id } }).catch(() => undefined);
      throw e;
    }
    created.push(t.name);
  }
  await audit({ userId, action: "PRODUCT_CREATED", entity: "Product", newValue: { via: "чайное меню", created, skipped, newIngredients } });
  return { created, skipped, newIngredients };
}
