import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A grey sketch of the page around an ad, so advertisers and reviewers see the
 * card at the width and in the company it really appears in. Pure markup:
 * used by the live composer (client) and the campaign and review pages.
 */
export const FRAME_TITLE: Record<string, { title: string; where: string }> = {
  opportunity_detail_supplier: { title: "Opportunity page", where: "After the scope of work" },
  opportunity_list_inline: { title: "Search results", where: "After the fifth result" },
  trade_region_sponsor: { title: "Trade page", where: "Below the local trade listings" },
};

const Bar = ({ className }: { className?: string }) => <span aria-hidden className={cn("block h-2.5 rounded-full bg-[#E3E4EE]", className)} />;

function FakeRow() {
  return (
    <div aria-hidden className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-4 rounded-[20px] border border-[#E3E4EE] bg-white p-4 @[40rem]:grid-cols-[6.5rem_minmax(0,1fr)_13.25rem] @[40rem]:gap-6">
      <span className="size-[4.5rem] rounded-2xl bg-[#EEEEF8] @[40rem]:size-[6.5rem]" />
      <span className="flex flex-col gap-2 pt-1">
        <Bar className="w-24 bg-[#D5D7E6]" />
        <Bar className="h-3.5 w-11/12" />
        <Bar className="w-2/3" />
      </span>
      <span className="col-span-2 flex flex-col justify-end gap-2 @[40rem]:col-span-1 @[40rem]:border-l @[40rem]:border-dashed @[40rem]:border-[#D5D7E6] @[40rem]:pl-6">
        <Bar className="w-1/2" />
        <span className="block h-9 rounded-full bg-[#EEEEF8]" />
      </span>
    </div>
  );
}

export function PlacementFrame({ placement, children, className, showTitle = true }: { placement: string; children: ReactNode; className?: string; showTitle?: boolean }) {
  const t = FRAME_TITLE[placement] ?? { title: placement, where: "" };
  return (
    <figure className={cn("@container overflow-hidden rounded-[24px] border border-[#E3E4EE] bg-[#F5F5FA]", className)} data-frame={placement}>
      {showTitle && (
        <figcaption className="flex items-center justify-between gap-3 border-b border-[#E3E4EE] bg-white/70 px-4 py-2.5">
          <span className="font-heading text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1B1D3A]">{t.title}</span>
          <span className="text-[11px] text-[#4B4F6B]">{t.where}</span>
        </figcaption>
      )}
      <div className="p-4 sm:p-6">
        {placement === "opportunity_list_inline" ? (
          <div className="flex flex-col gap-3">
            <FakeRow />
            <FakeRow />
            {children}
            <FakeRow />
          </div>
        ) : placement === "trade_region_sponsor" ? (
          <div>
            <div aria-hidden className="mb-4 grid grid-cols-2 gap-3 @[34rem]:grid-cols-3 @[56rem]:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={cn("flex flex-col gap-2 rounded-2xl border border-[#E3E4EE] bg-white p-3", i === 2 && "hidden @[34rem]:flex", i === 3 && "hidden @[56rem]:flex")}>
                  <Bar className="w-3/4" />
                  <Bar className="w-1/2" />
                </span>
              ))}
            </div>
            <div className="max-w-md">{children}</div>
          </div>
        ) : (
          <div className="max-w-3xl">
            <div aria-hidden className="mb-5 flex flex-col gap-2.5">
              <Bar className="h-4 w-2/3 bg-[#D5D7E6]" />
              <Bar className="w-1/3" />
              <Bar className="mt-2 w-full" />
              <Bar className="w-11/12" />
              <Bar className="w-4/5" />
            </div>
            {children}
            <div aria-hidden className="mt-5 flex flex-col gap-2.5">
              <Bar className="w-full" />
              <Bar className="w-3/4" />
            </div>
          </div>
        )}
      </div>
    </figure>
  );
}
