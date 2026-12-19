import { expect, it, vi, afterEach } from "vitest";
import { createHash } from "node:crypto";
import { authorizedFeed } from "@/server/auth/auto-feed";
import { drops } from "@/server/services/auto-feed";
afterEach(() => {
  vi.unstubAllEnvs();
});
it("đóng mặc định, từ chối token sai và hết hạn", () => {
  const token = "a".repeat(64);
  const headers = new Headers({
    authorization: "Bearer " + token,
    "x-feed-time": String(Date.now()),
  });
  vi.stubEnv("AUTO_FEED_TOKEN_SHA256", "");
  expect(authorizedFeed(headers)).toBe(false);
  vi.stubEnv("AUTO_FEED_TOKEN_SHA256", createHash("sha256").update(token).digest("hex"));
  expect(authorizedFeed(headers)).toBe(true);
  headers.set("authorization", "Bearer " + "b".repeat(64));
  expect(authorizedFeed(headers)).toBe(false);
  headers.set("authorization", "Bearer " + token);
  headers.set("x-feed-time", "1");
  expect(authorizedFeed(headers)).toBe(false);
});
it("kiểm ngưỡng toàn hệ thống và từng cửa hàng, chỉ miễn Bán", () => {
  const a = { productId: "p", storeId: "a", ordered: 100, received: 100, sold: 100, stock: 100 };
  const b = { ...a, storeId: "b" };
  expect(drops([a, b], [{ ...a, stock: 80 }, b], false)).toEqual([]);
  expect(
    drops(
      [a, b],
      [
        { ...a, stock: 79 },
        { ...b, stock: 120 },
      ],
      false,
    ),
  ).toHaveLength(1);
  expect(drops([a], [{ ...a, sold: 0 }], true)).toEqual([]);
  expect(drops([a], [{ ...a, received: 89 }], true)).toHaveLength(1);
  expect(drops([a, b], [a], false).join()).toContain("b thiếu");
});
