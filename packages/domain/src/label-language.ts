/**
 * @file label-language.ts
 * @description Tells whether an ingredient list is written only in a language the animal words do
 * not cover. Recognising nothing in a Dutch or a Greek list says nothing about it, so the
 * classifier answers "unknown" instead of "probably vegan".
 *
 * It is not a language detector: it looks for everyday label words. A pack in ten languages is
 * readable as long as one of them is covered, because every language repeats the same list.
 */

import { toLexiconTerm } from "./animal-lexicon.js";

const words = (list: string) => new Set(list.split(",").map(toLexiconTerm));

/**
 * Everyday label words of the languages the lexicon covers (ca, es, en, fr, de, it, pt, gl). One of
 * them makes a list readable, so none may exist in another language: "amidon" is also Romanian.
 */
const COVERED = words(`
  sucre, farina, aigua, oli, blat, azúcar, harina, agua, aceite, trigo, sugar, flour, oil, wheat, starch,
  farine, eau, huile, blé, zucker, mehl, weizenmehl, wasser, salz, sonnenblumenöl, rapsöl, stärke,
  zucchero, acqua, olio, frumento, açúcar, farinha, água, óleo, azucre, fariña, auga`);

/** Everyday label words of other languages, none of them a word of a covered one. */
const NOT_COVERED = words(`
  suiker, tarwebloem, zout, melk, kaas, roomboter, boter, eieren, olie, zonnebloemolie, gist, kip, vlees, varkensvlees, rundvlees, garnalen,
  sukker, socker, hvedemel, hvetemel, vetemjöl, mælk, mjölk, smör, grädde, æg, ägg, vand, vatten, kylling, kyckling, fisk,
  sokeri, suola, vehnäjauho, maito, maitojauhe, kananmuna, juusto, kerma, sianliha,
  cukier, mąka, pszenna, mleko, jaja, jajka, olej, śmietana, wieprzowina, kurczak, ryba, woda,
  cukr, cukor, mouka, múka, mléko, mlieko, máslo, vejce, vajcia, smetana, kuře, voda, búzaliszt, tojás, sajt, csirke, sertés,
  zahăr, făină, lapte, ouă, ulei, brânză, smântână, šećer, sladkor, brašno, mlijeko, ulje, maslac, piletina, svinjetina, riba,
  vesi, víz, sare, tuz, vanduo, druska, ūdens, suhkur, piim, cukurs, piens, cukrus, pienas, miltai, şeker, yumurta, peynir, tavuk,
  azukrea, gatza, irina, esnea, esne, arrautza, gazta, gurina, oilaskoa, oilasko, txerria, haragia, arraina`);

/** Whether the list is written only in languages whose animal words we do not know. */
export function isUncoveredLanguage(text: string): boolean {
  const tokens = toLexiconTerm(text).split(" ");
  if (tokens.some((token) => COVERED.has(token))) return false;
  if (tokens.some((token) => NOT_COVERED.has(token))) return true;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return letters > 2 * latin;
}
