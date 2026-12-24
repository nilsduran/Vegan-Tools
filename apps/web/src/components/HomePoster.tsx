/**
 * @file HomePoster.tsx
 * @description The three things the app does, on one green poster. Each one is drawn as the
 * thing itself: a carton, a menu and a map. On a phone the scanner comes first and is the
 * largest; on a desktop, finding restaurants.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../i18n";
import type { GlyphName } from "../utils/cuisine-glyph";
import { CuisineGlyph } from "./CuisineGlyph";

const GREEN = "#12694a";
const LIME = "#c4ee5e";
const INK = "#16241c";
const DROP =
  "M25 1.5C12 1.5 1.500 12 1.500 25c0 15 12 25.500 20.200 38.500 1.600 2.500 5 2.500 6.600 0C36.500 50.500 48.500 40 48.500 25 48.500 12 38 1.500 25 1.500Z";

const BARS = [2, 1, 1, 2, 3, 1, 1, 1, 2, 2, 1, 3, 1, 2, 1, 1, 3, 1, 1, 2, 2, 1, 1, 1, 3, 2, 1, 1, 2, 1, 1, 3, 1, 1, 2, 1, 2, 2, 1, 1, 3, 1, 1, 2, 1, 1, 2];

/** Bars of a barcode 56 wide, with longer guards at both ends. */
const BARCODE = (() => {
  const unit = 56 / BARS.reduce((sum, bar) => sum + bar, 0);
  let x = 17;
  let path = "";
  BARS.forEach((bar, index) => {
    const height = index < 4 || index > 42 ? 38 : 31;
    if (index % 2 === 0) path += `M${x.toFixed(2)} 94h${(bar * unit).toFixed(2)}v${height}h-${(bar * unit).toFixed(2)}Z`;
    x += bar * unit;
  });
  return path;
})();

function Carton({ transform, label }: { transform: string; label: string }) {
  return (
    <g transform={transform}>
      <path d="M0 24 26 8H116L90 24Z" fill="#fffdf4" />
      <path d="M90 24 116 8V164L90 184Z" fill="#dccfa6" />
      <path d="M0 24H90V184H0Z" fill="#fbf4dc" />
      <path d="M0 24H90V70C66 82 30 60 0 76Z" fill={LIME} />
      <path d="M90 24 116 8V56L90 70Z" fill="#a5cf43" />
      <ellipse cx="60" cy="13" rx="13" ry="4.500" fill={GREEN} />
      <path d="M47 5v8a13 4.500 0 0 0 26 0V5Z" fill={GREEN} />
      <ellipse cx="60" cy="5" rx="13" ry="4.500" fill="#2f7a59" />
      <text x="45" y="54" textAnchor="middle" fontSize="22" className="poster-head" fill={GREEN}>{label}</text>
      <g transform="matrix(1 -.6 0 1 0 0) translate(103 146) scale(.8)" fill="#e0a526">
        <path d="M0 34C1 20 0 10 0 0" stroke="#b9800f" strokeWidth="2" fill="none" />
        {[6, 12, 18, 24].map((y) => (
          <g key={y}>
            <ellipse cx="-5" cy={y} rx="3" ry="5.500" transform={`rotate(-38 -5 ${y})`} />
            <ellipse cx="5" cy={y} rx="3" ry="5.500" transform={`rotate(38 5 ${y})`} />
          </g>
        ))}
        <ellipse cx="0" cy="-2" rx="3" ry="6" />
      </g>
      <rect x="11" y="88" width="68" height="50" rx="3" fill="#fff" />
      <path d={BARCODE} fill={INK} />
      <path d="M5 94V82H17M73 82H85V94M85 132V144H73M17 144H5V132" fill="none" stroke={GREEN} strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function VeganTag({ transform, label }: { transform: string; label: string }) {
  return (
    <g transform={transform}>
      <rect width="84" height="35" rx="8" fill={LIME} stroke={GREEN} strokeWidth="2.500" />
      <path transform="translate(9 7) scale(.9)" d="M11 20A7 7 0 0 1 9.800 6.100C15.500 5 17 4.480 19 2c1 2 2 4.180 2 8 0 5.500-4.780 10-10 10ZM2 21c0-3 1.850-5.360 5.080-6" fill="none" stroke={GREEN} strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" />
      <text x="36" y="24.500" fontSize="20" className="poster-head" fill={GREEN}>{label}</text>
    </g>
  );
}

const DISHES: Array<[ca: string, en: string, price: string, vegan: boolean]> = [
  ["Hummus", "Hummus", "7,50", true],
  ["Canelons", "Cannelloni", "12,90", false],
  ["Curri", "Curry", "11,50", true],
  ["Falafel", "Falafel", "9,00", true],
  ["Formatges", "Cheeses", "8,00", false],
];

/** A menu with the vegan dishes marked. */
function MenuSheet({ x, y, width, tilt, title, catalan }: { x: number; y: number; width: number; tilt: number; title: string; catalan: boolean }) {
  const row = 24;
  const height = 60 + DISHES.length * row;
  return (
    <g transform={`rotate(${tilt} ${x + width / 2} ${y + height / 2})`}>
      <rect x={x} y={y} width={width} height={height} rx="3" fill="#fff" />
      <text x={x + width / 2} y={y + 23} textAnchor="middle" fontSize="17" className="poster-head" fill={GREEN}>{title}</text>
      {DISHES.map(([ca, en, price, vegan], index) => {
        const middle = y + 30 + (index + 0.5) * row;
        return (
          <g key={en} fill={vegan ? INK : "#66736b"} fontSize="13" fontWeight="600">
            {vegan && (
              <path d={`M${x + 5} ${middle - 8}L${x + width - 7} ${middle - 9}L${x + width - 5} ${middle + 8}L${x + 7} ${middle + 9}Z`} fill={LIME} />
            )}
            <text x={x + 11} y={middle + 4.5}>{catalan ? ca : en}</text>
            <text x={x + width - 11} y={middle + 4.5} textAnchor="end">{price}</text>
          </g>
        );
      })}
    </g>
  );
}

function Streets({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  let lines = "";
  for (let k = -width; k < width * 2; k += 24) lines += `M${k} ${-height}V${height * 2.5}M${-width} ${k}H${width * 2}`;
  return (
    <svg x={x} y={y} width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill="#dfe5d6" />
      <path d={lines} transform={`rotate(-24 ${width / 2} ${height / 2})`} stroke="#fff" strokeWidth="4" fill="none" />
      <path d={`M-10 ${height * 0.82}L${width + 10} ${height * 0.2}`} stroke="#f3dc8c" strokeWidth="9" />
    </svg>
  );
}

function PosterPin({ glyph, x, y, scale, featured }: { glyph: GlyphName; x: number; y: number; scale: number; featured?: boolean }) {
  return (
    <g transform={`translate(${x - 25 * scale} ${y - 65 * scale}) scale(${scale})`}>
      {featured && <path d={DROP} fill="none" stroke="#7a5200" strokeWidth="7.600" />}
      <path d={DROP} fill={GREEN} stroke={featured ? "#eebc34" : "#fff"} strokeWidth="6" paintOrder="stroke" />
      <circle cx="25" cy="24.500" r="17" fill="#fff" />
      <CuisineGlyph name={glyph} size={25} x={12.5} y={12} />
    </g>
  );
}

function Art({ box, children, className }: { box: string; children: ReactNode; className?: string }) {
  return (
    <svg className={`poster-art ${className ?? ""}`} viewBox={box} preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      {children}
    </svg>
  );
}

export function HomePoster({ mapLink }: { mapLink: string }) {
  const catalan = useLanguage() === "ca";
  const text = (ca: string, en: string) => (catalan ? ca : en);
  const oat = text("Civada", "Oat");
  const vegan = text("Vegà", "Vegan");
  const menu = text("Carta", "Menu");
  return (
    <nav className="poster" aria-label={text("Què vols fer?", "What do you want to do?")}>
      <Link to="/scanner" className="poster-scan">
        <span>{text("Escanejar producte", "Scan a product")}</span>
        <Art box="0 0 176 190" className="poster-phone">
          <Carton transform="translate(25 16) scale(1.1) rotate(7 50 90)" label={oat} />
          <VeganTag transform="translate(78 136) rotate(-5) scale(1.020)" label={vegan} />
        </Art>
        <Art box="0 0 206 118" className="poster-desktop">
          <Carton transform="translate(56 3) scale(.68) rotate(7 50 90)" label={oat} />
          <VeganTag transform="translate(106 72) rotate(-5) scale(.72)" label={vegan} />
        </Art>
      </Link>
      <Link to="/map?upload=1" className="poster-menu">
        <span>{text("Llegir una carta", "Read a menu")}</span>
        <Art box="0 0 173 100" className="poster-phone">
          <MenuSheet x={20} y={8} width={140} tilt={-4} title={menu} catalan={catalan} />
        </Art>
        <Art box="0 0 230 124" className="poster-desktop">
          <MenuSheet x={30} y={8} width={170} tilt={-3} title={menu} catalan={catalan} />
        </Art>
      </Link>
      <Link to={mapLink} className="poster-map">
        <span>{text("Trobar restaurants", "Find restaurants")}</span>
        <Art box="0 0 173 100" className="poster-phone">
          <g transform="rotate(4 86 60)"><Streets x={10} y={8} width={156} height={120} /></g>
          <PosterPin glyph="burger" x={44} y={66} scale={0.7} featured />
          <PosterPin glyph="taco" x={106} y={82} scale={0.9} featured />
        </Art>
        <Art box="0 0 520 176" className="poster-desktop">
          <g transform="rotate(2 260 110)"><Streets x={28} y={10} width={466} height={200} /></g>
          <PosterPin glyph="noodles" x={78} y={78} scale={0.7} />
          <PosterPin glyph="burger" x={150} y={142} scale={0.95} featured />
          <PosterPin glyph="taco" x={262} y={136} scale={1.4} featured />
          <PosterPin glyph="bread" x={350} y={160} scale={0.7} />
          <PosterPin glyph="onigiri" x={400} y={96} scale={0.95} featured />
          <PosterPin glyph="toast" x={462} y={150} scale={0.7} />
        </Art>
      </Link>
    </nav>
  );
}
