"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { onRoomSaved, takeListIsOld } from "@/lib/bid-room/saver";

/**
 * On "My bids": the browser's Back button redraws the list as it was before
 * the member worked in a Bid Room. When a room was saved since, ask for the
 * list again. The last save can also land after the list is on the screen.
 */
export function RefreshAfterRoom() {
  const router = useRouter();
  useEffect(() => {
    const look = () => {
      if (takeListIsOld()) router.refresh();
    };
    look();
    return onRoomSaved(look);
  }, [router]);
  return null;
}
