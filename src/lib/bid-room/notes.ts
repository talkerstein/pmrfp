/**
 * Notes written on two screens, put together line by line. Nobody is asked
 * to choose between two sets of notes, because either answer would throw
 * away words. A line either screen added or changed is kept, and one that
 * either took out stays out. When both changed the same line, both versions
 * are there, the other screen's first, each with what was written under it.
 * No line is ever cut, or made of two halves.
 */

/** A space at the end of a line is no change: it is there whenever someone stops between two words. */
const bare = (line: string): string => line.trimEnd();

const linesOf = (text: string): string[] => (text ? text.split("\n") : []);

/** Where each line of `before` stands in `after`; -1 for one that is gone or changed. */
function stillThere(before: readonly string[], after: readonly string[]): number[] {
  const [from, to] = [before.map(bare), after.map(bare)];
  const at = from.map(() => -1);
  let head = 0;
  while (head < from.length && head < to.length && from[head] === to[head]) at[head] = head++;
  let tail = 0;
  while (head + tail < from.length && head + tail < to.length && from[from.length - 1 - tail] === to[to.length - 1 - tail]) {
    tail++;
    at[from.length - tail] = to.length - tail;
  }
  // In between: the lines that are in both, in the same order. As much text as possible, so an empty line never counts for more than a written one.
  const [a, b] = [from.slice(head, from.length - tail), to.slice(head, to.length - tail)];
  const most = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) most[i][j] = a[i] === b[j] ? most[i + 1][j + 1] + a[i].length + 1 : Math.max(most[i + 1][j], most[i][j + 1]);
  }
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) at[head + i++] = head + j++;
    else if (most[i + 1][j] >= most[i][j + 1]) i++;
    else j++;
  }
  return at;
}

/** How many letters of a line are still at the front and the back of another. 0 when that is less than half of the shorter one: then it is a different line. */
function kept(line: string, other: string): number {
  const short = Math.min(line.length, other.length);
  let front = 0;
  while (front < short && line[front] === other[front]) front++;
  let back = 0;
  while (front + back < short && line[line.length - 1 - back] === other[other.length - 1 - back]) back++;
  return (front + back) * 2 < short ? 0 : front + back;
}

/** What one screen made of the old lines, and what it wrote between them. */
function changes(old: readonly string[], now: readonly string[]) {
  const at = stillThere(old, now);
  /** What stands in the place of each old line: itself, another version of it, or nothing. */
  const place: string[][] = at.map((n) => (n < 0 ? [] : [now[n]]));
  /** The new lines above each old one; the last entry is what comes under all of them. */
  const above: string[][] = Array.from({ length: old.length + 1 }, () => []);
  let [i, j] = [0, 0];
  const upTo = (oldLine: number, newLine: number) => {
    let fresh = now.slice(j, newLine);
    for (; i < oldLine; i++) {
      const letters = fresh.map((line) => kept(old[i], line));
      const best = Math.max(0, ...letters);
      if (!best) continue;
      const n = letters.indexOf(best);
      above[i].push(...fresh.slice(0, n));
      place[i] = [fresh[n]];
      fresh = fresh.slice(n + 1);
    }
    above[i].push(...fresh);
  };
  at.forEach((newLine, oldLine) => {
    if (newLine < 0) return;
    upTo(oldLine, newLine);
    [i, j] = [oldLine + 1, newLine + 1];
  });
  upTo(old.length, now.length);
  return { left: at.map((n) => n >= 0), place, above };
}

/** The other screen's lines, then the ones from here. What both begin with is there once. */
function both(theirs: readonly string[], mine: readonly string[]): string[] {
  let n = 0;
  while (n < theirs.length && n < mine.length && bare(theirs[n]) === bare(mine[n])) n++;
  return [...mine.slice(0, n), ...theirs.slice(n), ...mine.slice(n)];
}

/** `base` is what both screens started from. */
export function joinNotes(base: string, mine: string, theirs: string): string {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  const old = linesOf(base);
  const [here, there] = [changes(old, linesOf(mine)), changes(old, linesOf(theirs))];
  const out = both(there.above[0], here.above[0]);
  old.forEach((line, k) => {
    const under = k + 1;
    if (!here.left[k] && !there.left[k]) {
      out.push(...both([...there.place[k], ...there.above[under]], [...here.place[k], ...here.above[under]]));
      return;
    }
    const changedThere = here.left[k] && (!there.left[k] || here.place[k][0] === line);
    out.push(...(changedThere ? there : here).place[k], ...both(there.above[under], here.above[under]));
  });
  // They were on an empty line here: they still are, so their next words don't end up behind somebody else's.
  if (!bare(mine.slice(mine.lastIndexOf("\n") + 1)) && out.length && bare(out[out.length - 1])) out.push("");
  return out.join("\n");
}

/** Where the cursor belongs once the notes changed around it: on the same line, or the one in its place, at the same letter. */
export function cursorIn(now: string, was: string, at: number): number {
  const before = was.slice(0, at).split("\n");
  const [old, lines] = [was.split("\n"), now.split("\n")];
  const line = before.length - 1;
  const letter = before[line].length;
  const still = stillThere(old, lines);
  let known = line;
  while (known >= 0 && still[known] < 0) known--;
  const to = Math.min((known < 0 ? -1 : still[known]) + line - known, lines.length - 1);
  const end = lines[to].length;
  return lines.slice(0, to).reduce((n, l) => n + l.length + 1, 0) + (letter < bare(old[line]).length ? Math.min(letter, end) : end);
}
