/**
 * @file AnimalFace.tsx
 * @description Original flat drawings of animals looking at the viewer. Drawn here so the resources page
 * needs no photographs: nothing to license, nothing requested from third parties, and no risk of showing
 * an exploited animal. Decorative: the text next to them always names the animal.
 */

import type { ReactNode } from "react";

export type AnimalKind = "sheep" | "bumblebee" | "pig" | "fish" | "hen" | "cow";

function Eyes({ left, right, y, r = 5 }: { left: number; right?: number; y: number; r?: number }) {
  return (
    <g className="animal-eyes">
      {[left, right].map((x) =>
        x === undefined ? null : (
          <g key={x}>
            <circle cx={x} cy={y} r={r} fill="#17201c" />
            <circle cx={x + r * 0.35} cy={y - r * 0.4} r={r * 0.35} fill="#fff" />
          </g>
        ),
      )}
    </g>
  );
}

const drawings: Record<AnimalKind, ReactNode> = {
  sheep: (
    <>
      <g fill="#f6f1e4">
        <circle cx="60" cy="58" r="38" />
        {[[24, 48], [34, 26], [60, 17], [86, 26], [96, 48], [94, 74], [26, 74], [42, 92], [78, 92]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="17" />
        ))}
      </g>
      <ellipse cx="29" cy="59" rx="13" ry="7" fill="#5b4a42" transform="rotate(-18 29 59)" />
      <ellipse cx="91" cy="59" rx="13" ry="7" fill="#5b4a42" transform="rotate(18 91 59)" />
      <path d="M38 50c0-14 10-20 22-20s22 6 22 20c0 20-8 44-22 44S38 70 38 50Z" fill="#6d5a50" />
      <g fill="#f6f1e4">
        <circle cx="48" cy="31" r="10" />
        <circle cx="61" cy="27" r="11" />
        <circle cx="73" cy="32" r="9" />
      </g>
      <g fill="#fff">
        <circle cx="49" cy="56" r="7" />
        <circle cx="71" cy="56" r="7" />
      </g>
      <Eyes left={49} right={71} y={56} r={4.5} />
      <path d="M55 80q5 5 10 0M60 76v6" fill="none" stroke="#2f2622" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  bumblebee: (
    <>
      <ellipse cx="25" cy="43" rx="23" ry="14" fill="#dceff2" opacity="0.9" transform="rotate(28 25 43)" />
      <ellipse cx="95" cy="43" rx="23" ry="14" fill="#dceff2" opacity="0.9" transform="rotate(-28 95 43)" />
      <path d="M50 26Q44 10 33 11M70 26Q76 10 87 11" fill="none" stroke="#2b2b26" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="32" cy="11" r="4.5" fill="#2b2b26" />
      <circle cx="88" cy="11" r="4.5" fill="#2b2b26" />
      <ellipse cx="60" cy="66" rx="35" ry="42" fill="#f5c542" />
      <path d="M27 79h66a35 42 0 0 1-9 17H36a35 42 0 0 1-9-17Z" fill="#33322b" />
      <path d="M28 52a35 42 0 0 1 64 0Z" fill="#33322b" />
      <g fill="#fff">
        <circle cx="47" cy="61" r="8.5" />
        <circle cx="73" cy="61" r="8.5" />
      </g>
      <Eyes left={47} right={73} y={61} r={5.5} />
      <path d="M54 72q6 5 12 0" fill="none" stroke="#33322b" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  pig: (
    <>
      <path d="M24 46 20 14q20 0 30 16ZM96 46l4-32q-20 0-30 16Z" fill="#e58f97" />
      <circle cx="60" cy="63" r="41" fill="#f6b3b6" />
      <circle cx="33" cy="76" r="7" fill="#f09aa1" />
      <circle cx="87" cy="76" r="7" fill="#f09aa1" />
      <Eyes left={42} right={78} y={54} r={5.5} />
      <ellipse cx="60" cy="74" rx="18" ry="13.5" fill="#ec8d96" />
      <ellipse cx="53.5" cy="74" rx="3.5" ry="5" fill="#a94f5b" />
      <ellipse cx="66.5" cy="74" rx="3.5" ry="5" fill="#a94f5b" />
      <path d="M52 93q8 5 16 0" fill="none" stroke="#a94f5b" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  fish: (
    <>
      <path d="M86 60 114 34q-6 26 0 52Z" fill="#3f7fc4" />
      <path d="M40 34q20-18 42 4ZM44 86q18 14 34-4Z" fill="#8cc3ea" />
      <path d="M6 62Q30 28 62 32q24 4 34 28-12 26-36 29Q28 90 6 62Z" fill="#a9d6f2" />
      <path d="M8 60q24-12 48-10 28 2 57 8v6q-30 8-57 8-26 0-48-8Z" fill="#23303f" />
      <circle cx="33" cy="57" r="10" fill="#fff" />
      <Eyes left={32} y={57} r={6} />
      <path d="M8 66q6 5 13 3" fill="none" stroke="#23303f" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M53 58q9 6 0 13" fill="none" stroke="#a9d6f2" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  hen: (
    <>
      <path d="M42 28q-4-17 8-16 3-10 11-4 9-6 11 4 12 0 6 17Z" fill="#d5483f" />
      <path d="M24 112q-6-44 10-66 10-22 26-22t26 22q16 22 10 66Z" fill="#fbf6ea" />
      <path d="M50 66h20L60 82Z" fill="#eda63a" />
      <path d="M53 81q-2 15 7 16 9-1 7-16l-7 5Z" fill="#d5483f" />
      <Eyes left={43} right={77} y={56} r={5.5} />
    </>
  ),
  cow: (
    <>
      <path d="M36 25Q22 21 24 6q12 3 20 14ZM84 25q14-4 12-19-12 3-20 14Z" fill="#d9c7a3" />
      <ellipse cx="18" cy="42" rx="17" ry="9" fill="#7a4e36" transform="rotate(14 18 42)" />
      <ellipse cx="102" cy="42" rx="17" ry="9" fill="#7a4e36" transform="rotate(-14 102 42)" />
      <path d="M30 44q0-26 30-26t30 26q0 22-8 38-6 18-22 18T38 82q-8-16-8-38Z" fill="#8f5d41" />
      <path d="M52 18h16q-3 26 6 48H46q9-22 6-48Z" fill="#fbf3e6" />
      <Eyes left={42} right={78} y={50} r={5.5} />
      <ellipse cx="60" cy="83" rx="26" ry="19" fill="#f0c3b4" />
      <ellipse cx="50" cy="80" rx="3.5" ry="5" fill="#8a5a4c" />
      <ellipse cx="70" cy="80" rx="3.5" ry="5" fill="#8a5a4c" />
      <path d="M52 93q8 4 16 0" fill="none" stroke="#8a5a4c" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
};

export function AnimalFace({ kind, className = "" }: { kind: AnimalKind; className?: string }) {
  return (
    <svg className={`illustration ${className}`} viewBox="0 0 120 112" aria-hidden="true" focusable="false">
      {drawings[kind]}
    </svg>
  );
}
