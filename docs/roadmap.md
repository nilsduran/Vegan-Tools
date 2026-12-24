# Vegan Tools — Full de Ruta

Backlog viu en tres blocs: **Ara** (màxim 5 ítems), **Després** (ordenat) i **Aparcat**. El que es completa s'esborra d'aquí; l'historial és a `git log`. Cada ítem conserva el seu nivell de la matriu d'[AGENTS.md](../AGENTS.md): 🟢 N1 · 🟡 N2 · 🟠 N3 · 🔵 N4.

## 🎯 Rumb

- **Proposta de valor**: saber què pots demanar a qualsevol restaurant, amb la font a la vista.
- **Públic inicial**: vegans ètics a Barcelona i Catalunya, en català.
- **Mètrica nord**: cartes analitzades consultades per setmana (comptador agregat, sense dades d'usuari).
- **Mètrica de guarda**: zero falsos «vegà» al benchmark daurat.
- **Abast**: ampli a propòsit. Els punts forts són el lector de cartes i l'escàner. El receptari està desactivat fins que tingui la mateixa qualitat (22-11-2026).

| Fase | Quan | Criteri de sortida |
|---|---|---|
| 0. Llançable | fins a finals de 2026 | Bloc «Ara» buit. |
| 1. Beta Barcelona | T1 2027 | 100 cartes de Barcelona analitzades, 20 persones provant-ho, 5 converses de feedback. |
| 2. Catalunya | T2–T3 2027 | 500 cartes, 1.000 visites mensuals, 50 diaris actius. |
| 3. Sostenibilitat | T4 2027 | Costos coberts per donacions o subvencions. |

*Les xifres són hipòtesis inicials; es revisen en acabar la fase 1.*

---

## ▶️ Ara (Fase 0)

*Buit des del 24-11-2026: la fase 0 està complerta. El següent és la fase 1 (bloc «Després»).*

---

## ⏭️ Després

### Fase 1 — Beta Barcelona
1. 🟠 **Decidir dues qüestions obertes de l'escenari A** (vegeu [`decisions.md`](./decisions.md), 13-12-2026 i 21-12-2026):
   - En un restaurant confirmat 100 % vegà, un plat sense ingredients (el «pastís de la casa») potser es podria inferir vegà en lloc de «Desconegut»; i els usuaris registrats haurien de poder corregir una carta desactualitzada. Va contra el principi de màxima precaució.
   - Des del 21-12-2026, l'anàlisi de cartes només suposa «local 100 % vegà» per als locals curats. Un local d'OpenStreetMap amb `diet:vegan=only` s'analitza plat per plat, com qualsevol altre. Cal decidir si es vol una via verificada perquè un local vegà no curat també ho tingui.
   - Les altres troballes (etiqueta a la llista, Enrere, data de la carta, creu del cercador, carta tallada al mòbil) es van arreglar el 21-12-2026. L'error `getZoom` no s'ha pogut reproduir; el pont té ara més proteccions. Tornar a passar l'escenari A per confirmar-ho.
2. 🟠 **Escenaris exploratoris B–G** (carta pròpia i publicar-la, escàner, sortir a menjar i apuntar-ho, aportar un restaurant, primera visita i compte, teclat i lector de pantalla), un per un i només quan es toqui la seva zona.
3. 🟠 **Validar el classificador d'ingredients amb productes reals** (`packages/domain`)
   - El conjunt daurat ja dona 0 falsos vegans i bloqueja la CI, però són 182 etiquetes netes. Des del 22-11-2026, `npm run eval:scan` també prova 21 productes reals d'Open Food Facts (19/21, 0 falsos vegans). Falta ampliar-lo amb sortida d'OCR (errors de lectura, paraules partides) i fotos pròpies a `eval/photos`.
   - Resolt el 22-11-2026: un origen vegetal declarat («lecitina de gira-sol», «E471 (palma)», «glicerina vegetal») ja no fa dubtós el producte (classificador `2026.11.3`).
   - Resolt el 21-12-2026: paraules catalanes d'origen animal que no reconeixia (gambes, musclos, sípia, pop, sobrassada, fuet, llonganissa, conill, mató, brossa, albúmina…), més la L-cisteïna com a dubtosa (classificador `2026.12.1`).
   - Resolt el 22-12-2026: repàs de paraules de carta en català i castellà (classificador `2026.12.2`). En una llista a part de 130 plats amb ingredients animals, els que sortien «probablement vegà» passen de 51 a 5, i les que faltaven s'hi han afegit després. Queden paraules que soles no diuen prou («paella», «brou», «pizza», «paté»), i decidir si un plat dubtós per a les regles ha de baixar també a les cartes, on avui només compten les paraules segures.
   - Resolt el 24-12-2026: paraules corrents que faltaven en alemany, italià i francès, el portuguès sencer, i «Desconegut» per a les llistes en un idioma que no cobrim (classificador `2026.12.3`). El gallec i el basc queden a mitges.
4. 🟠 **Pre-analitzar 100–500 cartes de Barcelona** perquè la primera visita trobi contingut a la memòria cau. `npm run preanalyze:menus` (dry run per defecte) ja tria i ordena els candidats; vegeu [`decisions.md`](./decisions.md) (28-11-2026).
   - Prioritat (no restricció): oberts, vegans, populars i de Sant Gervasi. OSM dona uns 250 llocs: per arribar a 500 cal ampliar-ho.
   - La memòria cau ja troba les cartes (22-12-2026). Falta desplegar-ho i executar `--run` per tandes contra l'API desplegada, segons la quota de Gemini.
   - Decidir com es tracten les franquícies (proposta: una carta per marca amb excepció per local).
5. 🟠 **Ampliar molt el catàleg de restaurants**, també amb locals que no són 100 % vegans *(Nils, 22-12-2026)*. Avui té 130 locals en 22 zones, tots 100 % vegans.
   - Separar **catàleg** (qualsevol local útil per a una persona vegana, amb la seva etiqueta: 100 % vegà, vegetarià, amb opcions veganes) de **destacats** (la vista inicial de la portada i el mapa). La resta del catàleg surt en cercar o en filtrar.
   - Destacats: fins a 10 per ciutat i fins a 20 a les grans o molt grans. Avui Barcelona en té 15, Copenhaguen 16 i la resta de ciutats grans 10.
   - Cada destacat ha de tenir imatge (ho comproven un test i `audit:pins`). Avui en tenen tots, però són d'arxiu i a 7 ciutats es repeteix la mateixa foto en dos o tres locals: calen fotos diferents i, si pot ser, del local mateix i amb permís.
   - Per decidir: si un local que no és 100 % vegà pot arribar a ser destacat (avui no: vegeu «Decisions fermes»), i quines fonts es fan servir (les que ja tenen permís, com Spinach, BVEG i PlantsPack, i OpenStreetMap).
   - L'anàlisi de cartes no pot suposar «local 100 % vegà» pel sol fet de ser al catàleg: avui `trustedRestaurantDiet` ho llegeix de `isVegan` i s'ha de mantenir així.
6. 🟡 **Supabase sense pauses**: de moment, el keep-alive reforçat (cada 4 hores, quatre taules). Si torna a avisar de pausa, opcions: Supabase Pro (~25 $/mes, quan es vulgui pagar) o una visita al tauler per reactivar-lo. El límit de 500 MB no és el problema: hi caben milers de cartes.
7. 🟢 **Acabar la seguretat als taulers**: executar a Supabase les migracions `202612220001_closure_reports.sql`, `202612220002_half_leaf_reviews.sql` i `202612230101_backup_restore.sql`, afegir HSTS i `X-Frame-Options` al lloc estàtic de Render i decidir si s'activa `MENU_SOURCE_RETENTION_DAYS=30`.
8. 🟠 **Fer que les edicions de fitxes i els restaurants afegits els vegi tothom**, amb límits per compte i un historial que permeti desfer-los (vegeu `decisions.md`, 22-12-2026). Avui no surten del dispositiu de qui els fa, encara que l'app digui «actualitzat».

9. 🟠 **Base de dades pròpia de l'escàner** *(proposta discutida amb en Nils el 23-11-2026; disseny a [`decisions.md`](./decisions.md), «Base de dades pròpia»)*: guardar productes i marques comprovats perquè una consulta repetida sigui instantània, igual i sense quota de Gemini, i una llista pròpia d'«usos animals amagats» per categoria (crin a l'arc del violí, clarificants del vi…).
10. 🟠 **Una carta escanejada porta a la fitxa del restaurant del mapa**: avui el QR d'una taula obre el lector de cartes a part. Identificar el restaurant i obrir la seva fitxa, amb la carta veganitzada si ja la tenim.
11. 🟡 **Lector de cartes: casos pendents** (`npm run eval:menus`, 22 enllaços a `eval/menu-links.json`): 6 de 11 cartes reals llegides i 10 de 10 no-cartes rebutjades el 24-11-2026. Fallen una carta molt llarga (més de 3 minuts d'anàlisi) i una web amb el certificat TLS mal configurat; la pàgina de Glovo no s'ha pogut mesurar.

### Fase 2 — Catalunya
12. 🟠 **Pàgines de ciutat prerenderitzades** (`/barcelona`, `/girona`, …) amb JSON-LD `Restaurant` i entrada al sitemap.
13. 🟡 **Glossari d'additius i ingredients** (`/glossari`), generat des de `ingredient-dictionary.ts`: contingut indexable i offline.
14. 🟡 **Instagram (`@vegan_tools`)**: publicar contingut i després enllaçar-lo al peu, a la capçalera i a `/recursos`.
15. 🟡 **Adhesius QR «Verificat per Vegan Tools»** per a locals 100 % vegans.
16. 🟠 **Taxonomia de tags i filtres, segona fase**: separar categories gastronòmiques d'atributs, unificar sinònims i aplicar-ho a dades, filtres i etiquetes (auditoria feta amb `npm run audit:cuisine-tags`).
17. 🟡 **Capa «Desats» al mapa** per a la llista «Vull anar-hi», amb sincronització al compte i accés des del perfil.
18. 🟠 **Accessibilitat (WCAG 2.2 AA): el que queda de l'auditoria del 22-12-2026**. Ja fet: diàlegs amb teclat, veredicte llegit en veu alta, noms i encapçalaments, i una prova que falla si apareix un error nou.
    - 🟢 Obrir un restaurant de la llista de resultats amb el teclat: avui és un `<li onClick>` i no s'hi pot arribar (`MenuReaderPage.tsx`). És l'únic error que impedeix fer servir el mapa.
    - 🟢 `useDialog` a `EditRestaurantModal`.
    - 🟡 Canvis que es veuen, pendents que en Nils els validi: contrast de grisos i verds, botons petits (esborrar la cerca, «Has oblidat la contrasenya?»), enllaç per saltar al contingut.
    - 🟡 Tema fosc: té textos gairebé invisibles. Arreglar-lo o no oferir-lo a la beta.
    - 🟡 Pins del mapa sense nom, llista de locals abans de cercar, i una prova amb un lector de pantalla de veritat (escenari exploratori G).
19. 🟠 **Racionalització de proveïdors de cerca** (`restaurant-search.ts`): de 4 proveïdors a un flux primari/secundari, mesurant cobertura abans i després.
20. 🟡 **Unificar `AddRestaurantModal` i `EditRestaurantModal`** en un sol formulari.
21. 🟠 **Mapa ràpid al mòbil** *(proposta, pendent que en Nils la validi: canvia el motor del mapa; cal tornar a mesurar quan s'apliqui l'ordre de fons preferit del 22-11-2026, perquè amb CARTO o Geoapify primer MapLibre només es carrega com a reserva)* (`RestaurantMap.tsx`, `MenuReaderPage.tsx`): en un mòbil de gamma mitjana el mapa triga uns 5 s a aparèixer i el fons uns 9 s (objectiu: 3 s). La pàgina `/map` descarrega 665 kB de JavaScript, i 290 kB són MapLibre. Passar a MapLibre sol (treure Leaflet, ~43 kB, i el pont `@maplibre/maplibre-gl-leaflet` 0.1.x) i mirar per què el contenidor del mapa espera. Cal reescriure pins, agrupació i finestres emergents, i provar-ho a mòbil.
22. 🟡 **Portada més lleugera** *(proposta, pendent que en Nils la validi)*: LCP de 3,7 s en un mòbil de gamma mitjana (objectiu: 2,5 s). Al paquet inicial hi ha el client de Supabase (diàleg d'inici de sessió), el classificador i les cartes curades, i la portada no els necessita per pintar-se.

### Fase 3 — Sostenibilitat
23. 🟠 **Sol·licituds a EA Animal Welfare Fund i ACE Movement Grants** amb dades d'ús reals de les fases 1 i 2.

---

## 🅿️ Aparcat

Sense data. No és una prohibició: es puja a «Després» quan tingui sentit.

**Escàner i productes**
- 🟡 **Repensar el resultat de l'escàner** *(Nils, 22-12-2026; més endavant)*: hi ha informació repetida. Als aliments n'hi ha prou de marcar en vermell els ingredients dins de la llista, sense repetir-los a part amb una creu. Cal estudiar totes les variants, perquè també hi surten roba, cosmètics, marques i activitats, que no tenen llista d'ingredients.
- 🟠 **Avaluador de productes vegans** *(Nils, 22-12-2026)*: valorar productes fets expressament per a vegans (la Beyond Burger, un formatge vegetal, un iogurt de soja…), no aliments que ja ho són de per si (un enciam). Serviria per saber quins valen la pena, no només si són vegans.
  - Proposta de criteris: gust, textura, preu i on es troba, amb valoracions de la comunitat com les dels restaurants. **(deduït)**
  - Per decidir: qui avalua (la comunitat, nosaltres o tots dos), com se sap que un producte és «especialment vegà» (les categories d'alternatives vegetals d'Open Food Facts poden servir de punt de partida) i si es barreja amb l'escàner (escanejar i veure'n la nota) o té pàgina pròpia.
  - Encaixa amb les «Alternatives veganes per a productes no vegans»: la millor alternativa seria la més ben valorada. Necessita abans la base de dades pròpia de productes.
- 🟠 Alternatives veganes per a productes no vegans des d'Open Food Facts (la càmera ja en suggereix de forma automàtica).
- 🟡 Llegir l'etiqueta de composició de la roba amb les regles deterministes (avui la roba es jutja per reconeixement automàtic).
- 🔵 Historial d'escaneig sincronitzat i base de dades global de productes.
- 🟡 Llegir els codis en un Web Worker, si en un iPhone real la previsualització de l'escàner va a batzegades (vegeu decisions, 2026-11-23).
- 🔵 Pel·lícules, sèries i videojocs: si la producció ha fet servir animals i si mostra activitats no veganes (menjar animals, muntar a cavall…). Fora de la primera versió.

**Mapa i restaurants**
- 🟡 Filtre «plats adaptables» a la cerca (necessita cobertura de cartes significativa).
- 🔵 Hubs curats fora de Catalunya: es mantenen els existents i només se n'afegeixen a petició d'en Nils (Copenhaguen, 2026-12-04).
- 🔵 Horaris en segon pla per reactivar «Obert ara» (cobertura > 90 %).
- 🔵 Sincronització opcional amb OpenStreetMap (OAuth 2.0).
- 🔵 Rajoles de Barcelona en local (PMTiles).

**Perfil i comunitat**
- 🟠 Estadístiques gastronòmiques avançades al perfil.
- 🔵 Estadístiques d'impacte personals i comunitàries.
- 🔵 Llistes públiques compartibles (`/lists`).
- 🔵 Gamificació, ambaixadors locals i recerca de HappyCow.
- 🔵 Moderador automàtic d'Espai Segur per a imatges pujades.

**Receptari** *(desactivat des del 22-11-2026, `apps/web/src/features.ts`)*
- 🟡 Ampliar el receptari de 13 a 30–40 receptes amb fonts acreditades i fotografies d'Espai Segur abans de tornar-lo a activar.
- 🔵 Fotografies pas a pas al Mode Cuina.

**Fins que el producte estigui més madur** *(Nils, 28-11-2026: de moment el focus és el producte, no la beta)*
- 🟡 **Perfils de Liberapay i GitHub Sponsors** *(ajornat fins que hi hagi usuaris a qui demanar diners; decisió d'en Nils, 22-12-2026)*, enllaçats des de `/about` i des de `/resources`, al costat de les entitats recomanades (vegeu [`funding/funding-options.md`](./funding/funding-options.md)).
- 🟡 Reclutar 20 persones de prova i fer 5 converses de feedback abans de planificar la fase 2.
- 🟠 API sense arrencades en fred (Google Cloud Run, o Render Starter si es vol pagar): vegeu [`decisions.md`](./decisions.md) («Hosting i base de dades»). Comprovar preus abans de decidir.

**Plataforma**
- 🔵 Aplicacions natives per a iOS i Android (Capacitor).
- 🔵 Subdominis o prefixos d'idioma per a SEO internacional.
- 🟡 Mida d'icones i etiquetes a la navegació mòbil.
- 🟡 Finestra del ping de manteniment de Render.
- 🟡 Redirecció geogràfica d'afiliats d'Amazon (OneLink), posposada fins que hi hagi trànsit públic.

---

## ⛔ Decisions fermes

- **Filtres d'al·lèrgies i anafilaxi: exclosos per seguretat mèdica.** L'app tracta la composició ètica vegana/vegetariana; no dona garanties d'al·lèrgens ni de contaminació creuada.
- **Destacats curats: 100 % vegans per contracte** (`isVegan: true`), validat per `npm run audit:pins`.

---

## 🛡️ Documents de Referència
- 🏛️ [`docs/architecture.md`](./architecture.md) — arquitectura, descoberta de cartes i jerarquia d'evidències.
- 💚 [`docs/values.md`](./values.md) — manifest ètic i carta de valors.
- 🧠 [`docs/decisions.md`](./decisions.md) — què es va decidir i per què.
