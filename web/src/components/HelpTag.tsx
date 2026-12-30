"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HelpCircle, X } from "lucide-react";

export type HelpTermKey =
  | "RM"
  | "FG"
  | "JC"
  | "BAL"
  | "PROD"
  | "PO"
  | "PP"
  | "GRN"
  | "BF"
  | "GSM"
  | "BDL"
  | "MIN"
  | "QTY";

export interface HelpTermInfo {
  tag: string;
  title: string;
  meaning: string;
  ownerOnly?: boolean;
}

export const HELP_TERMS: Record<HelpTermKey, HelpTermInfo> = {
  RM: {
    tag: "RM",
    title: "Raw Material",
    meaning:
      "Unprocessed materials like Kraft paper reels, stitching wire, gum powder, and ink used to manufacture corrugated boxes.",
  },
  FG: {
    tag: "FG",
    title: "Finished Goods",
    meaning:
      "Completed corrugated boxes sitting ready in store stock for customer dispatch.",
  },
  JC: {
    tag: "JC",
    title: "Job Card",
    meaning:
      "A factory production order (like JC-2) that tracks making one batch of boxes across the 7 machines.",
  },
  BAL: {
    tag: "BAL",
    title: "Balance Remaining",
    meaning:
      "Pieces still left to be dispatched for an order line (Ordered minus Sent).",
  },
  PROD: {
    tag: "PROD",
    title: "In Production",
    meaning:
      "Pieces currently queued or running on active job cards on the shop floor.",
  },
  GRN: {
    tag: "GRN",
    title: "Goods Receipt Note",
    meaning:
      "Store check-in record created when supplier material physically arrives at the factory gate.",
  },
  BF: {
    tag: "BF",
    title: "Bursting Factor",
    meaning:
      "Strength grade of Kraft paper. Higher BF (like 20 BF) means stronger carton board.",
  },
  GSM: {
    tag: "GSM",
    title: "Grams per Sq. Meter",
    meaning:
      "Thickness / weight of Kraft paper per square meter (e.g. 120, 150, 180, or 200 GSM).",
  },
  BDL: {
    tag: "BDL",
    title: "Bundle Size",
    meaning:
      "Number of folded boxes strapped together in one standard bundle (e.g. 50 pcs per bundle).",
  },
  MIN: {
    tag: "MIN",
    title: "Minimum Stock Threshold",
    meaning:
      "Alert limit — if stock drops below this level (reels, kg, pcs, or units), a low-stock alert triggers automatically.",
  },
  QTY: {
    tag: "QTY",
    title: "Quantity (Pieces)",
    meaning: "Total count of individual corrugated boxes.",
  },
  PO: {
    tag: "PO",
    title: "Customer Purchase Order",
    meaning:
      "Official order received from a customer specifying box items, quantities, and delivery plant.",
    ownerOnly: true,
  },
  PP: {
    tag: "PO",
    title: "Supplier Purchase Order",
    meaning:
      "Order (like PCI/RMO/26-27/047) placed by Pasupati Corrugated Industry with a paper mill or consumable supplier.",
    ownerOnly: true,
  },
};

export function HelpTag({
  term,
  label,
  className = "",
}: {
  term: HelpTermKey;
  label?: string;
  className?: string;
}) {
  const info = HELP_TERMS[term];
  const triggerRef = useRef<HTMLSpanElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    arrowLeft: number;
    placement: "above" | "below";
  } | null>(null);

  const computePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const popW = Math.min(256, vw - 24);
    const center = rect.left + rect.width / 2;
    const left = Math.max(12, Math.min(vw - popW - 12, center - popW / 2));
    const arrowLeft = Math.max(16, Math.min(popW - 16, center - left));
    const placement: "above" | "below" = rect.top > 150 ? "above" : "below";
    const top = placement === "above" ? rect.top - 10 : rect.bottom + 10;
    setPos({ top, left, arrowLeft, placement });
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        popupRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const toggle = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!open) {
      computePos();
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  return (
    <>
      <span
        ref={triggerRef}
        role="button"
        tabIndex={0}
        aria-label={`What does ${info.tag} mean?`}
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") toggle(e);
        }}
        className={`inline-flex cursor-pointer select-none items-center gap-0.5 rounded-md decoration-dotted underline-offset-2 hover:text-teal-700 focus:outline-none ${className}`}
      >
        <span className="underline decoration-stone-300 decoration-dotted underline-offset-2">
          {label ?? info.tag}
        </span>
        <span
          aria-hidden
          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-stone-300 bg-stone-100 text-[9px] font-bold leading-none text-stone-600"
        >
          ?
        </span>
      </span>

      {open && pos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popupRef}
              role="tooltip"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              style={{
                position: "fixed",
                left: `${pos.left}px`,
                top: `${pos.top}px`,
                transform:
                  pos.placement === "above" ? "translateY(-100%)" : "translateY(0)",
                width: "min(256px, calc(100vw - 24px))",
              }}
              className="z-50 rounded-[20px] border border-teal-200 bg-white px-3.5 py-2.5 text-left shadow-[0_12px_32px_-8px_rgba(15,23,42,0.28)] ring-1 ring-teal-500/10"
            >
              <span
                aria-hidden
                style={{ left: `${pos.arrowLeft - 6}px` }}
                className={`absolute h-3 w-3 rotate-45 border-teal-200 bg-white ${
                  pos.placement === "above"
                    ? "-bottom-[7px] border-b border-r"
                    : "-top-[7px] border-l border-t"
                }`}
              />
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold tracking-wide text-teal-800 border border-teal-200">
                    {info.tag}
                  </span>
                  <span className="text-xs font-bold text-stone-900">
                    {info.title}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Close help"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                  }}
                  className="rounded-full p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                {info.meaning}
              </p>
            </div>,
            document.body
          )
        : null}
    </>
  );
}

export function HeaderHelpButton({ isOwner }: { isOwner: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const terms = Object.values(HELP_TERMS).filter((t) => isOwner || !t.ownerOnly);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Tag help guide"
        aria-expanded={open}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
          open
            ? "border-teal-300 bg-teal-50 text-teal-800"
            : "border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
        }`}
      >
        <HelpCircle className="h-4 w-4" />
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-start justify-center bg-stone-900/25 px-3 pt-16 backdrop-blur-[1px]"
              onClick={() => setOpen(false)}
            >
              <div
                role="dialog"
                aria-label="Short tags & glossary guide"
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[390px] rounded-[24px] border border-teal-200 bg-white p-4 shadow-[0_18px_40px_-10px_rgba(15,23,42,0.3)] ring-1 ring-teal-500/10"
              >
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-stone-100">
                  <div>
                    <h2 className="text-sm font-bold text-stone-900">
                      Quick Tag Guide
                    </h2>
                    <p className="text-[11px] text-stone-500">
                      Tap any tag with a <span className="font-bold">?</span> icon
                      anywhere in the app for a quick pop-up.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close guide"
                    onClick={() => setOpen(false)}
                    className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-2.5 max-h-[65dvh] space-y-2 overflow-y-auto pr-0.5">
                  {terms.map((t) => (
                    <div
                      key={t.tag}
                      className="rounded-2xl border border-stone-100 bg-stone-50/70 px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                          {t.tag}
                        </span>
                        <span className="text-xs font-bold text-stone-900">
                          {t.title}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-snug text-stone-600">
                        {t.meaning}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
