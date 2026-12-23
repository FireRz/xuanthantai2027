"use client";
import { useFormStatus } from "react-dom";
import { setViewerSetting } from "./sales-action";
type Props = {
  setting: "sales" | "photo" | "view" | "all";
  enabled: boolean;
  title: string;
  labels?: [string, string];
  confirmation: string;
  children: React.ReactNode;
};
function Toggle({
  enabled,
  title,
  labels = ["Đang tắt", "Đang bật"],
}: Pick<Props, "enabled" | "title" | "labels">) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      role="switch"
      aria-checked={enabled}
      aria-label={title}
      disabled={pending}
      className="inline-flex min-h-11 items-center gap-3 rounded-lg border px-4 font-semibold disabled:opacity-60"
    >
      <span
        aria-hidden
        className={`flex h-6 w-11 items-center rounded-full p-1 ${enabled ? "bg-brand justify-end" : "bg-neutral-500"}`}
      >
        <span className="size-4 rounded-full bg-white" />
      </span>
      {pending ? "Đang lưu…" : labels[Number(enabled)]}
    </button>
  );
}
export function ViewerSwitch({ setting, enabled, title, labels, confirmation, children }: Props) {
  return (
    <form
      action={setViewerSetting}
      onSubmit={(event) => {
        if (!window.confirm(confirmation)) event.preventDefault();
      }}
      className="mt-5 flex max-w-3xl flex-wrap items-center justify-between gap-4 rounded-xl border bg-white p-5"
    >
      <div className="max-w-lg">
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-neutral-600">{children}</p>
      </div>
      <input
        type="hidden"
        name="enabled"
        value={String(setting === "photo" || setting === "all" ? enabled : !enabled)}
      />
      <input type="hidden" name="setting" value={setting} />
      <Toggle enabled={enabled} title={title} labels={labels} />
    </form>
  );
}
