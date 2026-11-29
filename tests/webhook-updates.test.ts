import { describe, expect, it } from "vitest";
import { missingUpdates, WANTED_UPDATES } from "@/lib/telegram";

describe("вебхук бота: какие апдейты нужны", () => {
  it("callback_query обязателен: без него кнопки под сообщениями не работают", () => {
    expect(WANTED_UPDATES).toContain("callback_query");
    expect(WANTED_UPDATES).toContain("message");
  });
  it("старая настройка без кнопок: не хватает callback_query", () => {
    expect(missingUpdates(["message", "my_chat_member"])).toEqual(["callback_query"]);
    expect(missingUpdates(["message"])).toEqual(["callback_query", "my_chat_member"]);
  });
  it("полная настройка и «по умолчанию» (пустой список) чинить не нужно", () => {
    expect(missingUpdates(["message", "callback_query", "my_chat_member"])).toEqual([]);
    expect(missingUpdates([])).toEqual([]);
    expect(missingUpdates(undefined)).toEqual([]);
  });
});
