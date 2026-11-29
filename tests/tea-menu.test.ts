import { describe, expect, it } from "vitest";
import { TEAS, TEA_INGREDIENTS, pickStock, stockQty, TEA_CATEGORY, SERVE_MODIFIER, TEA_EXTRAS_MODIFIER, serveOptions, teaMoodTile, withTeaTile } from "@/lib/tea-menu";
import { mlOf } from "@/lib/recipe-size";
import { slugify } from "@/lib/slug";
import { productSchema } from "@/services/products";
import { sellableSizes } from "@/lib/sale-parse";

describe("чайное меню", () => {
  it("8 чаёв, названия и ссылки на ингредиенты не повторяются", () => {
    expect(TEAS).toHaveLength(8);
    expect(new Set(TEAS.map((t) => t.name.toLowerCase())).size).toBe(8);
    expect(new Set(TEAS.map((t) => slugify(t.name))).size).toBe(8);
    const keys = new Set(TEA_INGREDIENTS.map((i) => i.key));
    expect(keys.size).toBe(TEA_INGREDIENTS.length);
    for (const t of TEAS) for (const s of t.sizes) for (const i of s.items) expect(keys.has(i.ing), `${t.name}: ${i.ing}`).toBe(true);
  });
  it("у каждого чая ровно два размера: 300 и 500 мл, цена растёт с объёмом", () => {
    for (const t of TEAS) {
      expect(t.sizes.map((s) => mlOf(s.name)), t.name).toEqual([300, 500]);
      expect(t.sizes[1].price).toBeGreaterThan(t.sizes[0].price);
      expect(t.sizes[1].price % 1000).toBe(0);
    }
  });
  it("в рецепте ингредиент не повторяется, граммы положительные, на 500 мл больше, чем на 300 мл", () => {
    for (const t of TEAS) {
      const [small, big] = t.sizes;
      for (const s of t.sizes) {
        expect(new Set(s.items.map((i) => i.ing)).size).toBe(s.items.length);
        for (const i of s.items) expect(i.qty).toBeGreaterThan(0);
      }
      expect(big.items.map((i) => i.ing).sort(), t.name).toEqual(small.items.map((i) => i.ing).sort());
      for (const i of big.items) expect(i.qty, `${t.name}: ${i.ing}`).toBeGreaterThanOrEqual(small.items.find((x) => x.ing === i.ing)!.qty);
    }
  });
  it("в каждом чае есть основа: чай, каркаде, чабрец или облепиха", () => {
    for (const t of TEAS) expect(t.sizes[0].items.some((i) => ["black", "green", "hibiscus", "thyme", "buckthorn"].includes(i.ing)), t.name).toBe(true);
  });
  it("в меню есть апельсин, гранат и лимон", () => {
    const text = TEAS.map((t) => t.name.toLowerCase()).join(" ");
    for (const w of ["апельсин", "гранат", "лимон"]) expect(text).toContain(w);
  });
  it("карточки проходят проверку продукта (цена, фото, описание)", () => {
    for (const t of TEAS) {
      const r = productSchema.safeParse({ name: t.name, description: t.description, categoryId: "x", price: t.sizes[0].price, image: t.photo, prepMinutes: t.prep, allergens: t.allergens, isAvailable: true });
      expect(r.success, t.name).toBe(true);
      expect(t.photo.startsWith("https://images.unsplash.com/photo-")).toBe(true);
    }
  });
  it("со склада: граммы берём как есть, «кг» пересчитываем, штучные пропускаем", () => {
    const orange = { name: "Апельсин", unit: "G" as const };
    expect(pickStock(orange, [{ name: "Апельсин", unit: "PC" }])).toBeNull();
    const g = pickStock(orange, [{ name: "Апельсин", unit: "PC" }, { name: "Апельсин", unit: "G" }]);
    expect(g?.item.unit).toBe("G"); expect(g?.factor).toBe(1);
    const kg = pickStock({ name: "Имбирь", unit: "G" }, [{ name: "Имбирь", unit: "KG" }]);
    expect(kg?.factor).toBe(0.001);
    expect(stockQty(8, kg!.factor)).toBe(0.008);
    expect(stockQty(100, 0.001)).toBe(0.1);
    expect(pickStock({ name: "Мёд", unit: "G" }, [{ name: "Мёд липовый", unit: "KG" }])?.item.name).toBe("Мёд липовый");
    expect(pickStock({ name: "Каркаде", unit: "G" }, [{ name: "Молоко", unit: "ML" }])).toBeNull();
    expect(pickStock({ name: "Молоко", unit: "ML" }, [{ name: "Молоко", unit: "L" }])?.factor).toBe(0.001);
  });
  it("подача: горячий по умолчанию, у айс-ти первым «Со льдом»", () => {
    expect(serveOptions(false)[0][0]).toBe("Горячий");
    expect(serveOptions(true)[0][0]).toBe("Со льдом");
    expect(SERVE_MODIFIER.options).toHaveLength(2);
    expect(TEAS.filter((t) => t.iced).map((t) => t.name)).toEqual(["Айс-ти апельсин-гранат"]);
    expect(TEA_EXTRAS_MODIFIER.options.every(([, d]) => d > 0)).toBe(true);
  });
  it("бот берёт чай 500 мл (меньше 0.5 л он не продаёт), 300 мл остаётся для сайта и кассы", () => {
    const opts = TEAS[0].sizes.map((s, i) => ({ id: String(i), name: s.name, priceDelta: 0 }));
    expect(sellableSizes(opts).map((o) => o.name)).toEqual(["500 мл"]);
  });
});

describe("плитка «Согреться» на главной", () => {
  const MOODS = [
    { t: "Бодрость с утра", d: "", href: "/a", dot: "" }, { t: "После тренировки", d: "", href: "/b", dot: "" }, { t: "Лёгкое и свежее", d: "", href: "/c", dot: "" },
    { t: "Сытный обед", d: "", href: "/d", dot: "" }, { t: "Только растения", d: "", href: "/e", dot: "" }, { t: "Выгодно", d: "", href: "/f", dot: "" },
  ] as const;
  const cats = [{ name: TEA_CATEGORY, slug: "chay" }, { name: "Смузи", slug: "smoothies" }];
  it("появляется, только когда есть категория и в ней есть что заказать", () => {
    expect(teaMoodTile(cats, [{ category: { name: "Чай" } }])?.href).toBe("/menu?category=chay");
    expect(teaMoodTile(cats, [{ category: { name: "Смузи" } }])).toBeNull();
    expect(teaMoodTile([{ name: "Смузи", slug: "smoothies" }], [{ category: { name: "Чай" } }])).toBeNull();
  });
  it("встаёт второй, сетка остаётся из шести плиток, «Выгодно» не пропадает", () => {
    const tile = teaMoodTile(cats, [{ category: { name: "Чай" } }]);
    const list = withTeaTile(MOODS, tile);
    expect(list).toHaveLength(6);
    expect(list[1].t).toBe("Согреться");
    expect(list.map((m) => m.t)).toContain("Выгодно");
    expect(list.map((m) => m.t)).not.toContain("Только растения");
    expect(withTeaTile(MOODS, null).map((m) => m.t)).toEqual(MOODS.map((m) => m.t));
  });
});
