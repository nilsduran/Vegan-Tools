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
  | Copiar la carta (`menu-copy.ts`) | Text, fotos i PDF; tots els plats, sense jutjar-los | Generatiu, amb imatges |
  | Jutjar cada plat (`menu-judge.ts`) | Amb la carta original al davant | De decisió |
  | Traduir (`menu-translate.ts`) | Català i anglès | Generatiu |

  Un model pot ser bo en una peça i dolent en una altra: no cal que ningú guanyi en totes.
- **On es perd més?** Primer els passos que fallen més sovint, no l'últim 1 % dels que ja van bé. Trobar la carta falla molt més que llegir-la, i un model nou no ho arregla.

- **Compara preu i condicions** amb el model actual (`gemini-models.ts`, `gemini-budget.ts`): preu d'entrada i de sortida, si el raonament es pot apagar (si no, pot multiplicar el cost), si llegeix imatges, i si el proveïdor entrena amb les dades. Un que hi entreni no serveix per a l'app. A OpenRouter, demana sempre `data_collection: "deny"` i mira qui executa el model: preu, còpia i errors canvien d'una empresa a l'altra.
- **Atura't aquí** si no és més barat ni promet arreglar un error que tinguem.
- **Calcula l'estalvi en diners**, no en percentatge: per 1.000 cartes i per les que llegirem de debò. Cinc vegades més barat pot ser un dòlar.
- **Acorda un topall de despesa** amb en Nils, un per proveïdor, i posa'l també dins l'script. Una eliminatòria costa menys d'un centau; la prova sencera, uns 10. Els PDF llargs són els que se'l mengen: deixa'ls per al final.

## 2. Eliminatòria (menys d'un centau)

- Lector: `npm run eval:models -- <model>`.
- Jutge: `npm run eval:reviewers -- <model>`, amb els plats d'`eval/menu-dishes.json`. Només serveix per descartar: els plats solts no diuen com jutja amb la carta al davant.
- Abans de llançar-ho tot, **una sola foto**, i mira els tokens que compta. Si en compta centenars de milers, llegeix la imatge com si fos text.

**Un sol fals «vegà» que es repeteixi, i queda fora.** Repeteix-ho tres cops: molts models no responen sempre igual.

## 3. Prova amb cartes reals (només els que passen)

Prova'l **en el procés de l'app**, canviant una sola peça i deixant les altres com són: un jutge rep els mateixos plats copiats i la mateixa carta original. Tres processos com a molt; no cal provar totes les combinacions.

Deu cartes que **no s'hagin fet servir mai** per ajustar les instruccions. Amb les conegudes, un model pitjor pot semblar millor. Hi ha d'haver:

- webs llargs (60 plats o més), on alguns models s'aturen a mitja carta sense avisar;
- una foto de poca qualitat, un PDF amb icones d'al·lèrgens i un PDF llarg amb la carta en diversos idiomes;
- una carta on «V» vulgui dir vegetarià i una on vulgui dir vegà;
- cuina asiàtica (salsa de peix, brou), plats que només tenen nom i postres com cheesecake, tiramisú o brownie, on cauen els jutges barats;
- una carta que digui «opció vegana» d'un plat que no ho és.

Passa els finalistes **tres cops**: un jutge va donar un fals «vegà» a les dues primeres passades i tres a la tercera.

Els locals 100 % vegans no hi compten: els seus plats no es classifiquen.

Compara'ls **amb el model actual, el mateix dia, amb les mateixes instruccions i el mateix format**. Canviar de format pot pesar més que canviar de model.

Llegeix tu, un per un, els plats que han quedat «vegà» o «probablement vegà» i contrasta'ls amb la carta. No et refiïs d'un altre model per jutjar-ho.

## 4. Mínims per passar

| Què | Mínim |
|---|---|
| Falsos «vegà» després de la revisió | 0 |
| Plats perduts | No més que el model actual |
| Vegans bons que es perden | No més que el model actual, o molt pocs i explicats |
| Cost d'una carta | Menys d'un centau; l'objectiu és una dècima. Digues el de cada pas, no només el total |
| Temps | No més que el model actual, tret que en Nils ho accepti |
| Si falla | Hi ha una reserva d'un altre model |

Mira també el conjunt: **un sol model o una barreja?** Una barreja ha de guanyar prou per compensar una altra clau, un altre proveïdor al text de privacitat i una cosa més que pot fallar.

## 5. Decidir

- **Canvia** si passa tots els mínims i, a més, arregla un error real o abarateix de manera que es noti amb les cartes que llegim, no amb les que podríem llegir algun dia.
- **No canviïs** per un estalvi d'un dòlar cada 1.000 cartes si porta algun fals «vegà», ni per una diferència de dècimes de centau, per una classificació pública ni perquè sigui més nou.
- El canvi de model o de proveïdor el decideix en Nils. Presenta-l'hi amb una taula: encerts, falsos «vegà», plats perduts, cost, temps i què no s'ha provat.
- Apunta-ho a `docs/decisions.md`, també si es descarta, amb la data i la versió exacta del model. Afegeix els errors nous a `eval/menu-dishes.json`.

## Paranys que ja hem trobat

- **Resultats d'instruccions diferents no es poden comparar.** Haiku 5.5 va quedar descartat amb un format i va passar amb un altre.
- **«Falla» pot ser culpa del format.** DeepSeek semblava que no sabia traduir: només escrivia un guió quan n'hi havia d'haver dos. En JSON ho fa sencer. Mira la resposta crua abans de dir que un model no en sap.
- **Cada frase nova a les instruccions pot trencar cartes que anaven bé.** «Una taula d'al·lèrgens no és una carta» va fer rebutjar una carta que en portava. Repeteix les cartes conegudes després de cada canvi.
- **Les llegendes no són universals**: «V» vol dir una cosa a cada local. Ho decideix la llegenda de la carta, no el codi.
- **Els models gratuïts** tallen per límit i molts exigeixen poder entrenar amb les dades.
- **Raonar no sempre ajuda**: DeepSeek 1214, raonant, no parava de pensar i tallava la resposta.
- **Les icones i les marques** fallen més que el text: «fulla» on hi ha una ampolla de llet, o una opció vegana llegida com a plat vegà.
- **Els revisors no recuperen el que el lector s'ha deixat**, ni saben el que no se'ls dona: passa'ls la carta original, no només el que ha copiat el lector.
- **Una foto petita fa quedar malament un bon model.** Amplia-la abans de descartar-lo.
- **Els plats solts no ho diuen tot**: quatre maneres de preguntar van treure la mateixa nota amb els 95 plats i resultats molt diferents amb cartes senceres.
- **Les classificacions públiques orienten, no decideixen.** Mesuren factures, currículums i trivials, no si un pad thai porta salsa de peix.
- **«Probablement vegà» i «vegà si ho demanes» han de ser opcions pròpies** de la pregunta. Sense elles, el jutge contesta «no ho sé» a un hummus. Escurçar el text de les opcions perd plats vegans.

## Referència del 29 de desembre de 2026

Copiar: DeepSeek V4.1 Flash 1214 (Gemini 3.1 Flash-Lite, els PDF i de reserva). Traduir: GPT-6 Luna, 98 de 100 en anglès i 99 en català. Jutjar: Gemini Decision 2, 53 de 57 plats vegans i cap fals, 0,13 centaus la carta. Un jutge nou ha de millorar això amb les mateixes cartes.

**Provat i descartat: Drex Max v2.5** (API de Nace). Cap fals, 0,05 centaus la carta, però 29 plats vegans de 57 amb les nostres opcions i llindars. Amb una pregunta més senzilla i el millor llindar possible per a aquestes mateixes cartes, 46. La v2, 46 en aquesta prova i 49 en una d'anterior. Els llindars estan ajustats a Decision 2: amb un jutge nou, mira també quants plats trobaria amb el seu millor llindar abans de descartar-lo.
