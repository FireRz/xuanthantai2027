// Dùng riêng ở từng mục. Suspense chung tại /admin có thể làm kẹt chuyển tab
// và cập nhật sau Server Action ở master-data trên bản production của Next 15.
export default function AdminLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <div className="shimmer h-7 w-40 rounded bg-neutral-200" />
      <div className="shimmer h-4 w-72 rounded bg-neutral-200" />
      <div className="shimmer h-64 rounded-lg bg-neutral-200/70" />
      <span className="sr-only">Đang tải…</span>
    </div>
  );
}
