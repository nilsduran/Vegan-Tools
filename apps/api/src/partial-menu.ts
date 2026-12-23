/**
 * @file partial-menu.ts
 * @description The dishes already complete in a menu answer that is still being written.
 */

/** sections > section > items: an object that closes at this depth is a whole dish. */
const DISH_DEPTH = "{[{[";

/**
 * Cuts half-written JSON after its last whole dish and closes it. Undefined while there is
 * no dish yet. A dish cut in half is never returned: its verdict could be missing.
 */
export function wholeDishes(text: string): Record<string, unknown> | undefined {
  const start = text.indexOf("{");
  if (start < 0) return undefined;
  let open = "";
  let inString = false;
  let end = -1;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (char === "\\") index += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "{" || char === "[") {
      open += char;
    } else if (char === "}" || char === "]") {
      open = open.slice(0, -1);
      if (char === "}" && open === DISH_DEPTH) end = index + 1;
    }
  }
  if (end < 0) return undefined;
  try {
    return JSON.parse(`${text.slice(start, end)}]}]}`) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}
