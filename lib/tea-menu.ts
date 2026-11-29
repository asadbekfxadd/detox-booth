/**
 * Чайное меню: 8 авторских чаёв по 300 и 500 мл с апельсином, гранатом, лимоном, облепихой, айвой и чабрецом.
 * Цены ориентировочные (сум), граммовка на порцию. Меняются в карточке и в рецепте.
 * Фото — бесплатные снимки Unsplash (указывать автора не нужно), в админке любое можно заменить.
 */
export const TEA_CATEGORY = "Чай";

export type TeaIngredient = { key: string; name: string; unit: "G" | "ML"; category: string };
export const TEA_INGREDIENTS: TeaIngredient[] = [
  { key: "black", name: "Чай чёрный листовой", unit: "G", category: "Чай и травы" },
  { key: "green", name: "Чай зелёный (кок чой)", unit: "G", category: "Чай и травы" },
  { key: "hibiscus", name: "Каркаде", unit: "G", category: "Чай и травы" },
  { key: "thyme", name: "Чабрец", unit: "G", category: "Чай и травы" },
  { key: "orange", name: "Апельсин", unit: "G", category: "Фрукты" },
  { key: "lemon", name: "Лимон", unit: "G", category: "Фрукты" },
  { key: "pomegranate", name: "Гранат", unit: "G", category: "Фрукты" },
  { key: "buckthorn", name: "Облепиха", unit: "G", category: "Ягоды" },
  { key: "quince", name: "Айва", unit: "G", category: "Фрукты" },
  { key: "ginger", name: "Имбирь", unit: "G", category: "Специи" },
  { key: "cinnamon", name: "Корица", unit: "G", category: "Специи" },
  { key: "mint", name: "Мята", unit: "G", category: "Зелень" },
  { key: "honey", name: "Мёд", unit: "G", category: "Сладкое" },
];

export type TeaSize = { name: string; price: number; items: { ing: TeaIngredient["key"]; qty: number }[] };
export type TeaItem = { name: string; description: string; photo: string; prep: number; allergens: string[]; /** холодный чай: «Со льдом» стоит первым и выбирается по умолчанию (и у бота) */ iced?: boolean; sizes: TeaSize[] };

const img = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=75`;
const PHOTO = {
  orange: "1709688256873-b58c1330443e",
  red: "1603028769333-009800f4e059",
  green: "1701761982204-c3dbcae5b345",
  lemonMint: "1555949366-819808d99159",
  hot: "1609855245578-0f3ffda50cf4",
  mug: "1587569138712-6a5c4a7b100b",
  glass: "1654111892592-f6f711199463",
  leaf: "1708658767790-8029f20906ac",
} as const;
export const teaPhoto = (key: keyof typeof PHOTO) => img(PHOTO[key]);

const s = (ml: number, price: number, items: TeaSize["items"]): TeaSize => ({ name: `${ml} мл`, price, items });

export const TEAS: TeaItem[] = [
  { name: "Апельсин-имбирь", description: "Горячий чёрный чай с кружком апельсина, свежим имбирём и ложкой мёда. Согревает с первого глотка.", photo: teaPhoto("orange"), prep: 3, allergens: [],
    sizes: [s(300, 22000, [{ ing: "black", qty: 3 }, { ing: "orange", qty: 60 }, { ing: "ginger", qty: 8 }, { ing: "honey", qty: 15 }]),
            s(500, 30000, [{ ing: "black", qty: 5 }, { ing: "orange", qty: 100 }, { ing: "ginger", qty: 14 }, { ing: "honey", qty: 25 }])] },
  { name: "Гранат-каркаде", description: "Рубиновый каркаде с зёрнами граната и палочкой корицы. Кисло-сладкий, горячий или со льдом.", photo: teaPhoto("red"), prep: 3, allergens: [],
    sizes: [s(300, 24000, [{ ing: "hibiscus", qty: 4 }, { ing: "pomegranate", qty: 50 }, { ing: "cinnamon", qty: 1 }, { ing: "honey", qty: 10 }]),
            s(500, 32000, [{ ing: "hibiscus", qty: 6 }, { ing: "pomegranate", qty: 85 }, { ing: "cinnamon", qty: 2 }, { ing: "honey", qty: 16 }])] },
  { name: "Кок чой лимон-мята", description: "Зелёный чай по-узбекски с лимоном и свежей мятой. Лёгкий, освежает и бодрит без сахара.", photo: teaPhoto("lemonMint"), prep: 3, allergens: [],
    sizes: [s(300, 20000, [{ ing: "green", qty: 3 }, { ing: "lemon", qty: 40 }, { ing: "mint", qty: 4 }]),
            s(500, 27000, [{ ing: "green", qty: 5 }, { ing: "lemon", qty: 65 }, { ing: "mint", qty: 6 }])] },
  { name: "Облепиха-апельсин", description: "Витаминный чай: облепиха, апельсин, немного имбиря и мёд. Ярко-оранжевый, лучший ответ осеннему холоду.", photo: teaPhoto("hot"), prep: 4, allergens: [],
    sizes: [s(300, 26000, [{ ing: "buckthorn", qty: 60 }, { ing: "orange", qty: 50 }, { ing: "ginger", qty: 6 }, { ing: "honey", qty: 15 }]),
            s(500, 34000, [{ ing: "buckthorn", qty: 100 }, { ing: "orange", qty: 80 }, { ing: "ginger", qty: 10 }, { ing: "honey", qty: 25 }])] },
  { name: "Айва-имбирь", description: "Узбекская айва с имбирём, корицей и мёдом на чёрном чае. Пахнет осенью и тёплым домом.", photo: teaPhoto("glass"), prep: 4, allergens: [],
    sizes: [s(300, 24000, [{ ing: "black", qty: 3 }, { ing: "quince", qty: 70 }, { ing: "ginger", qty: 8 }, { ing: "cinnamon", qty: 1 }, { ing: "honey", qty: 15 }]),
            s(500, 32000, [{ ing: "black", qty: 5 }, { ing: "quince", qty: 115 }, { ing: "ginger", qty: 14 }, { ing: "cinnamon", qty: 2 }, { ing: "honey", qty: 25 }])] },
  { name: "Чабрец-лимон", description: "Душистый чабрец (тимьян) с лимоном и мёдом. Чай для горла, спокойного вечера и крепкого сна.", photo: teaPhoto("leaf"), prep: 3, allergens: [],
    sizes: [s(300, 20000, [{ ing: "thyme", qty: 3 }, { ing: "lemon", qty: 40 }, { ing: "honey", qty: 15 }]),
            s(500, 27000, [{ ing: "thyme", qty: 5 }, { ing: "lemon", qty: 65 }, { ing: "honey", qty: 25 }])] },
  { name: "Айс-ти апельсин-гранат", description: "Холодный чёрный чай со льдом, апельсином, зёрнами граната и каплей лимона. Для жары и для тех, кто не любит горячее.", photo: teaPhoto("red"), prep: 3, allergens: [], iced: true,
    sizes: [s(300, 24000, [{ ing: "black", qty: 3 }, { ing: "orange", qty: 80 }, { ing: "pomegranate", qty: 40 }, { ing: "lemon", qty: 15 }]),
            s(500, 32000, [{ ing: "black", qty: 5 }, { ing: "orange", qty: 130 }, { ing: "pomegranate", qty: 65 }, { ing: "lemon", qty: 25 }])] },
  { name: "Янги Юль", description: "Фирменный чай Vitamin B: чёрный чай, апельсин, гранат, лимон, мята и мёд. Всё лучшее в одном стакане.", photo: teaPhoto("mug"), prep: 4, allergens: [],
    sizes: [s(300, 26000, [{ ing: "black", qty: 3 }, { ing: "orange", qty: 45 }, { ing: "pomegranate", qty: 35 }, { ing: "lemon", qty: 20 }, { ing: "mint", qty: 3 }, { ing: "honey", qty: 12 }]),
            s(500, 34000, [{ ing: "black", qty: 5 }, { ing: "orange", qty: 75 }, { ing: "pomegranate", qty: 60 }, { ing: "lemon", qty: 32 }, { ing: "mint", qty: 5 }, { ing: "honey", qty: 20 }])] },
];

/** Как подать: горячий или со льдом. Выбор обязательный, цена одна. */
export const SERVE_MODIFIER = { name: "Подача", options: [["Горячий", 0], ["Со льдом", 0]] as [string, number][] };
export const serveOptions = (iced?: boolean): [string, number][] => (iced ? [...SERVE_MODIFIER.options].reverse() : SERVE_MODIFIER.options);
/** Добавки к любому чаю */
export const TEA_EXTRAS_MODIFIER = { name: "Добавки", options: [["Мёд", 3000], ["Имбирь", 2000], ["Лимон", 2000], ["Мята", 1500]] as [string, number][] };

import { matchIngredient } from "@/lib/product-draft";
import { conversionFactor } from "@/lib/ingredient-units";
/**
 * Ингредиент со склада для позиции чая. Подходит тот же вид единицы: граммы и «кг» (старые ингредиенты хранят рецепт в кг),
 * мл и «л». Граммы рецепта пересчитываются в единицу склада (60 г → 0,06 кг). Штучный «Апельсин» не подходит:
 * сколько граммов в штуке, неизвестно, и рецепт списал бы «60 штук» вместо «60 граммов».
 */
export function pickStock<T extends { name: string; unit: string }>(ing: Pick<TeaIngredient, "name" | "unit">, stock: T[]): { item: T; factor: number } | null {
  const kind = (u: string) => (u === "G" || u === "KG" ? "вес" : u === "ML" || u === "L" ? "объём" : "штуки");
  const ok = stock.filter((s) => kind(s.unit) === kind(ing.unit) && kind(s.unit) !== "штуки");
  const item = matchIngredient(ing.name, ok);
  return item ? { item, factor: conversionFactor(ing.unit, item.unit) } : null;
}
/** Количество рецепта в единице склада, до 3 знаков (так хранит база). */
export const stockQty = (qty: number, factor: number) => Math.round(qty * factor * 1000) / 1000;

export type MoodTile = { t: string; d: string; href: string; dot: string };
/** Плитка «по настроению» для чая: появляется на главной, только если категория с чаем есть и в ней что-то можно заказать. */
export function teaMoodTile(cats: { name: string; slug: string }[], sellable: { category: { name: string } }[]): MoodTile | null {
  const cat = cats.find((c) => c.name.trim().toLowerCase() === TEA_CATEGORY.toLowerCase());
  if (!cat || !sellable.some((p) => p.category.name.trim().toLowerCase() === TEA_CATEGORY.toLowerCase())) return null;
  return { t: "Согреться", d: "Чаи с апельсином и гранатом", href: `/menu?category=${cat.slug}`, dot: "bg-orange" };
}
/** Список плиток: чай вторым, а чтобы сетка 3×2 осталась ровной, «Только растения» (есть в фильтрах меню) уступает место. */
export function withTeaTile(moods: readonly MoodTile[], tea: MoodTile | null): MoodTile[] {
  if (!tea) return [...moods];
  const rest = moods.filter((m) => m.t !== "Только растения");
  return [rest[0], tea, ...rest.slice(1)].slice(0, moods.length);
}
