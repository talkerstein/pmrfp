"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * A sheet at the end of <body>, visible only when printing: the print rule
 * hides everything else on the page. Render it in the browser only (it needs
 * document.body). It sits outside the page's masked blocks, so it carries its
 * own data-clarity-mask: Clarity records hidden text too, and these hold prices.
 */
export function PrintRoot({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="board-print-root" data-clarity-mask="True">
      <style>{`
        .board-print-root { display: none; }
        @media print {
          @page { size: letter; margin: 0.55in; }
          body > *:not(.board-print-root) { display: none !important; }
          .board-print-root { display: block !important; }
        }
      `}</style>
      {children}
    </div>,
    document.body,
  );
}
