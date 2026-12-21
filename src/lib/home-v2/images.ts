/** Story pictures that also exist in a smaller size for phones, as `<name>-m.webp`. */
const WITH_PHONE = new Set(["hero", "leak", "property", "crew", "yard", "membrane", "repaired", "dusk", "city"]);

/** The phone version of a story picture, or null when it has none (members' photos, icons). */
export function phoneOf(src: string): string | null {
  const name = src.match(/^\/images\/home-v2\/([a-z]+)\.webp$/)?.[1];
  return name && WITH_PHONE.has(name) ? `/images/home-v2/${name}-m.webp` : null;
}
