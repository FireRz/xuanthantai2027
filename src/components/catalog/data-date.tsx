import { dataDate } from "@/lib/data-date";
import { prisma } from "@/server/db";
import { AllProductsStatus } from "./catalog-toolbar";

export async function DataDate({ scoped = false }: { scoped?: boolean }) {
  const [run, quantities] = await Promise.all([
    prisma.importRun.findFirst({
      where: { status: "applied" },
      orderBy: { createdAt: "desc" },
      select: { day: true, createdAt: true },
    }),
    prisma.storeProductQty.aggregate({ _max: { updatedAt: true } }),
  ]);
  const { date, time, updatedDate, late } = dataDate(run, quantities._max.updatedAt, new Date());
  return (
    <div
      data-testid="data-date"
      className={`text-ink-muted flex flex-wrap items-center gap-y-1 text-sm ${
        scoped ? "flex-1 gap-x-3 max-md:gap-x-1 max-md:text-xs" : "gap-x-3"
      }`}
    >
      {date && <span>Số liệu đến hết ngày {date}</span>}
      <span>
        {updatedDate
          ? `Cập nhật lúc ${time}${date ? "" : " ngày " + updatedDate}`
          : "Chưa có dữ liệu"}
      </span>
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
