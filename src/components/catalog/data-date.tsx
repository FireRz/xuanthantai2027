import { dataDate } from "@/lib/data-date";
import { prisma } from "@/server/db";
import { AllProductsStatus } from "./catalog-toolbar";

export async function DataDate({ scoped = false }: { scoped?: boolean }) {
  const run = await prisma.importRun.findFirst({
    where: { status: "applied" },
    orderBy: { createdAt: "desc" },
    select: { day: true, createdAt: true },
  });
  // Chỉ dùng mốc sửa số lượng khi chưa có lần nhập thành công.
  const fallback = run
    ? null
    : (await prisma.storeProductQty.aggregate({ _max: { updatedAt: true } }))._max.updatedAt;
  const { date, time, late } = dataDate(run, fallback, new Date());
  return (
    <div
      data-testid="data-date"
      className={`text-ink-muted flex flex-wrap items-center gap-y-1 text-sm ${
        scoped ? "flex-1 gap-x-3 max-md:gap-x-1 max-md:text-xs" : "gap-x-3"
      }`}
    >
      <span>{date ? `Cập nhật lúc ${time}` : "Chưa có dữ liệu"}</span>
      {late && (
        <span
          role="status"
          className="bg-gold-soft text-status-short-fg rounded-md px-2 py-1 font-medium"
        >
          Chưa cập nhật số hôm nay
        </span>
      )}
      {scoped && <AllProductsStatus />}
    </div>
  );
}
