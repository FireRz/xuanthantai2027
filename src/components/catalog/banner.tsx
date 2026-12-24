import { OCCASION_TITLES, type Occasion } from "@/lib/occasion";
import { BRANCH_FULL } from "@/lib/site";
import { BannerFx } from "./banner-fx";
import { WaveEdge } from "./wave-edge";

/**
 * Banner Tết (ADR-009 U4', U14', U18'): ảnh tranh Tết làm nền toàn banner, chữ căn giữa trên
 * phần nền đỏ trơn; Viền lượn vàng ở đáy.
 */
export function Banner({ occasion }: { occasion: Occasion }) {
  if (occasion === "VALENTINE") {
    return (
      <header className="bg-festive relative aspect-[2400/900] w-full overflow-hidden sm:aspect-[2400/640]">
        <picture>
          <source media="(min-width: 40rem)" srcSet="/brand/valentine-banner-2400x640.webp" />
          <img
            src="/brand/valentine-banner-2400x900.webp"
            alt=""
            fetchPriority="high"
            className="absolute inset-0 size-full object-cover"
          />
        </picture>
        <h1 className="sr-only">{OCCASION_TITLES[occasion]}</h1>
        <WaveEdge className="absolute inset-x-0 bottom-[-1px] z-10 h-2 w-full sm:h-6 md:h-10" />
      </header>
    );
  }

  return (
    <header className="bg-festive relative flex aspect-[2400/900] w-full flex-col overflow-hidden text-center text-white sm:aspect-[2400/640]">
      <BannerFx />
      <div
        aria-hidden
        className="from-brand-dark/70 absolute inset-0 bg-gradient-to-b via-transparent to-transparent sm:hidden"
      />
      <div className="relative z-10 mx-auto flex max-w-4xl flex-1 flex-col items-center justify-center px-6 pt-0 pb-4 sm:pb-[min(4vw,64px)]">
        <h1 className="anim-rise font-display text-gold text-[6.4vw] leading-[1.1] font-bold whitespace-nowrap [text-shadow:0_2px_12px_rgb(90_5_5/0.7)] sm:text-[min(4.8vw,72px)]">
          Xuân Đinh Mùi · 2027
        </h1>
        <p
          style={{ "--d": "150ms" } as React.CSSProperties}
          className="anim-rise font-display text-festive-text mt-[0.5vw] text-[3.4vw] italic [text-shadow:0_1px_8px_rgb(90_5_5/0.8)] sm:mt-[min(0.9vw,12px)] sm:text-[clamp(16px,2vw,24px)]"
        >
          Khởi vận hanh thông - Tài lộc như ý
        </p>
        <p className="text-festive-text mx-auto mt-4 hidden max-w-2xl text-[15px] md:text-base lg:block">
          Theo dõi số lượng BPH và hàng đã về của các bộ sưu tập Xuân Thần Tài
        </p>
        {/* Cùng chữ với dòng trên; điện thoại (dòng trên ẩn) vẫn hiện, co theo chiều rộng. */}
        <p
          data-testid="branch-name"
          className="text-festive-text mx-auto mt-[0.5vw] max-w-2xl text-[3vw] sm:mt-1 sm:text-[clamp(13px,1.5vw,16px)]"
        >
          {BRANCH_FULL}
        </p>
      </div>
      <WaveEdge className="absolute inset-x-0 bottom-[-1px] z-10 h-2 w-full sm:h-6 md:h-10" />
    </header>
  );
}
