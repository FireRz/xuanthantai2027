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
      className="mx-auto flex max-w-7xl gap-2 px-4 py-3 sm:px-6"
    >
      {OCCASIONS.map((dip) => (
        <Link
          key={dip}
          href={occasionHref(params, dip, path, keep)}
          prefetch={false}
          aria-current={params.dip === dip ? "page" : undefined}
          className="border-line text-navy hover:bg-gold-soft focus-visible:outline-brand aria-[current=page]:border-brand-dark aria-[current=page]:bg-brand-dark inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border bg-white px-3 text-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 aria-[current=page]:text-white sm:max-w-48"
        >
          {OCCASION_TAB_LABELS[dip]}
        </Link>
      ))}
    </nav>
  );
}
