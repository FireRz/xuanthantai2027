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
      <span className="inline-flex flex-col items-start min-[460px]:flex-row min-[460px]:items-center">
        {date && (
          <>
            <span className="text-ink font-semibold">Số liệu đến hết {date}</span>
            <span aria-hidden className="mx-1 hidden min-[460px]:inline">
              {" · "}
            </span>
          </>
        )}
        <span>{updatedDate ? `Cập nhật ${time} ${updatedDate}` : "Chưa có dữ liệu"}</span>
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
