import { describe, expect, it } from "vitest";
import { daysWord, newYearLine, newYearState } from "@/lib/newyear";
import { greeting, holiday } from "@/lib/telegram-messages";

// время в Ташкенте UTC+5: «полночь у нас» = 19:00 UTC предыдущего дня
const at = (iso: string) => new Date(iso);

describe("сезон новогоднего оформления", () => {
  it("с 25 ноября по 20 января включено", () => {
    expect(newYearState(at("2026-11-25T00:00:00+05:00"), true).on).toBe(true);
    expect(newYearState(at("2026-12-15T12:00:00+05:00"), true).on).toBe(true);
    expect(newYearState(at("2027-01-20T23:59:00+05:00"), true).on).toBe(true);
  });
  it("до и после сезона выключено", () => {
    expect(newYearState(at("2026-11-24T23:59:00+05:00"), true).on).toBe(false);
    expect(newYearState(at("2027-01-21T00:00:00+05:00"), true).on).toBe(false);
    expect(newYearState(at("2026-07-01T12:00:00+05:00"), true)).toEqual({ on: false, daysLeft: null });
  });
  it("выключатель в настройках главнее сезона", () => expect(newYearState(at("2026-12-15T12:00:00+05:00"), false).on).toBe(false));
  it("граница суток по Ташкенту, а не по UTC", () => {
    // 24 ноября 20:30 UTC уже 25 ноября 01:30 в Ташкенте
    expect(newYearState(at("2026-11-24T20:30:00Z"), true).on).toBe(true);
  });
});

describe("сколько дней до Нового года", () => {
  it("считает по датам Ташкента", () => {
    expect(newYearState(at("2026-11-29T10:00:00+05:00"), true).daysLeft).toBe(33);
    expect(newYearState(at("2026-12-30T23:30:00+05:00"), true).daysLeft).toBe(2);
    expect(newYearState(at("2026-12-31T00:10:00+05:00"), true).daysLeft).toBe(1);
  });
  it("в январе праздник уже наступил", () => expect(newYearState(at("2027-01-05T12:00:00+05:00"), true).daysLeft).toBe(0));
  it("склонение", () => {
    expect(daysWord(1)).toBe("1 день");
    expect(daysWord(2)).toBe("2 дня");
    expect(daysWord(5)).toBe("5 дней");
    expect(daysWord(11)).toBe("11 дней");
    expect(daysWord(21)).toBe("21 день");
    expect(daysWord(33)).toBe("33 дня");
  });
  it("строки для баннера и бота", () => {
    expect(newYearLine(33)).toBe("До Нового года 33 дня");
    expect(newYearLine(1)).toBe("Новый год уже завтра!");
    expect(newYearLine(0)).toBe("С Новым годом!");
    expect(newYearLine(null)).toBe("");
  });
});

describe("бот в праздники", () => {
  it("приветствие с отсчётом только в сезон", () => {
    expect(greeting("Vitamin B", "Азиз", 33)).toContain("🎄 До Нового года 33 дня");
    expect(greeting("Vitamin B", "Азиз")).not.toContain("🎄");
    expect(greeting("Vitamin B", "Азиз")).toContain("Привет, Азиз!");
    expect(holiday(null)).toBe("");
  });
});
