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
4. 🟠 **Pre-analitzar 100 cartes de Barcelona** perquè la primera visita trobi contingut a la memòria cau.
5. 🟡 **Perfils de Liberapay i GitHub Sponsors** enllaçats des de `/about` (vegeu [`funding/funding-options.md`](./funding/funding-options.md)).
6. 🟡 **Reclutar 20 persones de prova** i fer 5 converses de feedback abans de planificar la fase 2.
7. 🟢 **Revisar tres punts de privacitat i seguretat abans de la beta** (trobats el 21-12-2026, vegeu `decisions.md`):
   - L'API envia la IP de cada visitant a `ip-api.com`, per HTTP sense xifrar, per calcular la ubicació aproximada (`apps/api/src/routes/location.ts`). Contradiu «no es comparteix amb tercers» (`AGENTS.md` §4.4) i el pla gratuït d'ip-api és només per a ús no comercial. Opcions: treure-ho i començar a Barcelona (o a la ciutat triada), o fer-ho al navegador amb el permís de geolocalització.
   - `trustProxy: true` fa que l'API es cregui el primer valor de `X-Forwarded-For`, i aquest el pot escriure qualsevol client: n'hi ha prou amb canviar-lo a cada petició per saltar-se els límits de peticions, inclosos els de les rutes que gasten quota de Gemini. Cal saber quants proxies posa Render davant de l'API i posar aquest número.
   - Qualsevol usuari registrat pot marcar un restaurant com a tancat per sempre (`POST /v1/restaurants/:id/edit`), i desapareix per a tothom. No cal moderació encara, però caldria que ho confirmessin dues persones o que es pogués desfer.
   - 🟠 Fer que les edicions de fitxes i els restaurants afegits els vegi tothom, amb límits per compte i un historial que permeti desfer-los (vegeu `decisions.md`, 22-12-2026). Avui no surten del dispositiu de qui els fa, encara que l'app digui «actualitzat». Va després de les branques `fix/security-hardening` i `fix/privacy-and-menu-cache`, que canvien els mateixos fitxers.
8. 🟠 **API sense arrencades en fred abans de la beta**: el pla gratuït de Render adorm l'API després de 15 minuts sense trànsit i la primera petició triga prop d'un minut. La RAM no és el problema (l'API ocupa uns 70 MB dels 512 MB).
   - *Sense pagar*: Google Cloud Run (escala a zero amb arrencades d'un o dos segons; el nivell gratuït cobreix de sobres aquest trànsit). Cal un compte de facturació i un `Dockerfile`.
   - *Pagant* (Nils no vol quotes mensuals de moment): Render Starter (~7 $/mes, no s'adorm, zero migració).
   - Comprovar preus a les pàgines oficials abans de decidir; vegeu [`decisions.md`](./decisions.md) («Hosting i base de dades»).
9. 🟡 **Supabase sense pauses**: de moment, el keep-alive reforçat (cada 4 hores, quatre taules). Si torna a avisar de pausa, opcions: Supabase Pro (~25 $/mes, quan es vulgui pagar) o una visita al tauler per reactivar-lo. El límit de 500 MB no és el problema: hi caben milers de cartes.

10. 🟠 **Base de dades pròpia de l'escàner** *(proposta discutida amb en Nils el 23-11-2026; disseny a [`decisions.md`](./decisions.md), «Base de dades pròpia»)*: guardar productes i marques comprovats perquè una consulta repetida sigui instantània, igual i sense quota de Gemini, i una llista pròpia d'«usos animals amagats» per categoria (crin a l'arc del violí, clarificants del vi…).
11. 🟠 **Una carta escanejada porta a la fitxa del restaurant del mapa**: avui el QR d'una taula obre el lector de cartes a part. Identificar el restaurant i obrir la seva fitxa, amb la carta veganitzada si ja la tenim.
12. 🟡 **Lector de cartes: casos pendents** (`npm run eval:menus`, 22 enllaços a `eval/menu-links.json`): 6 de 11 cartes reals llegides i 10 de 10 no-cartes rebutjades el 24-11-2026. Fallen una carta molt llarga (més de 3 minuts d'anàlisi) i una web amb el certificat TLS mal configurat; la pàgina de Glovo no s'ha pogut mesurar.

### Fase 2 — Catalunya
13. 🟠 **Pàgines de ciutat prerenderitzades** (`/barcelona`, `/girona`, …) amb JSON-LD `Restaurant` i entrada al sitemap.
14. 🟡 **Glossari d'additius i ingredients** (`/glossari`), generat des de `ingredient-dictionary.ts`: contingut indexable i offline.
15. 🟡 **Instagram (`@vegan_tools`)**: publicar contingut i després enllaçar-lo al peu, a la capçalera i a `/recursos`.
16. 🟡 **Adhesius QR «Verificat per Vegan Tools»** per a locals 100 % vegans.
17. 🟠 **Capa de santuaris i refugis al mapa** (`type: "sanctuary"`), amb pin propi, filtre i fitxa orientada a visita respectuosa, donacions i apadrinament.
18. 🟠 **Taxonomia de tags i filtres, segona fase**: separar categories gastronòmiques d'atributs, unificar sinònims i aplicar-ho a dades, filtres i etiquetes (auditoria feta amb `npm run audit:cuisine-tags`).
19. 🟡 **Capa «Desats» al mapa** per a la llista «Vull anar-hi», amb sincronització al compte i accés des del perfil.
20. 🟠 **Accessibilitat (WCAG 2.2 AA): el que queda de l'auditoria del 22-12-2026**. Ja fet: diàlegs amb teclat, veredicte llegit en veu alta, noms i encapçalaments, i una prova que falla si apareix un error nou.
    - 🟢 Obrir un restaurant de la llista de resultats amb el teclat: avui és un `<li onClick>` i no s'hi pot arribar (`MenuReaderPage.tsx`). És l'únic error que impedeix fer servir el mapa.
    - 🟢 `useDialog` a `EditRestaurantModal`.
    - 🟡 Canvis que es veuen, pendents que en Nils els validi: contrast de grisos i verds, botons petits (esborrar la cerca, «Has oblidat la contrasenya?»), enllaç per saltar al contingut.
    - 🟡 Tema fosc: té textos gairebé invisibles. Arreglar-lo o no oferir-lo a la beta.
    - 🟡 Pins del mapa sense nom, llista de locals abans de cercar, i una prova amb un lector de pantalla de veritat (escenari exploratori G).
21. 🟠 **Racionalització de proveïdors de cerca** (`restaurant-search.ts`): de 4 proveïdors a un flux primari/secundari, mesurant cobertura abans i després.
22. 🟡 **Unificar `AddRestaurantModal` i `EditRestaurantModal`** en un sol formulari.
23. 🟠 **Mapa ràpid al mòbil** *(proposta, pendent que en Nils la validi: canvia el motor del mapa; cal tornar a mesurar quan s'apliqui l'ordre de fons preferit del 22-11-2026, perquè amb CARTO o Geoapify primer MapLibre només es carrega com a reserva)* (`RestaurantMap.tsx`, `MenuReaderPage.tsx`): en un mòbil de gamma mitjana el mapa triga uns 5 s a aparèixer i el fons uns 9 s (objectiu: 3 s). La pàgina `/map` descarrega 665 kB de JavaScript, i 290 kB són MapLibre. Passar a MapLibre sol (treure Leaflet, ~43 kB, i el pont `@maplibre/maplibre-gl-leaflet` 0.1.x) i mirar per què el contenidor del mapa espera. Cal reescriure pins, agrupació i finestres emergents, i provar-ho a mòbil.
24. 🟡 **Portada més lleugera** *(proposta, pendent que en Nils la validi)*: LCP de 3,7 s en un mòbil de gamma mitjana (objectiu: 2,5 s). Al paquet inicial hi ha el client de Supabase (diàleg d'inici de sessió), el classificador i les cartes curades, i la portada no els necessita per pintar-se.

### Fase 3 — Sostenibilitat
25. 🟠 **Sol·licituds a EA Animal Welfare Fund i ACE Movement Grants** amb dades d'ús reals de les fases 1 i 2.

---

## 🅿️ Aparcat

Sense data. No és una prohibició: es puja a «Després» quan tingui sentit.

**Escàner i productes**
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
- 🔵 Capa d'esdeveniments i jornades a santuaris.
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
