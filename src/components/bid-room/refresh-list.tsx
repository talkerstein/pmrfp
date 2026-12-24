"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { takeListIsOld } from "@/lib/bid-room/saver";

/**
 * On "My bids": the browser's Back button redraws the list as it was before
 * the member worked in a Bid Room. When a room was saved since, ask for the
 * list again, once.
 */
export function RefreshAfterRoom() {
  const router = useRouter();
  useEffect(() => {
    if (takeListIsOld()) router.refresh();
  }, [router]);
  return null;
}
