# Vegan Tools — Estat real de la classificació d'ingredients

*Mesurat el 2026-11-16 sobre `classifyIngredients` de producció (`packages/domain`), abans (versió `2026.07.4`) i després (versió `2026.11.2`).*

## Què decideix un veredicte en producció

- **Escàner per codi de barres** (`GET /v1/products/:gtin`): classificador de domini sobre el text d'ingredients d'Open Food Facts, corregit per les etiquetes d'anàlisi d'OFF (`non-vegetarian`, `non-vegan`, `vegan`). El resultat mai és `definitive`.
- **Etiqueta fotografiada**: Gemini la llegeix i diu quins ingredients són animals, i les regles comproven el mateix text; decideixen junts (`classifyLabel`, `packages/domain/src/label-reading.ts`).
- **Etiqueta escrita a mà**: el web classifica en local amb les regles (`apps/web/src/api.ts`, `assurance: "label_based"`). Si el text ve d'una foto i s'ha corregit, també compta el que Gemini hi havia vist.
- **Cartes de restaurant**: les llegeix Gemini; els plats que dona per vegans passen després per aquest classificador (`apps/api/src/menu-verification.ts`), que només pot rebaixar-los.
- **Model ONNX**: retirat del repositori el 2026-11-16 (vegeu més avall). Als codis de barres no hi ha cap fallback a Gemini per jutjar els ingredients.

## Com funciona ara el classificador

1. **Diccionari escrit a mà** (`ingredient-dictionary.ts`, 32 entrades): ingredients amb explicació, número E i substitucions.
2. **Lèxic d'Open Food Facts** (`animal-lexicon.ts` + `data/animal-lexicon.json`): 2.740 termes de carn i peix i 1.827 de lactis, ous i abelles, en català, castellà, anglès, francès, alemany, italià i portuguès, i alguns en gallec. Es regenera amb `npm run build:lexicon`.
3. **Paraules de carta escrites a mà** (`menu-terms.ts`, des de la versió `2026.12.2`): talls, embotits, peix, formatges, postres i plats en català i castellà que el lèxic no coneix.
4. **Sense coincidències**: `probably_vegan` no definitiu. Només una declaració vegana verificada o l'etiqueta `vegan` d'OFF donen `vegan`.

## Mesures

«Fals vegà» = el text conté l'ingredient i el veredicte és `vegan` o `probably_vegan`.

### Conjunt daurat (182 etiquetes escrites a mà)

| | Abans | Després |
|---|---|---|
| Carn o peix llegit com a vegà | 7/38 (18,4 %) | **0/38** |
| Lactis, ou o mel llegit com a vegà | 6/34 (17,6 %) | **0/34** |
| Producte vegetal marcat com a sospitós | 6/90 (6,7 %) | 4/90 (4,4 %) |

Abans fallava en alemany (4/5 amb carn) i italià (3/4). Aquest conjunt és ara una prova automàtica (`packages/domain/src/golden-benchmark.test.ts`) que bloqueja la CI.

### Conjunt de test sintètic (3.430 mostres)

| | Abans | Després |
|---|---|---|
| Carn o peix llegit com a vegà | 205/325 (63,1 %) | 4/325 (1,2 %) |
| Lactis, ou o mel llegit com a vegà | 90/207 (43,5 %) | 0/207 |
| Producte vegetal marcat com a sospitós | 52/2.648 (2,0 %) | 17/2.648 (0,6 %) |

### Comprovació amb 44 exemples nous

Etiquetes escrites després de construir el lèxic, sense mirar-ne el resultat abans: 41 de 44 correctes a la primera (fallaven «Leberwurst», «vongole» i «yoghurt»). Corregits després amb una regla per a compostos alemanys, una per a plurals i les variants de «iogurt».

### Paraules de cartes catalanes i castellanes (22-12-2026, versió `2026.12.2`)

Llista de 2.674 termes escrita abans de mirar el classificador, cadascun sol i dins de tres frases:

| | `2026.12.1` | `2026.12.2` |
|---|---|---|
| Sempre animal (1.987) llegit com a vegà | 1.212 (61 %) | 190 (10 %) |
| Plats que solen portar-ne (687) llegits com a vegans | 515 (75 %) | 65 (9 %) |
| Plats i ingredients vegans (592) marcats | 46 | 12 |

- La llista va servir per escriure els termes, així que no és una prova independent. Amb 129 plats escrits després, sense mirar-ne el resultat abans: 65 es llegien com a vegans amb la versió anterior i 33 amb la nova. Els que faltaven s'han afegit després.
- Els 190 que queden són gairebé tots paraules amb un altre sentit («daurada», «moll», «redondo», «paté» i el francès «pâte»); moltes es reconeixen amb el seu context («molls fregits»).
- «Dubtós» no canvia res a les cartes: la segona mirada només rebaixa un plat si hi troba un ingredient clarament animal.

### Idiomes de les etiquetes (24-12-2026, versió `2026.12.3`)

Ingredients solts d'origen animal que es llegien com a vegans:

| Idioma | `2026.12.2` | `2026.12.3` |
|---|---|---|
| Portuguès | 115 de 158 | 4 |
| Italià | 30 de 849 | 3 |
| Gallec | 42 de 65 | 30 |
| Català, castellà, anglès, francès i alemany | 44 de 3.552 | 30 |

- Cap ingredient vegetal d'aquests idiomes ha passat a sortir marcat.
- **La taula surt de la mateixa font que el lèxic**, i per això no veia l'error més greu: la font té un sol nom per idioma, i «Eier» (ous), «Hähnchen», «Sahne» o «uovo» no hi eren. Es van trobar amb una llista a mà de 336 paraules corrents en set idiomes: en faltaven 19 de 63 en alemany, 14 de 55 en italià i 6 de 54 en francès.
- **En la resta d'idiomes**, una llista sencera ara surt «Desconegut» si conté alguna paraula corrent (sucre, sal, llet…) o un altre alfabet. Una paraula solta en neerlandès o polonès encara pot sortir «Probablement vegà».

### Etiquetes fotografiades: regles, IA o totes dues (27-12-2026, versió `2026.12.4`)

Fotos reals de l'etiqueta de productes d'Open Food Facts, amb el mateix codi i el mateix prompt que l'app (`npm run eval:labels -- products`):

| 88 productes: 48 amb ingredients animals i 40 vegans | Regles soles | IA sola | Totes dues |
|---|---|---|---|
| Animal llegit com a vegà | 0 | 0 | **0** |
| Vegà que surt «No vegà» o «Vegetarià» | 5 | 0 | **0** |
| Vegà que surt dubtós | 3 | 3 | **2** |

Etiquetes escrites per a la prova abans de mirar cap resultat (`-- texts`): 91 amb ingredients animals i 41 de vegetals, en 15 idiomes i amb errors de lectura:

| | Regles soles | IA sola | Totes dues |
|---|---|---|---|
| Animal llegit com a vegà | 9 | 0 | **0** |
| Vegetal que surt dubtós | 9 | 3 | **1** |

- La columna de les regles soles de la primera taula és d'abans de corregir els errors que va ensenyar («Kann Milch enthalten», «free from dairy», «cacao1»); després, 0 i 3. La combinació també es va puntuar després de corregir-los: abans donava 7 dubtosos en lloc de 2.
- **Límits**: les etiquetes escrites les va fer una IA, que pot trobar-les més fàcils. L'origen dels productes surt dels al·lèrgens i segells que hi declara la gent; en tres casos es va corregir perquè l'animal només era a les traces. Zero errors en 139 no vol dir zero sempre.
- **14 de les 102 fotos no es van poder mesurar**. En 9, el model no va respondre; les 4 que es van repetir fallen igual amb la versió anterior, perquè Gemini es nega a copiar textos publicats (`RECITATION`). La resta no tenien foto o no s'hi va llegir cap llista.
- **Etiquetes que Gemini es nega a copiar**: amb la segona crida, que només demana els ingredients animals, les 8 fotos que es negava a copiar ja tenen resposta (la novena de les 9 de dalt era el servei saturat, i aquest cop s'ha llegit). Cap dels productes ja mesurats no canvia de veredicte. En la passada sencera n'hi va haver 7: 6 amb ingredients animals, totes ben jutjades, i una de vegetal, que surt «Desconegut». La negativa va i ve: 3270160717668 es va copiar sencer en aquesta passada i no en les anteriors. En total, 0 falsos «vegà» de 56 productes amb ingredients animals i 2 dubtosos dels 40 vegans amb la llista copiada; 5 fotos no es van poder mesurar.

### Rendiment

0,9 ms per llista en un portàtil. El lèxic afegeix 82 kB (sense comprimir) al paquet web.

## Com llegir-ho amb prudència

- **El conjunt sintètic no és una prova independent.** Es va generar des de la mateixa taxonomia d'OFF d'on surt el lèxic, així que el 1,2 % és optimista.
- **El conjunt daurat tampoc ho és del tot.** El vaig fer servir per afinar (el cas «Hühnerfleisch» es va afegir en veure'l fallar).
- **La dada més honesta és la dels 44 exemples nous: 93 % a la primera**, i és una mostra petita.
- **No s'ha provat amb sortida d'OCR** (errors de lectura, paraules partides) ni amb un volum gran de textos reals d'OFF.

## Errors coneguts

- **Falsos vegans que queden** al sintètic: nucleòtids en romanès i finès (idiomes fora del lèxic), «hueso» i «spot» (exclosos expressament per col·lisions amb «huesos de albaricoque» i l'anglès comú).
- **Falsos positius**: «lecitina de gira-sol», «lecitina de soja» i «aroma natural de vainilla» surten com a dubtosos pel diccionari antic, tot i declarar origen vegetal. «Iogurt vegetal de soja» amb «ferments de iogurt» surt com a vegetarià.
- **Col·lisions entre idiomes**: un mot animal en un idioma pot ser un mot corrent en un altre. Hi ha una llista d'exclusions a `scripts/build-animal-lexicon.mjs`; n'apareixeran més.

## Model ML: retirat

- Llindars a `data/models/decision_config.json`: 0,02 (carn), 0,05 (lactis), 0,10 (dual). Amb 0,02 gairebé tot es marca com a carn; d'aquí venia el 100 % de recall de l'informe antic.
- Macro F1 de validació 0,29 (criteri ≥ 0,92); F1 de lactis i d'additius 0,00 al test antic. Latència p50 de 45 ms (criteri < 25 ms).
- El codi d'integració, els scripts de Python i el disseny (`ml-classifier-design.md`) es van retirar el 2026-11-16. Són a l'historial de git, al commit anterior a la retirada.

## Scripts

- `npm run build:lexicon` regenera el lèxic (necessita `data/dataset/raw/ingredients.json`, que no és al repositori).
- `packages/domain/src/golden-benchmark.test.ts` és la prova del conjunt daurat sobre el codi de producció.
