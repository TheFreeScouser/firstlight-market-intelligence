"use client";

import { useEffect } from "react";

export function PrintButton() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, []);
  return (
    <button className="rounded bg-[#18140d] px-3 py-1 text-[#fbfaf7]" onClick={() => window.print()}>
      Print / Save as PDF
    </button>
  );
}
