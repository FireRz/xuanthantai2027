"use client";
import { useFormStatus } from "react-dom";
import { setSalesVisibility } from "./sales-action";
function Toggle({ enabled }: { enabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      role="switch"
      aria-checked={enabled}
      aria-label="Hiện số liệu bán cho người xem"
      disabled={pending}
      className="inline-flex min-h-11 items-center gap-3 rounded-lg border px-4 font-semibold disabled:opacity-60"
    >
      <span
        aria-hidden
        className={`flex h-6 w-11 items-center rounded-full p-1 ${enabled ? "bg-brand justify-end" : "bg-neutral-500"}`}
      >
        <span className="size-4 rounded-full bg-white" />
      </span>
      {pending ? "Đang lưu…" : enabled ? "Đang bật" : "Đang tắt"}
    </button>
  );
}
export function SalesSwitch({ enabled }: { enabled: boolean }) {
  return (
    <form
      action={setSalesVisibility}
      onSubmit={(event) => {
        if (
          !window.confirm(
            enabled
              ? "Ẩn Bán và % Bán với người xem? Tồn vẫn hiển thị."
              : "Hiện lại Bán và % Bán với người xem?",
          )
        )
          event.preventDefault();
      }}
      className="mt-5 flex max-w-3xl flex-wrap items-center justify-between gap-4 rounded-xl border bg-white p-5"
    >
      <div className="max-w-lg">
        <h2 className="font-semibold">Hiện số liệu bán cho người xem</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Khi tắt, danh mục, trang Phân tích và Excel của người xem sẽ ẩn Bán và % Bán. Tồn vẫn
          hiện. Quản trị viên vẫn xem đủ số liệu khi đăng nhập.
        </p>
      </div>
      <input type="hidden" name="enabled" value={String(!enabled)} />
      <Toggle enabled={enabled} />
    </form>
  );
}
