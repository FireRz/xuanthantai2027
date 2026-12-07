import Link from "next/link";
import { buildCatalogQuery, type CatalogParams } from "@/lib/catalog-params";
import { OCCASIONS, OCCASION_TAB_LABELS, type Occasion } from "@/lib/occasion";

export function occasionHref(params: CatalogParams, dip: Occasion, path = "/", keep = "") {
  const { store, kv, all, view, sort, photo } = params;
  const query = buildCatalogQuery({ store, kv, all, view, sort, photo, dip });
  return path + query + (keep ? `${query ? "&" : "?"}${keep}` : "");
}

export function OccasionTabs({
  params,
  path,
  keep,
}: {
  params: CatalogParams;
  path?: string;
  keep?: string;
}) {
  return (
    <nav
      aria-label="Dịp"
      data-testid="occasion-tabs"
      className="border-line flex justify-center gap-9 border-b px-4"
    >
      {OCCASIONS.map((dip) => (
        <Link
          key={dip}
          href={occasionHref(params, dip, path, keep)}
          prefetch={false}
          aria-current={params.dip === dip ? "page" : undefined}
          className="font-display text-ink-muted hover:text-brand-dark focus-visible:outline-brand aria-[current=page]:border-gold aria-[current=page]:text-brand-dark inline-flex min-h-12 items-center border-b-[3px] border-transparent py-2 text-center text-[19px] leading-snug font-semibold focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
        >
          {OCCASION_TAB_LABELS[dip]}
        </Link>
      ))}
    </nav>
  );
}
