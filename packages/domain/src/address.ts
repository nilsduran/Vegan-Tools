/**
 * @file address.ts
 * @description One short way to write an address, shared by the API and the web:
 * "Street, number, town". No postcode, district, county, region or country.
 */

/** Written on their own between commas, these never help anyone find a restaurant. */
const LEFT_OUT = new Set(
  [
    // Countries, in the languages the map providers answer in.
    "Spain", "España", "Espanya", "Espagne", "Spanien", "Spagna", "Espanha", "ES", "ESP",
    "France", "França", "Francia", "United Kingdom", "Regne Unit", "UK", "Germany", "Deutschland", "Alemanya",
    "Italy", "Italia", "Itàlia", "Denmark", "Danmark", "Dinamarca", "Portugal", "Andorra", "Netherlands", "Nederland",
    "United States", "United States of America", "USA", "Canada", "Japan", "日本", "China", "中国",
    // Regions.
    "Catalunya", "Catalonia", "Cataluña", "Catalogne", "Katalonien", "Catalogna", "CT",
    "Comunitat Valenciana", "Comunidad Valenciana", "València / Valencia", "Comunidad de Madrid", "Comunitat de Madrid",
    "Andalucía", "Andalusia", "Illes Balears", "Islas Baleares", "Balearic Islands", "Aragón", "Aragó",
    "Euskadi", "País Vasco", "England", "Scotland", "Wales", "Île-de-France",
    // Counties of Catalonia.
    "Alt Camp", "Alt Empordà", "Alt Penedès", "Alt Urgell", "Alta Ribagorça", "Anoia", "Aran", "Bages", "Baix Camp",
    "Baix Ebre", "Baix Empordà", "Baix Llobregat", "Baix Penedès", "Barcelonès", "Berguedà", "Cerdanya",
    "Conca de Barberà", "Garraf", "Garrigues", "Garrotxa", "Gironès", "Lluçanès", "Maresme", "Moianès", "Montsià",
    "Noguera", "Osona", "Pallars Jussà", "Pallars Sobirà", "Pla d'Urgell", "Pla de l'Estany", "Priorat",
    "Ribera d'Ebre", "Ripollès", "Segarra", "Segrià", "Selva", "Solsonès", "Tarragonès", "Terra Alta", "Urgell",
    "Vallès Occidental", "Vallès Oriental",
  ].map((name) => name.toLowerCase()),
);

/** "3", "12-14", "5 bis", "s/n". */
const HOUSE_NUMBER = /^(?:\d+[a-z]?(?:\s*[-–/]\s*\d+[a-z]?)?(?:\s*bis)?|s\/n)$/i;
/** "CA 90046", "ON M5R 3P5": the town is the part before. */
const STATE_CODE = /^[A-Z]{2}(?:\s+[\dA-Z][\dA-Z -]*)?$/;

function withoutPostcode(part: string, index: number): string {
  if (index === 0) return part;
  if (/^\d{5}$/.test(part)) return "";
  return part.replace(/^\d{4,5}\s+(?=\D)/, "");
}

function isLeftOut(part: string): boolean {
  return LEFT_OUT.has(part.toLowerCase().replace(/^(?:l'|el |la |les |val d')/, ""));
}

/**
 * "Toledo, Ohio", "Vicenza, Italia": a town with what tells it apart from others of the same name.
 * Towns in Catalonia need nothing, and Spain is never named.
 */
export function townWithArea(name: string, state?: string, country?: string): string {
  const inSpain = /^(?:spain|españa|espanya|espagne|spanien|spagna)$/i.test(country?.trim() ?? "");
  const inCatalonia = /^catal(?:unya|onia|uña|ogne|ogna)$/i.test(state?.trim() ?? "");
  const area = inCatalonia ? undefined : inSpain ? state : [state, country].filter(Boolean).join(", ");
  return [...new Set([name, area].filter(Boolean))].join(", ");
}

/**
 * Shortens an address to "Street, number, town". A lone town stays as it is, and an address
 * that is only a region or a country gives an empty string.
 */
export function shortAddress(address: string | undefined): string {
  const parts: string[] = [];
  (address ?? "").split(",").forEach((raw, index) => {
    const part = withoutPostcode(raw.trim(), index).trim();
    if (!part || isLeftOut(part)) return;
    if (parts.some((existing) => existing.toLowerCase() === part.toLowerCase())) return;
    parts.push(part);
  });

  while (parts.length > 2 && STATE_CODE.test(parts.at(-1) ?? "")) parts.pop();
  if (parts.length <= 2) return parts.join(", ");

  // Nominatim writes the number before the street.
  const [first = "", second = ""] = parts;
  const street = HOUSE_NUMBER.test(first) ? [second, first] : HOUSE_NUMBER.test(second) ? [first, second] : [first];
  const town = parts.slice(street.length).at(-1);
  return [...street, town].filter(Boolean).join(", ");
}
