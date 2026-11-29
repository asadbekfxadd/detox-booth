import { describe, expect, it } from "vitest";
import { checkDeliveryTarget, googleCoordUrl } from "@/lib/geo";

describe("куда везти заказ", () => {
  it("метка на карте принимается и округляется до 6 знаков", () => {
    const r = checkDeliveryTarget(41.31108123456, 69.24056298765, undefined);
    expect(r).toEqual({ ok: true, geo: { lat: 41.311081, lng: 69.240563 } });
  });
  it("метка важнее адреса, адрес можно не писать", () => {
    expect(checkDeliveryTarget(41.3, 69.2, "")).toMatchObject({ ok: true, geo: { lat: 41.3, lng: 69.2 } });
  });
  it("без метки нужен адрес не короче 6 символов", () => {
    expect(checkDeliveryTarget(undefined, undefined, "ул. Навои, 12")).toEqual({ ok: true, geo: null });
    expect(checkDeliveryTarget(undefined, undefined, "дом")).toMatchObject({ ok: false });
    expect(checkDeliveryTarget(undefined, undefined, undefined)).toMatchObject({ ok: false, error: expect.stringContaining("карте") });
  });
  it("неверные координаты отклоняются, а не подменяются адресом", () => {
    for (const [lat, lng] of [[91, 69], [41, 181], [Number.NaN, 69], [0, 0], [41, undefined], ["41", "69"]] as [unknown, unknown][])
      expect(checkDeliveryTarget(lat, lng, "ул. Навои, 12").ok, `${lat},${lng}`).toBe(false);
  });
  it("ссылка Google по координатам", () => {
    expect(googleCoordUrl(41.3, 69.2)).toBe("https://www.google.com/maps?q=41.3,69.2");
  });
});
