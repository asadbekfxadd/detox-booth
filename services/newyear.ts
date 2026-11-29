import { prisma } from "@/lib/prisma";
import { newYearState, type NewYear } from "@/lib/newyear";

/** Новогоднее оформление сейчас: сезон и выключатель в настройках (по умолчанию включено) */
export async function getNewYear(now = new Date()): Promise<NewYear> {
  // не в сезон базу даже не трогаем: оформление и так выключено
  if (!newYearState(now, true).on) return { on: false, daysLeft: null };
  const row = await prisma.setting.findUnique({ where: { key: "site.newYear" } }).catch(() => null);
  return newYearState(now, typeof row?.value === "number" ? row.value === 1 : true);
}
