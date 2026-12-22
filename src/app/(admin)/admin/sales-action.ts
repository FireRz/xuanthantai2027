"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth/require-admin";
import { prisma } from "@/server/db";
import { SALES_KEY } from "@/server/services/viewer-sales";
export async function setSalesVisibility(form: FormData) {
  await requireAdmin();
  const value = form.get("enabled");
  if (value !== "true" && value !== "false") throw new Error("Giá trị không hợp lệ");
  await prisma.appSetting.upsert({
    where: { key: SALES_KEY },
    create: { key: SALES_KEY, value },
    update: { value },
  });
  for (const path of ["/", "/phan-tich", "/admin", "/api/product-view", "/api/export"])
    revalidatePath(path);
}
