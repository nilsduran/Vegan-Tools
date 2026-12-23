/**
 * @file html-scan.ts
 * @description Linear-time helpers for HTML downloaded from anywhere. A lazy regex
 * such as `<script[\s\S]*?</script>` rescans the rest of the page for every opening
 * tag, so a hostile page could freeze the whole server.
 */

export interface HtmlElement {
  tag: string;
  openTag: string;
  content: string;
  start: number;
  end: number;
}

/** Lower-cases ASCII only, so positions match the original string. */
const lowerAscii = (value: string) => value.replace(/[A-Z]+/g, (upper) => upper.toLowerCase());

/** Every closed `<tag>…</tag>` of the given names, in order and without overlaps. */
export function htmlElements(html: string, tags: string[]): HtmlElement[] {
  const lower = lowerAscii(html);
  const open = new RegExp(`<(${tags.join("|")})\\b[^<>]*>`, "gi");
  const neverClosed = new Set<string>();
  const elements: HtmlElement[] = [];
  let match: RegExpExecArray | null;
  while ((match = open.exec(html))) {
    const tag = match[1]!.toLowerCase();
    if (neverClosed.has(tag)) continue;
    const contentStart = match.index + match[0].length;
    const close = lower.indexOf(`</${tag}>`, contentStart);
    if (close < 0) {
      neverClosed.add(tag);
      continue;
    }
    const end = close + tag.length + 3;
    elements.push({ tag, openTag: match[0], content: html.slice(contentStart, close), start: match.index, end });
    open.lastIndex = end;
  }
  return elements;
}

export function removeElements(html: string, tags: string[]): string {
  let text = "";
  let from = 0;
  for (const element of htmlElements(html, tags)) {
    text += `${html.slice(from, element.start)} `;
    from = element.end;
  }
  return text + html.slice(from);
}

/** The value of a quoted attribute of one opening tag. */
export function attribute(openTag: string, name: string): string | undefined {
  const match = openTag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return match ? (match[1] ?? match[2]) : undefined;
}

/** Every opening tag of the given names (or of any name). */
export function openTags(html: string, tags?: string[]): string[] {
  const name = tags ? `(?:${tags.join("|")})\\b` : "[a-z]";
  return html.match(new RegExp(`<${name}[^<>]*>`, "gi")) ?? [];
}
