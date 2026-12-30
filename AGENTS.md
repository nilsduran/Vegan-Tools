# AGENTS.md — Vegan Tools Engineering & AI Guidelines

Aquest document estableix les directrius tècniques, els principis d'arquitectura, el flux de treball i les regles d'enginyeria per a qualsevol agent d'IA que col·labori en el repositori **Vegan Tools**.

---

## 🧭 1. Documents de Referència i Filosofia de Documentació

Per evitar la dispersió en múltiples fitxers obsolets o secundaris, el repositori concentra el coneixement clau en **4 pilars documentals actius**:

1. 🗺️ **Full de Ruta**: [`docs/roadmap.md`](./docs/roadmap.md), i les tasques a les [issues de GitHub](https://github.com/nilsduran/Vegan-Tools/issues)
   - El roadmap només té objectius i fases. Les issues són l'única llista de feina, amb les etiquetes `ara` (màxim 5), `després`, `aparcat` i `en curs`. El nivell de priorització (1–4) és al text de cada issue.
2. 🏛️ **Guia d'Arquitectura i Descoberta**: [`docs/architecture.md`](./docs/architecture.md)
   - Diagrames de flux, resolució de dominis amb IA, jerarquia d'evidències i principi de màxima precaució, seguretat SSRF i referència de l'API.
3. 💚 **Manifest Ètic i Carta de Valors**: [`docs/values.md`](./docs/values.md)
   - Principis morals antiespecistes, política estricta d'espai segur (tolerància zero amb imatges d'explotació animal) i privacitat zero-tracking.
4. 🧠 **Decisions vigents**: [`docs/decisions.md`](./docs/decisions.md)
   - Com és el projecte ara, per àrees, amb l'origen de cada regla (**Nils** o **deduït**). **Llegeix-lo abans de proposar canvis d'abast o de reobrir un tema.**
   - L'historial (què es va decidir, per què i què es va descartar, des de novembre de 2026) és a [`docs/decisions-historial.md`](./docs/decisions-historial.md). Només es consulta quan hi ha un dubte sobre el passat.

*(Tots els documents secundaris anteriors com `bugs.md`, `reliability.md`, `osm-audit-results.md` i `market-research.md` s'han integrat i eliminat per mantenir la documentació neta i sense duplicitats).*

---

## 🎯 2. Matriu de Priorització en 4 Nivells (Ordre d'Execució)

Qualsevol tasca, millora o correcció s'ha de classificar i abordar seguint aquesta jerarquia estricta de **Dificultat i Importància**:

```
🟢 NIVELL 1 ──> 🟡 NIVELL 2 ──> 🟠 NIVELL 3 ──> 🔵 NIVELL 4
(Quick Wins)     (Poliment)      (Arquitectura)   (Llarg Termini)
```

1. 🟢 **Nivell 1: Canvis petits i senzills però importants** (*Quick Wins d'Alt Impacte*):
   - Correccions immediates d'errors visuals o de classificació (ex: etiquetes 100% vegà a restaurants, salts de BottomSheet, protecció Safe Space d'imatges).
   - Màxim retorn per hora de desenvolupament: arreglen bugs crítics o inconsistències ètiques amb canvis de poques línies.
2. 🟡 **Nivell 2: Canvis petits i no tant importants** (*Poliment i Deute Tècnic Menor*):
   - Neteja de tipus TypeScript redundants, unificació d'esdeveniments mòbils (PointerEvents), centralització de cadenes i estils CSS.
   - Deute tècnic menor que millora l'ergonomia del codi sense alterar la lògica troncal.
3. 🟠 **Nivell 3: Canvis mitjans-grans importants** (*Arquitectura, Seguretat i Funcionalitats Clau*):
   - Optimització de paquets (code-splitting), protecció SSRF/DNS rebinding, i funcionalitats nuclears pendents (plats adaptables).
   - Requereixen disseny d'enginyeria i pla previ d'implementació.
4. 🔵 **Nivell 4: Canvis grans o molt grans però no prioritaris** (*Expansió Futura i Llarg Termini*):
   - Projectes de gran envergadura (unificació de base de dades SQL, mode fosc, mode cuina pas a pas, subdominis d'idioma).
   - Es posposen fins a la consolidació total dels nivells 1 a 3.

---

## 🏗️ 3. Arquitectura del Projecte (Monorepo)

- **`packages/domain`**: Tipus TypeScript, esquemes Zod i lògica pura de domini (classificació d'ingredients, esquemes de restaurants, etc.).
- **`apps/api`**: Servidor backend Fastify (Node.js/TypeScript) amb cerca de restaurants (Geoapify + Komoot Photon + Nominatim + Overpass), resolució de dominis oficials amb Gemini Search Grounding, OCR d'ingredients i memòria cau de cartes.
- **`apps/web`**: Aplicació web React + Vite + Leaflet + PWA, internacionalitzada (català/anglès) i optimitzada per a mòbil i escriptori.

---

## 📏 4. Regles de Treball i Bones Praxis

1. **Branques, PR i fusió** (aquest és l'únic lloc on s'expliquen; les skills hi remeten):
   - **Abans d'editar**: les issues diuen què cal fer (primer les `ara`); `npm run feina`, qui ho fa i quins fitxers toca cada branca. S'executa sol en començar cada xat i posa al dia la carpeta si és a `main` i no té canvis; si diu que han canviat les instruccions, torna-les a llegir. Treballa en un worktree propi, amb el número de la issue al nom de la branca (`fix/41-nom-curt`), i agafa-la: `npm run feina -- agafa 41`. Si ja està agafada, no la facis i digues-ho a en Nils.
   - **Issues**: una tasca, una issue, amb «Context», «Fet quan», el nivell i una etiqueta. Crea-la quan en Nils demana o accepta la feina; si és una proposta teva, pregunta-l'hi abans. Un canvi que es fa i es fusiona el mateix dia no en necessita. Són públiques: cap clau, dada personal, cost privat ni **vulnerabilitat sense corregir**, que es diu a en Nils en privat.
   - **Una tasca, una branca, una PR cap a `main`**. La descripció de la PR porta `Closes #41`, que tanca la issue en fusionar; si només en fa una part, `Part de #41`. La branca (`feature/*`, `fix/*`, `docs/*`) surt d'`origin/main` acabat d'actualitzar, no del `main` local: `git fetch` i `git switch -c fix/41-nom-curt origin/main`. Si pel camí surt una direcció nova:
     - amb el mateix objectiu: més commits a la mateixa branca;
     - independent: una branca nova des d'`origin/main`;
     - si depèn d'una branca encara no fusionada: espera que es fusioni. Si no pot esperar, pot sortir d'aquella branca, però només un nivell. La PR també apunta a `main` (la CI no s'executa si apunta a una altra branca) i es queda en esborrany fins que la primera hi sigui.
   - **Errors petits, agrupats**: els de la mateixa zona van en una sola branca i PR, amb un commit per error, i es tanca el mateix dia. Si un es complica, surt del grup perquè no aturi els altres. Els urgents (un fals «vegà», dades perdudes, seguretat) van sols. Si en trobes un mentre fas una altra cosa, no obris cap branca ni xat per a ell: si és de la mateixa zona, va a la teva branca en un commit a part; si no, digues-ho a en Nils i anirà al proper grup.
   - **Màxim quatre feines obertes, com a avís**: una feina oberta és una branca amb commits que encara no són a `main` (les de Dependabot no compten), o una issue `en curs`. `npm run feina` avisa si n'hi ha més. Abans de començar-ne una altra, digues-ho a en Nils i proposa quina es pot tancar (skill `organitzar`); si vol continuar igualment, continua. Un error urgent no espera.
   - **Branca al dia**: integra `main` a la teva branca (`git fetch` i `git merge origin/main`) quan reprens la feina i just abans d'obrir la PR o de marcar-la com a llesta. Resol-hi els conflictes, torna a passar les comprovacions del que hagi canviat i puja-ho. Amb `merge` i no amb `rebase`, perquè la branca ja és pujada i un altre xat la pot tenir.
   - **PR en esborrany des del primer commit, sense demanar permís**: `git push -u origin <branca>` i `gh pr create --draft --base main`. Així tothom veu la feina i n'hi ha còpia fora de l'ordinador. El repositori és públic: abans de pujar res, comprova que no hi ha claus, dades ni rutes personals, i no hi expliquis cap vulnerabilitat sense corregir.
   - **Fusió automàtica per defecte, sense demanar permís**: quan la feina està acabada, revisada (skill `tancar-tasca`) i al dia amb `main`, `gh pr ready` i `gh pr merge --auto --merge`. `main` està protegida: no s'hi pot pujar directament (tampoc com a administrador) i GitHub només fusiona si passen els cinc jobs de la CI (Typecheck, Tests, Audits, Production build, E2E). Un job que surt com a «skipped» compta com a passat: la CI se salta els que el canvi no pot trencar (vegeu `ci.yml`). Render desplega `main` sol.
   - **Excepció: quan falta una cosa que només pot fer o decidir en Nils**, perquè la CI no ho veu. La PR es queda en esborrany, la descripció ho diu en un apartat «Abans de fusionar» i se li demana. Si dubtes, és una excepció. Són:
     - una migració de Supabase per executar;
     - una variable o un ajust a Render, Supabase o un altre servei;
     - un canvi visible que ni ha demanat ni ha vist;
     - qualsevol altra cosa que aquest document digui que s'ha de parlar amb ell.
   - **Commits** atòmics, amb missatges clars en català o anglès que només descriuen el canvi. Ni els commits ni les PR porten cap línia d'atribució (ni `Co-Authored-By`, ni «Generated with…» ni el nom d'un model d'IA).
   - **Neteja**: si abandones la feina, o la PR fusionada no tanca la issue, allibera-la (`npm run feina -- deixa`). Un cop fusionada, esborra la branca local i el worktree. La branca remota s'esborra sola. Que una branca no tingui commits propis no vol dir que sobri: abans d'esborrar-ne una que no has creat tu, mira si el seu worktree té canvis sense desar o és en una altra branca, i si algun xat hi treballa o hi té feina pendent.
   - **Arxivar xats**: recomana a en Nils arxivar el xat, sense esperar que ho pregunti, quan la seva feina s'ha acabat o s'ha abandonat. Comprova-ho abans: cap PR oberta, cap canvi sense desar ni commit fora de `main`, cap programa en marxa i cap pregunta per respondre. Si queda una cosa pendent que només és al xat, primer proposa on escriure-la (una issue o la PR). Digues-ho un sol cop, al final de la resposta; l'arxiva ell, o tu si diu que sí.

2. **Cicle de Verificació, Recursos i Piràmide de Tests**:
   - **Comandes selectives per no malgastar recursos (temps/CPU)**:
     - **Canvis de tipus / esquemes**: Executar `npm run typecheck` (valida en segons sense aixecar entorns de test).
     - **Canvis en un sol component o fitxer**: Executar només el seu test específic (ex: `npx vitest run apps/web/src/pages/MenuReaderPage.test.tsx`).
     - **Desenvolupament continu**: Utilitzar `npx vitest --changed` (només re-executa els tests dels fitxers modificats a Git).
   - **Tests Unitaris vs Tests d'Integració Real**:
     - `npm test`: Suite unitària ràpida amb repositoris en memòria per validar la lògica interna del codi sense consumir quota externa.
     - `npm run test:e2e`: proves de navegador (Playwright) en un perfil d'escriptori i un de mòbil, amb l'escàner a través d'una càmera simulada i els pressupostos de velocitat. Necessita el build (`npm run build`) i, la primera vegada, `npx playwright install chromium`.
     - `npm run explore`: escenaris exploratoris amb una persona al circuit (navegador visible i lent, criteris de codi i de persona, informe). No és al CI ni a `npm run check`; s'executa a petició d'en Nils i només els de la zona que s'està tocant (`--area`). Res no es desa fora d'una sandbox en memòria. Vegeu [`docs/exploratory.md`](./docs/exploratory.md).
     - `npm run smoke:api`: comprovació real de l'API desplegada: que respon i que la base de dades accepta el que s'hi escriu.
   - **Estàndard de qualitat i velocitat**: [`docs/architecture.md` §8](./docs/architecture.md). Qualsevol funcionalitat que faci servir la càmera, la geolocalització o fitxers necessita una prova E2E als dos perfils; simular el component dins d'una prova de pàgina no compta. Si un canvi fa passar una ruta del seu pressupost de JavaScript, s'apuja el pressupost al mateix canvi i se n'explica el motiu.
   - **La suite sencera la passa la CI, no l'ordinador**: s'executa a cada pujada a una PR, també en esborrany, i `main` no accepta res que no la passi.
     - **En local**: `npm run typecheck`, els tests del que s'ha tocat i, si canvia la interfície, mirar-ho en mòbil i escriptori.
     - **Abans de dir que la feina està acabada**: que la CI hagi passat amb l'últim commit.
     - **Si falla un job**, repeteix en local només aquella prova. `npm run check` ho executa tot; fes-lo servir només si la CI no està disponible.

3. **Interfície, UX i Mapa**:
   - Prioritzar solucions lleugeres i estàndard (ex: `geo:` a mòbil, Google Maps a desktop).
   - Els controls i marcadors del mapa han d'estar perfectament ancorats amb `iconAnchor: [width/2, height]`.
   - La memòria cau de cartes descobertes (`RestaurantMenuCache`) s'ha de comprovar sempre abans de llançar anàlisis repetides per garantir respostes instantànies.
   - La cerca de restaurants ha de passar sempre la latitud i longitud actuals per garantir un biaix de proximitat suau sense forçar l'usuari a escriure el nom de la ciutat.

4. **Privacitat i Zero-Tracking**:
   - Cap dada de geolocalització o cerca no s'emmagatzema de manera permanent en perfils d'usuari ni es comparteix amb tercers.
   - No s'utilitzen cookies de rastreig ni analítiques invasives, complint amb la normativa GDPR sense necessitat de banners molestos de cookies.

5. **Internacionalització (i18n)**:
   - Qualsevol cadena nova d'interfície ha d'estar traduïda a `i18n.ts` (`ca` i `en`).
   - Usar la terminologia normalitzada: `Carta` (no "Menú"), `No vegà` (no "Carnista"), `Indicacions` (no "Com arribar").

6. **Conservar el context entre sessions**:
   - Abans de tancar una sessió on s'hagi pres una decisió no òbvia, actualitzar la regla afectada a `docs/decisions.md` (només l'estat vigent) indicant si ho ha dit l'usuari o si és una deducció. Si la regla anterior canvia, la seva versió passa a `docs/decisions-historial.md` amb la data del canvi.
   - Quan una tasca es completa, la PR en tanca la issue. El que quedi pendent va a una issue, no només a `docs/decisions.md`; els motius que calgui recordar, a la regla corresponent de `docs/decisions.md`. `docs/roadmap.md` només es toca si canvien els objectius o les fases, o per enllaçar una issue nova a la seva fase.
   - Si un document contradiu el codi, corregir el document a la mateixa sessió.

7. **Evitar Optimitzacions Prematures (Pushback Proactiu)**:
   - *Premature optimization is the root of all evil*: L'agent ha d'oferir pushback constructiu i dissuadir activament quan sorgeixi la temptació d'afegir complexitat innecessària abans d'hora (com filtres manuals d'ofensivitat de noms, sistemes de moderació massiva, esquemes hiper-complexos o micro-optimitzacions abans de tenir un problema o escala real). Prioritzar sempre la màxima senzillesa, el flux nuclear del producte i les necessitats reals i tangibles dels usuaris.
   - **Rendiment sense canviar el producte pel camí**: els objectius de velocitat (§8 d'`architecture.md`) serveixen per detectar regressions, no per justificar canvis. Cap canvi d'interfície, de servei o de proveïdor només perquè potencialment sigui més ràpid sense comentar-ho abans amb en Nils, amb la mesura que el justifica. Els arranjaments interns invisibles (repartir fragments del build, moure una funció a un altre mòdul) i els bugs sí que es poden fer.
