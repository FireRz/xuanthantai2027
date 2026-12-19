import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { requireAdmin, requireAdminPage } from "@/server/auth/require-admin";
import { prisma } from "@/server/db";
import { localTime, rollback } from "@/server/services/auto-feed";

const labels: Record<string, string> = {
  blocked: "Đã chặn",
  applied: "Đã áp dụng",
  preview: "Xem thử",
  rolledBack: "Đã khôi phục",
};
export default async function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  await requireAdminPage();
  const now = localTime(),
    day = now.slice(0, 10);
  const runs = await prisma.importRun.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  const late =
    now.slice(11, 16) >= "10:30" &&
    !(await prisma.importRun.findFirst({ where: { day, status: "applied" } }));
  const id = z.uuid().safeParse((await searchParams).preview).data;
  const review =
    id && runs.some((r) => r.runId === id && r.status === "applied") ? await rollback(id) : null;
  async function restore() {
    "use server";
    const admin = await requireAdmin();
    if (id && review) await rollback(id, admin.username);
    revalidatePath("/admin/quantities");
    redirect("/admin/auto-feed");
  }
  return (
    <section className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">Nhập tự động</h1>
      {late && (
        <p role="alert" className="rounded-lg bg-amber-100 p-3 text-amber-950">
          Đã qua 10:30. Hôm nay chưa nhập tự động thành công.
        </p>
      )}
      {review && (
        <form action={restore} className="space-y-3 rounded-lg border bg-white p-4">
          <h2 className="font-semibold">Khôi phục lần nhập {id?.slice(0, 8)}?</h2>
          <p>
            {review.safe} cặp có thể khôi phục · {review.conflicts} xung đột sẽ được bỏ qua. Cặp mới
            tạo sẽ bị xóa nếu chưa đổi.
          </p>
          <Button type="submit" variant="destructive">
            Xác nhận khôi phục
          </Button>
          <Link className="ml-4 underline" href="/admin/auto-feed">
            Hủy
          </Link>
        </form>
      )}
      {!runs.length && <p>Chưa có lần nhập tự động.</p>}
      <ul className="divide-y rounded-lg bg-white">
        {runs.map((r) => (
          <li
            key={r.runId}
            className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
          >
            <div className="min-w-0 space-y-1">
              <strong>{labels[r.status]}</strong> ·{" "}
              {r.createdAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
              <p>
                {r.pairs} cặp · {r.delta} cặp thay đổi
              </p>
              <code className="text-xs break-all text-neutral-500">{r.runId}</code>
              {r.note && <p className="break-words whitespace-pre-line text-amber-900">{r.note}</p>}
            </div>
            {r.status === "applied" && r.delta > 0 && (
              <Link
                className="rounded-md border px-3 py-2"
                href={"/admin/auto-feed?preview=" + r.runId}
              >
                Xem trước khôi phục
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
