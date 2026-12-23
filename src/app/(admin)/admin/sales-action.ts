"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth/require-admin";
import { prisma } from "@/server/db";
import { DEFAULT_KEYS, SALES_KEY } from "@/server/services/viewer-sales";
export async function setViewerSetting(form: FormData) {
  await requireAdmin();
  const setting = form.get("setting");
  if (setting !== "sales" && setting !== "photo" && setting !== "view" && setting !== "all")
    throw new Error("Cấu hình không hợp lệ");
  const key = setting === "sales" ? SALES_KEY : DEFAULT_KEYS[setting];
  const enabled = form.get("enabled");
  if (enabled !== "true" && enabled !== "false") throw new Error("Giá trị không hợp lệ");
  const value = setting === "view" ? (enabled === "true" ? "list" : "grid") : enabled;
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
  for (const path of ["/", "/phan-tich", "/admin", "/api/product-view", "/api/export"])
    revalidatePath(path);
}
