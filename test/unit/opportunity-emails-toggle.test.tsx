// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/** The Settings box for emails about work: after a save, the page kept for the browser's Back button is thrown away. */
const h = vi.hoisted(() => ({ refresh: vi.fn(), save: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("@/lib/dashboard/opportunity-emails-actions", () => ({ setOpportunityEmailsAction: h.save }));

import { OpportunityEmailsToggle } from "@/components/dashboard/opportunity-emails-toggle";

const box = () => screen.getByRole<HTMLInputElement>("checkbox");
const untick = async () => {
  render(<OpportunityEmailsToggle on label="New RFPs" saved="Saved" failed="Failed" />);
  await act(async () => { fireEvent.click(box()); });
};

beforeEach(() => { h.refresh.mockReset(); h.save.mockReset(); });
afterEach(cleanup);

describe("OpportunityEmailsToggle", () => {
  it("a saved choice refreshes the page data, and the box and its message stay", async () => {
    h.save.mockResolvedValue({ ok: true });
    await untick();
    expect(h.save).toHaveBeenCalledWith(false);
    expect(h.refresh).toHaveBeenCalledTimes(1);
    expect(box().checked).toBe(false);
    expect(screen.getByRole("status").textContent).toBe("Saved");
  });

  it.each([["refused", () => Promise.resolve({ ok: false })], ["lost", () => Promise.reject(new Error("offline"))]])("a %s save goes back to the old choice and refreshes nothing", async (_how, answer) => {
    h.save.mockImplementation(answer);
    await untick();
    expect(h.refresh).not.toHaveBeenCalled();
    expect(box().checked).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("Failed");
  });
});
