import { describe, expect, it } from "vitest";
import { deadlineTone } from "@/lib/platform/deadline";
import { NAV_ICON_PATH, PLATFORM_NAV, PLATFORM_TABS, roleKind } from "@/lib/platform/nav";
import { platformAccess, platformPreviewEnabled } from "@/lib/platform/preview";
import platform from "@/i18n/messages/platform";

describe("platform redesign foundation", () => {
  it("is an open preview unless the off switch is set to exactly 'disabled'", () => {
    expect(platformPreviewEnabled({})).toBe(true);
    expect(platformPreviewEnabled({ PMRFP_PLATFORM_PREVIEW: "enabled" })).toBe(true);
    expect(platformPreviewEnabled({ PMRFP_PLATFORM_PREVIEW: "off" })).toBe(true);
    expect(platformPreviewEnabled({ PMRFP_PLATFORM_PREVIEW: "disabled" })).toBe(false);
  });

  it("with the off switch set, lets only signed-in admins in", () => {
    const off = { PMRFP_PLATFORM_PREVIEW: "disabled" };
    expect(platformAccess(null, off)).toBe("hidden");
    expect(platformAccess("trade", off)).toBe("hidden");
    expect(platformAccess("property_manager", off)).toBe("hidden");
    expect(platformAccess("admin", off)).toBe("admin");
    expect(platformAccess("super_admin", off)).toBe("admin");
    // Default: open to everyone, and an admin gets no special banner.
    expect(platformAccess(null, {})).toBe("open");
    expect(platformAccess("admin", {})).toBe("open");
  });

  it("colours the deadline tile from the days left: red at 2 or less, amber at 7 or less", () => {
    expect(deadlineTone(0)).toBe("now");
    expect(deadlineTone(2)).toBe("now");
    expect(deadlineTone(3)).toBe("soon");
    expect(deadlineTone(7)).toBe("soon");
    expect(deadlineTone(8)).toBe("later");
    expect(deadlineTone(null)).toBe("later");
  });

  it("puts each account type on the right side of the platform", () => {
    expect(roleKind("trade")).toBe("work");
    expect(roleKind("supplier")).toBe("work");
    expect(roleKind("visitor")).toBe("work");
    expect(roleKind(null)).toBe("work");
    expect(roleKind("property_manager")).toBe("hire");
    expect(roleKind("public_buyer")).toBe("hire");
    expect(roleKind("real_estate_agent")).toBe("intel");
  });

  it("keeps the design's menu order and gives every item a label and an icon in each language", () => {
    expect(PLATFORM_NAV.work.map((n) => n.key)).toEqual(["discover", "findWork", "saved", "winners", "directory", "jobs", "forum", "tools", "company"]);
    expect(PLATFORM_NAV.hire.map((n) => n.key)).toEqual(["discover", "postJob", "findContractors", "myJobs", "savedVendors", "vendorTools", "forum", "company"]);
    expect(PLATFORM_NAV.intel.map((n) => n.key)).toEqual(["discover", "winners", "openTenders", "companies", "reports", "savedSearches", "forum"]);
    for (const lang of ["en", "fr", "es"] as const) {
      for (const n of Object.values(PLATFORM_NAV).flat()) {
        expect(platform[lang].nav[n.key], `${lang} nav.${n.key}`).toBeTruthy();
        expect(NAV_ICON_PATH[n.icon]).toBeTruthy();
        expect(n.href.startsWith("/")).toBe(true);
      }
      for (const n of PLATFORM_TABS) {
        expect((platform[lang].tabs as Record<string, string>)[n.key], `${lang} tabs.${n.key}`).toBeTruthy();
      }
    }
    expect(PLATFORM_TABS).toHaveLength(5);
  });
});
