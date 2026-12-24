import type { CSSProperties, SVGProps } from "react";
import { glyphForEmoji, glyphParts, type GlyphName } from "../utils/cuisine-glyph";

/** A cuisine drawing by its name, or by the emoji the app uses for that cuisine. */
export function CuisineGlyph({
  name,
  emoji,
  size = 22,
  ...props
}: { name?: GlyphName; emoji?: string; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  const glyph = name ?? glyphForEmoji(emoji ?? "") ?? "fork";
  const { markup, color, accent } = glyphParts(glyph);
  return (
    <svg
      className="glyph"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ color, "--glyph-accent": accent } as CSSProperties}
      // The drawings are constants of utils/cuisine-glyph.ts.
      dangerouslySetInnerHTML={{ __html: markup }}
      {...props}
    />
  );
}
