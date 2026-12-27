---
name: eval-ia
description: Avaluar un canvi en un prompt, un model de Gemini, un proveïdor de dades o el classificador d'ingredients abans de donar-lo per bo. Fes-la servir quan es toca universal-analyzer, menu-analyzer, menu-discovery, ingredient-extractor, restaurant-website-finder, gemini.ts, classifier, ingredient-dictionary o animal-lexicon.
---

# Avaluar un canvi d'IA o del classificador

**Porta: zero falsos «vegà».** Un sol cas amb origen animal que surti «Vegà» o «Probablement vegà» atura el canvi, encara que la resta millori. Una abstenció («Desconegut») és acceptable; un fals vegà, no.

## 1. Què executar

| Què has tocat | Què executar | Quota de Gemini |
|---|---|---|
| Classificador, diccionari o lèxic | `npm run build -w @vegan-tools/domain` i `npx vitest run packages/domain` (inclou el benchmark daurat); després `npm run eval:scan -- barcodes` | Poca o cap |
| Com es jutja una etiqueta fotografiada (`label-reading`) | `npm run eval:labels -- products` (fotos reals) i `-- texts`; si només canvien les regles, amb `--again` | Una crida per cas; cap amb `--again` |
| Prompt o model de l'escàner | `npm run eval:scan -- links`, `-- descriptions`, `-- photos` | Sí |
| Marques de cosmètica | `npm run eval:scan -- brands` | Sí, amb cerca de Google |
| Proveïdors de productes (Open Facts) | `npm run eval:scan -- barcodes` i `-- coverage` | Només si cal cerca web |
| Lector de cartes | `npm run eval:menus` | Sí, una o dues crides per enllaç |

Les fotos són locals (`eval/photos`, fora de git); sense `manifest.json`, el grup `photos` surt buit.

## 2. Mai contra producció

- `eval:scan` ja aixeca l'API en memòria i treu les claus de Supabase tot sol.
- `eval:menus` necessita una API engegada a part. Des de **Git Bash**, a l'arrel:

  ```bash
  npm run build -w @vegan-tools/domain
  SUPABASE_URL= SUPABASE_SECRET_KEY= PORT=3002 npm run dev:api
  API_URL=http://localhost:3002 npm run eval:menus        # en una altra terminal
  API_URL=http://localhost:3002 npm run eval:menus -- 3   # un sol cas, per índex
  ```

  A PowerShell, `$env:SUPABASE_URL=""` **esborra** la variable i un `.env` la pot tornar a omplir amb la de producció.
- `GEMINI_API_KEY` ha de ser a l'entorn. No l'escriguis en cap ordre, fitxer ni missatge.

## 3. Quota

- El pla gratuït té un límit diari i la cerca de Google s'esgota abans. Comença pel grup o el cas afectat; la passada sencera, una sola vegada, al final.
- Amb errors 429 no repeteixis en bucle: atura't i digues quins casos han quedat sense provar. `error` no vol dir correcte.
- No canviïs de model ni activis facturació per esquivar el límit: ho decideix en Nils.

## 4. Comparar abans i després

1. **Abans** de canviar res, desa la línia base del mateix grup: `npm run eval:scan -- links --json eval/results/abans.json` (`eval/results/` no va a git; crea la carpeta si no hi és). Per a `eval:menus`, desa la sortida del terminal.
2. Fes el canvi i repeteix-ho amb `despres.json`.
3. Compara cas per cas, no només els totals: un cas guanyat en pot amagar un de perdut.
4. Els models no responen sempre igual. Si un cas canvia sense motiu clar, repeteix només el seu grup abans de treure conclusions.

`eval:scan` surt amb error si hi ha algun fals vegà. `eval:menus` **no**: llegeix-ne el resum final.

## 5. Abans de donar-ho per bo

- Cada error corregit deixa un cas nou: a `eval/scan-cases.json`, a `eval/menu-links.json` o, si és del classificador, en un test de `packages/domain`.
- No canviïs l'etiqueta esperada d'un cas perquè passi, tret que l'etiqueta sigui errònia i ho expliquis.
- Si canvien les regles del classificador, apuja'n la versió.
- Informa amb la taula abans/després, els falsos vegans (0) i els casos no provats.
