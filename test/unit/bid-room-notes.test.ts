import { describe, expect, it } from "vitest";
import { cursorIn, joinNotes } from "@/lib/bid-room/notes";

/**
 * A member's notes, written at the office and on the roof at the same time.
 * What either of them wrote must still be there, under the line it was
 * written under, and what one of them took out must not come back.
 */
describe("notes from two screens", () => {
  it.each([
    // What it was · here · on the other screen · together
    ["a new line on each", "Roof", "Roof\nMine", "Roof\nTheirs", "Roof\nTheirs\nMine"],
    ["both from nothing", "", "Mine", "Theirs", "Theirs\nMine"],
    ["a line carried on here, a new line there", "Ace: $500", "Ace: $5000, no tax", "Ace: $500\nCall Bob", "Ace: $5000, no tax\nCall Bob"],
    ["a new line here, a line carried on there", "Ace: $500", "Ace: $500\nCall Bob", "Ace: $5000", "Ace: $5000\nCall Bob"],
    ["each another line", "Ace: $500\nBob: $700", "Ace: $550\nBob: $700", "Ace: $500\nBob: $750", "Ace: $550\nBob: $750"],
    ["details there, under a line carried on here", "Bob: $700\nAce: $500", "Bob: $700\nAce: $500, call back", "Bob: $700\nAce: $500\n  - not licensed\n  - 3 weeks", "Bob: $700\nAce: $500, call back\n  - not licensed\n  - 3 weeks"],
    ["the same, with a line put in above it", "Ace: $500", "Roof leaks\nAce: $500, call back", "Ace: $500\n- not licensed", "Roof leaks\nAce: $500, call back\n- not licensed"],
    ["the same, with a line above it that looks like it", "Call Bob", "Call Ace\nCall Bob, he is back", "Call Bob\n- away", "Call Ace\nCall Bob, he is back\n- away"],
    ["one line carried on by both, each with its details", "Ace: $5", "Ace: $55\n- friendly", "Ace: $50\n- not licensed", "Ace: $50\n- not licensed\nAce: $55\n- friendly"],
    ["one line rewritten here, carried on there", "Called.", "Rewritten", "Called. No answer.", "Called. No answer.\nRewritten"],
    ["the same detail under two different lines", "", "Ace\n- 3 weeks", "Bob\n- 3 weeks", "Bob\n- 3 weeks\nAce\n- 3 weeks"],
    ["a line taken out here, a new one there", "Roof\nOld\nAce", "Roof\nAce", "Roof\nOld\nAce\nBob", "Roof\nAce\nBob"],
    ["a line taken out there, a new one here", "Roof\nOld\nAce", "Roof\nOld\nAce\nBob", "Roof\nAce", "Roof\nAce\nBob"],
    ["a line taken out here, carried on there", "Roof\nAce", "Roof", "Roof\nAce: $500", "Roof\nAce: $500"],
    ["everything wiped here, a new line there", "Roof\nAce", "", "Roof\nAce\nBob", "Bob\n"],
    ["everything wiped there, a new line here", "Roof\nAce", "Roof\nAce\nBob", "", "Bob"],
    ["both on the same empty line", "Roof\n", "Roof\nMine", "Roof\nTheirs", "Roof\nTheirs\nMine"],
    ["a line just begun here", "Roof", "Roof\n", "Roof\nTheirs", "Roof\nTheirs\n"],
    ["on an empty line here that was filled there", "Roof\n", "Roof!\n", "Roof\nTheirs", "Roof!\nTheirs\n"],
    ["only a space there", "Ace", "Ace: $500", "Ace ", "Ace: $500"],
    ["between two words here", "Ace", "Ace ", "Ace\nBob", "Ace \nBob"],
    ["a space and an empty line kept as they were", "Roof", "Roof\nMine", "Roof\nCall Ace \n", "Roof\nCall Ace \n\nMine"],
    ["the same line on both", "Roof", "Roof\nBob", "Roof\nBob", "Roof\nBob"],
    ["the same line on both, then more here", "Roof", "Roof\nBob\nMine", "Roof\nBob", "Roof\nBob\nMine"],
    ["the same line on both, then more on each", "Roof", "Roof\nBob \nMine", "Roof\nBob\nTheirs", "Roof\nBob \nTheirs\nMine"],
    ["nothing changed here", "Roof", "Roof", "Roof\nTheirs", "Roof\nTheirs"],
    ["nothing changed there", "Roof", "Roof\nMine", "Roof", "Roof\nMine"],
  ])("%s", (_, was, mine, theirs, together) => {
    expect(joinNotes(was, mine, theirs)).toBe(together);
  });

  it("whatever both do to them: nothing is lost, cut, doubled or out of order, and what one took out stays out", () => {
    // The same made-up notes on every run. Every line is a different one.
    let seed = 7;
    const n = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    let word = 0;
    const fresh = () => (n(5) ? `${["", "- "][n(2)]}w${++word}.${["", " "][n(2)]}` : "");
    const edit = (lines: string[]) => {
      const now = [...lines];
      for (let k = n(5); k > 0; k--) {
        const at = n(now.length + 1);
        const what = n(5);
        if (what === 0) now.push(fresh());
        else if (what < 3) now.splice(at, 0, fresh());
        else if (at < now.length && now[at] && what === 3) now[at] = `${now[at].trimEnd()} w${++word}.`;
        else now.splice(at, 1);
      }
      return now;
    };
    const text = (lines: string[]) => lines.map((l) => l.trimEnd()).filter(Boolean);
    let joined = 0;
    for (let i = 0; i < 5_000; i++) {
      const was = Array.from({ length: n(6) }, fresh);
      const [mine, theirs] = [edit(was), edit(was)];
      const whole = joinNotes(was.join("\n"), mine.join("\n"), theirs.join("\n"));
      const say = JSON.stringify([was, mine, theirs, whole]);
      const [w, m, t, got] = [was, mine, theirs, whole.split("\n")].map(text);
      if (String(m) !== String(w) && String(t) !== String(w)) joined++;
      expect(got.filter((l) => !m.includes(l) && !t.includes(l)), `nobody wrote it: ${say}`).toEqual([]);
      expect([...m, ...t].filter((l) => !w.includes(l) && !got.includes(l)), `lost: ${say}`).toEqual([]);
      expect(w.filter((l) => got.includes(l) !== (m.includes(l) && t.includes(l))), `taken out, or not: ${say}`).toEqual([]);
      expect(new Set(got).size, `doubled: ${say}`).toBe(got.length);
      for (const side of [m, t]) expect(got.filter((l) => side.includes(l)), `out of order: ${say}`).toEqual(side.filter((l) => got.includes(l)));
      // The cursor, on every line in turn: on the same letter of the same line.
      const here = mine.join("\n");
      let start = 0;
      for (const l of mine) {
        const at = cursorIn(whole, here, start + Math.min(1, l.length));
        const line = whole.slice(whole.lastIndexOf("\n", at - 1) + 1).split("\n")[0];
        if (l.trim() && got.includes(l.trimEnd())) expect([line.trimEnd(), whole.slice(0, at).split("\n").at(-1)], `cursor: ${say}`).toEqual([l.trimEnd(), l.slice(0, 1)]);
        expect(at).toBeLessThanOrEqual(whole.length);
        start += l.length + 1;
      }
    }
    expect(joined).toBeGreaterThan(2_000);
  });
});

describe("the cursor, when the notes change around it", () => {
  it.each([
    ["new lines under theirs", "Roof\nAce|", "Roof\nAce|\nBob"],
    ["new lines above", "Roof\nAce|", "Bob\nRoof\nAce|"],
    ["in the middle of a word", "Roof\nA|ce", "Bob\nRoof\nA|ce\nCall"],
    ["at the very beginning", "|Roof", "Bob\n|Roof"],
    ["on an empty line", "Roof\n|", "Roof\nBob\n|"],
    ["after a space", "Ace |", "Ace |\nBob"],
    ["after a space that is gone", "Ace |", "Ace|\nBob"],
    ["at the end of a line that was carried on", "Roof\nAce|\nBob", "Roof\nAce: $500|\nBob"],
    ["in the middle of a line that was cut back", "Roof\nAce: $5|00\nBob", "Roof\nAce|\nBob"],
    ["on a line that is gone", "Roof\nAce|\nBob", "Roof\nBob|"],
    ["everything is gone", "Roof|", "|"],
    ["from nothing", "|", "Roof|"],
  ])("%s", (_, here, together) => {
    const at = cursorIn(together.replace("|", ""), here.replace("|", ""), here.indexOf("|"));
    expect(`${together.replace("|", "").slice(0, at)}|${together.replace("|", "").slice(at)}`).toBe(together);
  });
});
