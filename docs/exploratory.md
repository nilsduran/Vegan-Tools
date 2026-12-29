# Escenaris exploratoris

Proves **amb una persona al circuit**: un navegador visible i lent que et guia pas a pas, comprova el que pot un programa i et demana que jutgis el que no. No són al CI ni a `npm run check`; s'executen quan tu ho demanes, normalment només els de la zona del producte que estàs tocant.

## Quan fer-los servir

| Si toques… | Executa |
|---|---|
| cerca, mapa, filtres, fitxa, carta d'un local | `npm run explore -- --area search` |
| lectura de cartes | `npm run explore -- --area menus` |
| qualsevol cosa gran, abans d'una beta | `npm run explore` (tots, escriptori i mòbil) |

Escenaris existents: **A. Descobrir i decidir** (`discover-and-decide`: cerca, mapa, filtres, fitxa i carta). L'A s'ha de repetir per confirmar els arranjaments del 21-12-2026. Previstos: carta pròpia i publicar-la, escàner, sortir a menjar i apuntar-ho, aportar un restaurant, primera visita i compte, teclat i lector de pantalla.

## Com s'executen

Primer `npm run build` (com a l'E2E). Després:

```powershell
npm run explore -- --list                  # escenaris i àrees
npm run explore -- --area menus            # només els d'una àrea
npm run explore -- discover                # només els que contenen aquest nom
npm run explore -- --pace slow --step      # més lent, o cada pas espera el botó «Següent»
npm run explore -- --mobile                # un sol perfil (per defecte, tots dos)
npm run explore -- --live                  # proveïdors reals (Gemini, Geoapify…): gasta quota
npm run explore -- --unattended            # sense persona: comprova que els escenaris funcionen
```

Cada pas surt en una barra a baix amb què passa i què hauries de veure. Els passos que només comprova el programa avancen sols després d'uns segons (`--pace`; **Pausa** atura el compte enrere i **Salta** passa al següent). Els que acaben en una pregunta per a tu no tenen temporitzador: la pregunta és l'espera, tant de temps com et calgui. Amb `--step` tots els passos esperen el botó **Següent**. Quan toca jutjar, la barra et fa una pregunta de sí/no per a cada criteri (**Sí** vol dir que es compleix, **No** o **No ho sé**), amb un botó **Explica-m'ho** que diu què mirar i què compta com a sí o no, i un comentari opcional. L'escriptori s'obre maximitzat perquè la barra, que és a baix, no quedi fora de la pantalla. El que ha comprovat el programa en un pas (temps, botó Enrere…) surt a la barra mentre el pas es manté, amb ✔/✘ i el valor mesurat. El darrer pas és un **exploratori de 3 minuts amb un objectiu** i uns punts concrets per provar (l'escenari els defineix): té **Pausa** (el rellotge s'atura) i les notes es conserven encara que la pàgina es recarregui; serveix per jutjar el viatge, no per caçar errors de tota l'aplicació; si en veus un d'una altra zona, apunta'l només si és greu.

L'informe queda a `exploratory/reports/` (fora de git): criteris amb qui els ha jutjat, passos amb temps i captures, plats que el sistema ha donat com a vegans, escriptures bloquejades i les teves notes.

## Criteris

- **De codi** (`C1`…): els comprova el programa i mostren el valor mesurat. Només per al que es pot mesurar sense mirar: temps, navegació, errors.
- **De persona** (`C3`…): els jutges tu. Tot el que cal veure amb els ulls (si una etiqueta s'entén, si el filtre ha deixat el que toca, si la carta diu la font) és manual: un programa que ho dona per bo en mil·lisegons no et deixa comprovar-ho.
- **Transversals** (`T1`–`T4`), a tots els escenaris, automàtics: cap error de JavaScript, cap crida a l'API amb error de servidor, cap escriptura fora de la sandbox, terminologia del projecte («Carta», «No vegà», «Indicacions»).
- Si un pas no es pot fer, surt com a criteri `P<n>` fallit amb la captura de com estava la pantalla.

## Res no es desa

- L'API s'aixeca **amb magatzems en memòria** (sense Supabase, vagi el que vagi a `.env`) i **mai es reutilitza** una API que ja estigui en marxa.
- El navegador comença cada execució amb un perfil net.
- Qualsevol crida `/v1/` es redirigeix a la sandbox, encara que la build tingui una altra adreça. Qualsevol altra escriptura (inici de sessió de Supabase, per exemple) es **bloqueja** i surt a l'informe (`T3`); també durant l'exploratori.
- `--live` fa servir Gemini i Geoapify de debò (gasta quota), però tampoc desa res.

## Escriure un escenari nou

Un fitxer `exploratory/<nom>.scenario.ts` amb `scenario({...}, async (s) => {...})`. La capçalera diu objectiu, persona, àrees, precondicions i criteris; el cos són els passos. Mida i forma comunes a tots: **6–8 passos, ~10 minuts, 4–6 criteris** (com a mínim un de procés per pas clau, dos de finals, un d'ètic o de precaució i un de temps) i exploratori final. Un escenari ha de ser un viatge d'una persona que travessa diverses funcionalitats, no una funcionalitat sola. Mira `discover-and-decide.scenario.ts`.

- `s.step(títol, { shows, criteria }, async () => {...})`: un pas, anunciat i mantingut a pantalla.
- `s.check("C1", async () => {...})`: criteri automàtic; llança un error per suspendre'l o retorna una nota.
- `s.judge(["C3"], evidència?)`: demana a la persona que valori. Els criteris de persona porten `question` (sí/no, on «Sí» = es compleix) i `help` (què mirar), a més del `text` que va a l'informe.
- `s.mock(patró, dades)`: respon amb dades de prova (no fa res amb `--live`).
- `s.explore(3, { goal, tries })`: exploració amb un objectiu d'una frase i 3–4 coses concretes per provar.

Les dades de prova viuen a `exploratory/fixtures/` i són inventades (res d'imatges d'explotació animal).
