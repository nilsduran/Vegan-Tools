import type { SVGProps } from "react";
import { glyphMarkup, type GlyphName } from "../utils/cuisine-glyph";

export function CuisineGlyph({
  name,
  size = 22,
  ...props
}: { name: GlyphName; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg
      className="glyph"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      // The drawings are constants of utils/cuisine-glyph.ts.
      dangerouslySetInnerHTML={{ __html: glyphMarkup(name) }}
      {...props}
    />
  );
}
