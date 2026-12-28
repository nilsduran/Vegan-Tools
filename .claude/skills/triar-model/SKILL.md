---
name: triar-model
description: Decidir si val la pena canviar els models d'IA que llegeixen, classifiquen o revisen les cartes. Fes-la servir quan surt un model nou, quan se'n retira un, quan canvien els preus, o quan en Nils pregunta «val la pena fer servir X?».
---

# Decidir si val la pena canviar de model

Respon a una pregunta: **el model nou fa la feina prou millor, o prou més barata, per justificar el canvi?** El més habitual és que no.

Llegeix abans `docs/decisions.md` (busca «models») i la skill `eval-ia`, que té les regles de quota i de no tocar producció.

## 1. Abans de gastar res

- **Quina peça canviaria?** Cada una es tria a part:

  | Peça | Què ha de fer | Tipus de model |
  |---|---|---|
  | Trobar el web del local | Cerca de Google, web oficial | Amb cerca |
  | Llegir la carta | Text, fotos i PDF; tots els plats | Generatiu, amb imatges |
  | Revisar els plats «vegà» | Només pot baixar un veredicte | De decisió |
  | Traduir i explicar | Català i anglès | Generatiu, o frases fixes |

- **Compara preu i condicions** amb el model actual (`gemini-models.ts`, `gemini-budget.ts`): preu d'entrada i de sortida, si el raonament es pot apagar (si no, pot multiplicar el cost), si llegeix imatges, i si el proveïdor entrena amb les dades. Un que hi entreni no serveix per a l'app.
- **Atura't aquí** si no és més barat ni promet arreglar un error que tinguem.
- **Acorda un topall de despesa** amb en Nils. Una eliminatòria costa menys d'un centau; la prova sencera, uns 10.

## 2. Eliminatòria (menys d'un centau)

- Lector: `npm run eval:models -- <model>`.
- Revisor: `npm run eval:reviewers -- <model>`, amb els plats d'`eval/menu-dishes.json`.

**Un sol fals «vegà» que es repeteixi, i queda fora.** Repeteix-ho tres cops: molts models no responen sempre igual.

## 3. Prova amb cartes reals (només els que passen)

Deu cartes que **no s'hagin fet servir mai** per ajustar les instruccions. Amb les conegudes, un model pitjor pot semblar millor. Hi ha d'haver:

- webs llargs (60 plats o més), on alguns models s'aturen a mitja carta sense avisar;
- una foto de poca qualitat i un PDF amb icones d'al·lèrgens;
- una carta on «V» vulgui dir vegetarià i una on vulgui dir vegà;
- cuina asiàtica (salsa de peix, brou) i plats que només tenen nom.

Els locals 100 % vegans no hi compten: els seus plats no es classifiquen.

Compara'ls **amb el model actual, el mateix dia, amb les mateixes instruccions i el mateix format**. Canviar de format pot pesar més que canviar de model.

Llegeix tu, un per un, els plats que han quedat «vegà» o «probablement vegà» i contrasta'ls amb la carta. No et refiïs d'un altre model per jutjar-ho.

## 4. Mínims per passar

| Què | Mínim |
|---|---|
| Falsos «vegà» després de la revisió | 0 |
| Plats perduts | No més que el model actual |
| Vegans bons que es perden | No més que el model actual, o molt pocs i explicats |
| Cost d'una carta | Menys d'un centau; l'objectiu és una dècima |
| Temps | No més que el model actual, tret que en Nils ho accepti |
| Si falla | Hi ha una reserva d'un altre model |

Mira també el conjunt: **un sol model o una barreja?** Una barreja ha de guanyar prou per compensar una altra clau, un altre proveïdor al text de privacitat i una cosa més que pot fallar.

## 5. Decidir

- **Canvia** si passa tots els mínims i, a més, arregla un error real o abarateix de manera que es noti amb les cartes que llegim, no amb les que podríem llegir algun dia.
- **No canviïs** per una diferència de dècimes de centau, per una classificació pública ni perquè sigui més nou.
- El canvi de model o de proveïdor el decideix en Nils. Presenta-l'hi amb una taula: encerts, falsos «vegà», plats perduts, cost, temps i què no s'ha provat.
- Apunta-ho a `docs/decisions.md`, també si es descarta, amb la data i la versió exacta del model. Afegeix els errors nous a `eval/menu-dishes.json`.

## Paranys que ja hem trobat

- **Resultats d'instruccions diferents no es poden comparar.** Haiku 5.5 va quedar descartat amb un format i va passar amb un altre.
- **Els models gratuïts** tallen per límit i molts exigeixen poder entrenar amb les dades.
- **Raonar no sempre ajuda**: DeepSeek 1214, raonant, no parava de pensar i tallava la resposta.
- **Les icones i les marques** fallen més que el text: «fulla» on hi ha una ampolla de llet, o una opció vegana llegida com a plat vegà.
- **Els revisors no recuperen el que el lector s'ha deixat**, ni saben el que no se'ls dona: passa'ls la carta original, no només el que ha copiat el lector.
- **Una foto petita fa quedar malament un bon model.** Amplia-la abans de descartar-lo.
- **Els plats solts no ho diuen tot**: quatre maneres de preguntar van treure la mateixa nota amb els 95 plats i resultats molt diferents amb cartes senceres.
