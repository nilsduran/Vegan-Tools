/**
 * Our own cuisine drawings (24 x 24), for the pins and the filters. Each one has a main
 * colour (.c, .s), an accent (.a) and strokes in the colour behind it (.k*, see glyphs.css).
 * They are looked up by the emoji of utils/cuisine-icon.ts, which decides the cuisine.
 */
const bowl = '<path class="c kk" d="M2.5 12h19c0 3.900-2.200 7-5.300 8.500v1H7.800v-1C4.700 19 2.500 15.900 2.500 12Z"/>';

const GLYPHS = {
  noodles: `<path class="s" d="M6.500 11V6.500M9.700 11V5M12.900 11V6.500M15.500 11l5-8.500M18.800 11l3-6"/>${bowl}`,
  burger: '<path class="c" d="M3 10.300C3 6.300 7 3.800 12 3.800s9 2.500 9 6.500Z"/><rect class="a" x="2" y="11.900" width="20" height="3" rx="1.500"/><path class="c" d="M3 16.500h18v.8a3.200 3.200 0 0 1-3.200 3.200H6.200A3.200 3.200 0 0 1 3 17.300Z"/><path class="k" d="M8 7.300h.01M12 6.300h.01M16 7.300h.01"/>',
  tapas: '<path class="s" d="M21.500 2.500l-19 19"/><ellipse class="a kk" cx="15.300" cy="8.700" rx="5" ry="4" transform="rotate(-45 15.300 8.700)"/><ellipse class="a kk" cx="8.500" cy="15.500" rx="5" ry="4" transform="rotate(-45 8.500 15.500)"/><path class="k" d="M16.500 7.500h.01M9.700 14.300h.01"/>',
  bread: '<g transform="rotate(-45 12 12)"><rect class="c" x="0" y="7.300" width="24" height="9.400" rx="4.700"/><path class="k2" d="M7.500 8.800l-2 4M12.500 8.800l-2 4M17.500 8.800l-2 4"/></g>',
  toast: '<path class="c" d="M6.500 21.500a2 2 0 0 1-2-2v-8.300A4.300 4.300 0 0 1 6.300 3h11.400a4.300 4.300 0 0 1 1.800 8.200v8.300a2 2 0 0 1-2 2Z"/><path class="a kk" d="M12 6.200c1.500 0 2 1.800 2.600 3.600.6 1.700 1.500 2.700 1.500 4.500a4.100 4.100 0 0 1-8.200 0c0-1.800.9-2.800 1.500-4.500.6-1.800 1.100-3.600 2.600-3.600Z"/><path class="k3" d="M12 14.300h.01"/>',
  onigiri: '<path class="c" d="M12 2.800c1.600 0 2.800.8 3.700 2.300l5.500 9.300c1.700 3 .1 6.600-3.500 6.600H6.300c-3.600 0-5.200-3.600-3.500-6.600l5.500-9.300C9.200 3.600 10.400 2.800 12 2.800Z"/><path class="a kk" d="M8.300 13.500h7.400V22H8.300Z"/>',
  fork: '<path class="s" d="M8.300 21.500V12M4.800 2.500V8a3.500 3.500 0 0 0 7 0V2.500M8.300 2.500V9"/><path class="c" d="M19.500 2.200v19.300a1.200 1.200 0 0 1-2.400 0V15h-2.300V8c0-3 1.700-5.400 4.700-5.800Z"/>',
  pizza: '<path class="c" d="M12 22 2.700 6.800C5.300 4.300 8.500 3 12 3s6.700 1.300 9.300 3.800Z"/><path class="k2" d="M4.700 9.300C9 5.900 15 5.900 19.300 9.300"/><path class="k3" d="M9.500 11.800h.01M14.300 12.300h.01M12 16.300h.01"/>',
  taco: '<circle class="a" cx="6.500" cy="9.800" r="3"/><circle class="a" cx="12" cy="7" r="3.300"/><circle class="a" cx="17.500" cy="9.800" r="3"/><path class="c kk" d="M1.800 18.500C1.800 12.800 6.400 9 12 9s10.200 3.800 10.200 9.500c0 .9-.6 1.500-1.500 1.500H3.300c-.9 0-1.500-.6-1.500-1.500Z"/>',
  salad: `<circle class="a" cx="7" cy="9.300" r="3.700"/><circle class="a" cx="16.800" cy="9.300" r="3.700"/><circle class="a kk" cx="12" cy="7" r="4.300"/>${bowl}`,
  icecream: '<path class="c" d="M6 11.500h12L12 23Z"/><path class="a kk" d="M4.800 9.300a7.200 7.200 0 0 1 14.400 0c0 1.500-.9 2.500-2.200 2.500-1.100 0-1.500-.7-2.400-.7-1 0-1.200 2-2.600 2s-1.600-2-2.600-2c-.9 0-1.300.7-2.400.7-1.300 0-2.200-1-2.200-2.500Z"/>',
  wrap: '<g transform="rotate(38 12 12)"><rect class="c" x="6.800" y=".8" width="10.400" height="22.400" rx="5"/><ellipse class="a kk" cx="12" cy="4.600" rx="4" ry="2.800"/><path class="k2" d="M6.500 14l2.750-2.500L12 14l2.750-2.500L17.500 14"/></g>',
  pasta: `<path class="a" d="M4.500 11.500C4.500 7 7.600 4 12 4s7.500 3 7.500 7.500Z"/><path class="k2" d="M8 11.500c0-2.500 1.600-4 4-4s4 1.500 4 4"/>${bowl}`,
  pan: '<rect class="c" x=".5" y="10.500" width="23" height="4" rx="2"/><circle class="c kk" cx="12" cy="12.500" r="8.700"/><circle class="a kk" cx="12" cy="12.500" r="5.800"/><path class="k3" d="M10 11h.01M14.200 11.800h.01M11.300 15h.01"/>',
  curry: `<path class="s" d="M8.200 9.300c-1.800-2.300 1.800-3.700 0-6M12.200 9.300c-1.800-2.300 1.800-3.700 0-6M16.200 9.300c-1.800-2.300 1.800-3.700 0-6"/>${bowl}`,
  beer: '<path class="s" d="M15.500 11.500h2.300a2.200 2.200 0 0 1 2.200 2.200v2.600a2.200 2.200 0 0 1-2.200 2.200h-2.300"/><path class="c" d="M4 9.500h11.800v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path class="a kk" d="M5 10.500a3 3 0 0 1 .3-5.900 4.600 4.600 0 0 1 8.300-.6 3.300 3.300 0 0 1 1.300 6.500Z"/><path class="k2" d="M8.200 13.800v4.200M11.700 13.800v4.200"/>',
  cup: '<path class="s" d="M17 9.500h1.500a3.200 3.200 0 0 1 0 6.400H17M7.500 5.500V3M11.500 5.500V3"/><path class="c" d="M2.500 8h15v7a5.500 5.500 0 0 1-5.500 5.500H8A5.500 5.500 0 0 1 2.500 15Z"/>',
  glass: '<path class="s" d="M12 13v8M7.500 21.500h9"/><path class="c" d="M2.500 3.500h19L12 14.500Z"/><path class="k2" d="M7.300 7h9.400"/><circle class="a kk" cx="17" cy="4.800" r="2.600"/>',
  cake: '<path class="c" d="M4.500 13h15l-1.700 7.200a1.800 1.800 0 0 1-1.800 1.300H8a1.800 1.800 0 0 1-1.800-1.300Z"/><path class="k2" d="M9.500 15.500l.6 3.800M14.500 15.500l-.6 3.800"/><path class="a kk" d="M3 11.800C3 9.700 4.600 8.300 6.500 8.300 6.700 5.200 9 3 12 3s5.300 2.200 5.500 5.300c1.900 0 3.500 1.400 3.500 3.500 0 1.200-.8 2-2 2H5c-1.200 0-2-.8-2-2Z"/>',
} as const;

export type GlyphName = keyof typeof GLYPHS;

/** Main colour and accent. The fork takes the colour of the text. */
const COLOURS: Record<GlyphName, [main: string, accent: string]> = {
  noodles: ["#c8452f", "#c8452f"],
  burger: ["#c77a35", "#4f9e3a"],
  tapas: ["#6b4a2b", "#7da332"],
  bread: ["#c98544", "#c98544"],
  toast: ["#c98544", "#5fa83c"],
  onigiri: ["#b9ab8c", "#24352b"],
  fork: ["currentColor", "currentColor"],
  pizza: ["#e5a52e", "#c8452f"],
  taco: ["#e5a52e", "#4f9e3a"],
  salad: ["#8a5a36", "#4f9e3a"],
  icecream: ["#c98544", "#e58aa0"],
  wrap: ["#c98544", "#4f9e3a"],
  pasta: ["#8a5a36", "#e8b93e"],
  pan: ["#5d6b63", "#e8b93e"],
  curry: ["#c77a35", "#c77a35"],
  beer: ["#e5a52e", "#cfc7ae"],
  cup: ["#8a5a36", "#8a5a36"],
  glass: ["#3f8f86", "#7da332"],
  cake: ["#c98544", "#e58aa0"],
};

const BY_EMOJI: Record<string, GlyphName> = {
  "🌮": "taco", "🍕": "pizza", "🍔": "burger", "🍣": "onigiri", "🍙": "onigiri", "🍜": "noodles",
  "🥟": "noodles", "🥙": "wrap", "🧆": "wrap", "🥪": "toast", "🥖": "bread", "🥐": "cake", "🍦": "icecream",
  "☕": "cup", "🥘": "pan", "🍛": "curry", "🍝": "pasta", "🫒": "tapas", "🍢": "tapas", "🔥": "fork", "🥗": "salad",
  "🍺": "beer", "🍸": "glass", "🍴": "fork",
};

export function glyphForEmoji(emoji: string): GlyphName | undefined {
  return BY_EMOJI[emoji];
}

export function glyphParts(name: GlyphName) {
  const [color, accent] = COLOURS[name];
  return { markup: GLYPHS[name], color, accent };
}

/** For the pins, which Leaflet takes as HTML. */
export function glyphSvg(name: GlyphName, size: number): string {
  const { markup, color, accent } = glyphParts(name);
  return `<svg class="glyph" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="color:${color};--glyph-accent:${accent}">${markup}</svg>`;
}
