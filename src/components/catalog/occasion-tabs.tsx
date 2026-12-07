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
      className="border-line flex h-12 justify-center gap-[clamp(20px,8vw,56px)] border-b-2 px-4 sm:h-[60px]"
    >
      {OCCASIONS.map((dip) => (
        <Link
          key={dip}
          href={occasionHref(params, dip, path, keep)}
          prefetch={false}
          scroll={false}
          aria-current={params.dip === dip ? "page" : undefined}
          className="font-display text-navy hover:text-brand focus-visible:outline-brand aria-[current=page]:border-gold aria-[current=page]:text-brand inline-flex items-center border-b-[5px] border-transparent text-center text-[clamp(17px,4.5vw,26px)] leading-snug font-extrabold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
        >
          {OCCASION_TAB_LABELS[dip]}
        </Link>
      ))}
    </nav>
  );
}
