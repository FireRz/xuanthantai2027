import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { setViewerSetting } from "@/app/(admin)/admin/sales-action";
import { passwordFingerprint } from "@/lib/password";
import { parseCatalogParams } from "@/lib/catalog-params";
import { UnauthorizedError } from "@/server/auth/require-admin";
import { prisma } from "@/server/db";
import { viewerParams, viewerSettings } from "@/server/services/viewer-sales";
import { resetDb } from "./helpers";

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/server/auth", () => ({ auth: async () => session.current }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

beforeEach(async () => {
  await resetDb();
  session.current = null;
  vi.clearAllMocks();
});
afterAll(() => prisma.$disconnect());

function set(setting: string, enabled: string) {
  const form = new FormData();
  form.set("setting", setting);
  form.set("enabled", enabled);
  return setViewerSetting(form);
}

it("người xem không thể ghi cấu hình", async () => {
  for (const key of ["sales", "photo", "view", "all"])
    await expect(set(key, "true")).rejects.toBeInstanceOf(UnauthorizedError);
  expect(await prisma.appSetting.count()).toBe(0);
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("quản trị chỉ đổi được các lựa chọn hợp lệ, ẩn Bán độc lập với mặc định", async () => {
  const { id, passwordHash } = await prisma.adminUser.create({
    data: { username: "admin", passwordHash: "test-only" },
  });
  session.current = { user: { id }, fingerprint: passwordFingerprint(passwordHash) };
  await expect(set("viewer_password", "true")).rejects.toThrow();
  await expect(set("photo", "1")).rejects.toThrow();
  expect(await viewerSettings()).toEqual({
    defaults: { photo: true, view: "grid", all: false },
    showSales: true,
  });
  await set("sales", "false");
  await set("photo", "false");
  await set("view", "true");
  await set("all", "true");
  const { defaults, showSales } = await viewerSettings();
  expect(defaults).toEqual({ photo: false, view: "list", all: true });
  expect(showSales).toBe(false);
  for (const path of ["/", "/admin", "/phan-tich", "/api/product-view", "/api/export"])
    expect(revalidatePath).toHaveBeenCalledWith(path);
  session.current = null;
  const params = parseCatalogParams({ store: "CH001", sort: "sold" }, defaults);
  expect(await viewerParams(params, showSales)).toMatchObject({
    ...defaults,
    showSales: false,
    sort: "sku",
  });
});
