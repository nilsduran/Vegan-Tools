---
name: local-curat
description: Afegir, corregir o tancar un local curat (els destacats 100 % vegans de packages/domain/src/data/featured). Fes-la servir quan en Nils demana afegir un restaurant o una ciutat al catàleg, o quan un local curat ha tancat, s'ha mogut o ja no és vegà.
---

# Locals curats

Ser curat té conseqüències: el lector de cartes dona per vegans **tots** els plats d'un local curat i ho desa per a tothom. Un error aquí és un fals «vegà» a tota la carta.

## Afegir-ne un

1. **Abast.** Fora de Catalunya, només a petició d'en Nils. Mira que no hi sigui ja, ni a `packages/domain/src/closed-venues.ts`.
2. **100 % vegà, amb dues fonts independents i actuals** (el web del local, Spinach Guide, HappyCow, Barcelona Veg Friendly…). «Opcions veganes», «vegetarià» o `diet:vegan=yes` d'OpenStreetMap no hi valen. Si les fonts no coincideixen, no s'afegeix i es diu.
   - HappyCow, Google, Yelp i Tripadvisor serveixen per contrastar, no per copiar-ne valoracions ni textos.
3. **Que estigui obert**: activitat recent a les fonts, no només que hi hagi fitxa.
4. **Coordenades**: busca l'adreça a Photon (`https://photon.komoot.io/api/?q=…`) i comprova que el punt cau al carrer i número correctes. Photon dona `[longitud, latitud]`: no les giris.
5. **Horari** (`openingHours`, format d'OpenStreetMap): només si les dues fonts obren els mateixos dies, i llavors amb les hores en què totes dues diuen que és obert. Si no, treu el camp.
6. **Foto** (`imageUrl`): mira-la amb els ulls abans de posar-la. Sense carn, peix, marisc, ous ni res que no sigui menjar o el local. Només pot semblar carn si és de debò un plat vegà del local. Hi ha una llista de fotos rebutjades a `featured-restaurants.test.ts`; no te la saltis canviant paràmetres de l'URL.
7. **Entrada** a `packages/domain/src/data/featured/<ciutat>.json`, copiant els camps d'una de veïna: `id` únic amb el prefix de la ciutat, `provider: "curated"`, `isVegan: true`, `lastChecked` amb la data d'avui, i `mapUrl` amb les mateixes coordenades. `isFeatured` té un màxim per ciutat, que comprova `audit:pins`.
8. **Ciutat nova**: a més del JSON, a `featured-restaurants.ts` cal importar-lo, exportar-lo, afegir-lo a `FEATURED_RESTAURANTS` i donar d'alta la ciutat a `FEATURED_CITY_HUBS`.

## Tancar-ne un

1. Confirma el tancament amb dues fonts. Un tancament per vacances o reformes no compta.
2. Treu l'entrada del JSON de la ciutat.
3. Registra'l a `closed-venues.ts`, perquè no torni a sortir des d'OpenStreetMap o Geoapify:
   - `KNOWN_CLOSED_VENUES_NEAR` (nom i coordenades): **l'opció normal**. Només bloqueja a prop d'on era.
   - `KNOWN_CLOSED_VENUE_NAMES`: bloqueja el nom a tot el món, també quan un altre nom hi comença o hi acaba. Només per a noms inconfusibles.
   - `KNOWN_CLOSED_VENUE_IDS`: afegeix-hi l'`id` que tenia.
4. Si s'ha mogut, no es tanca: corregeix adreça, coordenades i `mapUrl`. Si ja no és 100 % vegà, treu-lo del catàleg però no el marquis com a tancat.

## Revisar els que ja hi són

`npm run curated:oldest` mostra els deu que fa més temps que no es miren. Per a cadascun, comprova que sigui obert, que continuï sent 100 % vegà i que l'adreça i l'enllaç siguin bons. Si tot és correcte, posa la data d'avui a `lastChecked`. Si no, proposa el canvi a en Nils.

## Comprovar

```bash
npm run ratings:curated    # regenera data/external-ratings/curated.json; fes-ne commit
npm run audit:pins
npx vitest run packages/domain
```

- `audit:pins` comprova format, rangs i que `isVegan` sigui cert; **no** sap si el local és vegà, si el punt és al lloc correcte ni què es veu a la foto. Això ho has de fer tu.
- Obre el local al mapa en mòbil i escriptori: pin, adreça curta, horari i foto.
- `scripts/sync-venues-to-supabase.mjs` escriu a la base de dades de producció: no l'executis sense el vistiplau d'en Nils.
- Anota a `docs/decisions.md` les fonts i la data de consulta.
