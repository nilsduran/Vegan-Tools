# Vegan Tools — Decisions vigents

Aquest document diu **com és el projecte ara**. El roadmap diu què toca fer; les issues, qui fa què. L'historial complet (116 entrades, de novembre a desembre de 2026, amb el què es va descartar i per què) és a [`decisions-historial.md`](./decisions-historial.md).

**Com s'usa**
- Aquí només hi ha el que està en vigor. Quan una decisió canvia, s'edita aquí i l'entrada anterior passa a l'historial amb la data del canvi.
- L'historial només es consulta quan hi ha un dubte sobre el passat: per què una cosa és com és, o si algú ja ho va descartar.
- Cada punt indica l'origen: **(Nils)** si ho ha dit ell, **(deduït)** si surt del codi o de documents antics i ningú ho ha confirmat, i la data de l'entrada de l'historial on es va decidir.
- Si una regla és en dubte o ja no es compleix al codi, es marca com a **(pendent)** i es mira abans de tocar-la.

---

## Cartes i lectura de menús

- **Com es llegeix una carta** (28-12, substituït per 29-12): el lector **copia** nom, preu i text (DeepSeek, o Gemini 3.1 Flash-Lite com a reserva); **Decision 2 jutja** cada plat mirant la foto o el text original; **GPT-6 Luna tradueix** després. Només si `OPENROUTER_API_KEY` és present; si falla un pas, la carta es llegeix com abans. **(Nils)** Historial: 29-12 «El lector en tres passos».
- **Els PDF que repeteixen la carta en un altre idioma** es treuen abans de llegir-los, per pàgines amb els mateixos preus. **(Nils)** Les cartes en PDF no es copien del text extret del PDF, sinó de la imatge. **(Nils, 29-12)**
- **La carta es llegeix en català si el web la té**, i en castellà o anglès si no. **(Nils, 28-12)**
- **Cap plat no es marca «Vegà» abans de la segona revisió**; «Vegetarià» i «No vegà» surten de seguida. En un local 100 % vegà no hi ha segona revisió. **(Nils, 23-12)**
- **Una lectura sense cap plat és un error**, i cada plat guarda la pàgina d'on ve. **(comprovat, 22-12)**
- **Si una secció no es pot obrir, la carta s'ensenya a qui l'ha demanada però no es desa per a tothom.** **(deduït, 29-12)**
- **Les pàgines d'una carta amb una secció per pàgina es llegeixen totes** (fins a 12). **(comprovat, 29-12)**
- **Només es comparteix la carta llegida d'un web que el servidor coneix** d'aquell local. Una carta curada només és del local que té el seu `id`. **(deduït, 22-12 i 25-12)**
- **El web d'un local curat no fa vegà un altre local** (27-12). **(deduït)**
- **Les cartes d'una marca comparteixen carta** si tenen la mateixa pàgina web, encara que el nom només afegeixi la ubicació («Ribs» i «Ribs Lleida»). Amb la pàgina pròpia d'un local, no. Un local amb carta pròpia la conserva. La clau de marca no porta el nom; `sameBrandName` el comprova en llegir la carta (`brand-menu.ts`). **(Nils, 30-12; l'efecte «Verd i Bo Express» és deduït)** Historial: 27-12 «Franquícies: una carta per marca».
- **Les regles de paraules s'apliquen cada vegada que es serveix una carta desada**, sense Gemini, i només poden baixar un plat. **(deduït, 26-12)**
- **La carta es torna a mirar al web només quan algú toca «Actualitza la carta».** Si el web dona els mateixos fitxers, no es paga cap IA. **(Nils, 29-12)**
- **Les cartes curades**: les 16 escrites al codi s'han esborrat; els plats surten de la carta llegida i desada. **(Nils, 29-12)**
- **Les cartes curades no diuen quan es van llegir** fins que ningú no les llegeixi de debò. **(Nils, 29-12)**
- **La segona revisió de plats vegans es fa per lots de 80** i es queda com està. **(deduït, 22-12 i 27-12)**
- **Els menús de festes no compten dins d'una carta normal**: se n'treuen les seccions. **(Nils, 28-12)** El menú de migdia no passa davant de la carta. **(Nils, 29-12)**
- **Les icones d'al·lèrgens**: si un plat del grup vegà porta la marca de llet, ou, peix o marisc al costat, passa a «no ho sabem». **(la regla, Nils; el dubte, deduït, 29-12)**
- **Una icona que només ha vist el model no fa vegà un plat dubtós.** La marca de vegà es busca al PDF, sense IA (`pdf-marks.ts`); només treu un «vegà», mai no en posa. **(deduït, 29-12)**
- **«Probablement vegà» és una opció de la pregunta de Decision 2**, no una certesa baixa. **(deduït, 28-12)**
- **La contaminació creuada no és un ingredient**: una freidora compartida o una nota de «possible contaminació creuada» no fan que un plat no sigui vegà o vegetarià; només compten els ingredients del plat. Els icones d'al·lèrgens es miren a part. **(Nils, 30-12)**
- **Lectures de carta a mitges**: després de llegir, es torna a mirar la carta i es demanen només els plats que falten. Si la comprovació falla, la carta es queda com estava. **(deduït, 27-12)**
- **Una «V» sense llegenda no vol dir vegà.** **(deduït, 28-12)**
- **En un local 100 % vegà tots els plats són vegans** i no cal classificar-los; el que ho fa vegà és el local. **(Nils, 28-12)**
- **Un plat que es pot fer vegà treient un sol ingredient fàcil** (un formatge per sobre, una salsa) se suggereix a l'app encara que la carta no ho digui, amb una etiqueta discontínua «Vegà sense formatge?» i una sola llegenda dalt de la carta. Mateix filtre que els adaptables; amb un filtre actiu, els suggerits surten al final de cada secció. No canvia el veredicte. **(Nils, 30-12)** Només en plats sense carn ni peix, i els proposa el pas de traducció del lector (o el lector de reserva). **(deduït, 30-12)** Substitueix la regla del 28-12; historial a `docs/decisions-historial.md`.

## Locals vegans i destacats

- **30-12-2026 · Els locals que no són 100 % vegans van a un catàleg a part** (`data/catalogue`, `CATALOGUE_RESTAURANTS`), no als curats: allà tots els plats es donen per vegans. Surten a la cerca i als filtres com a vegetarians o amb opcions veganes, i mai destacats. Els primers 17 (16 noms de Barcelona) són d'OpenStreetMap, consultat el 30-12-2026, sense comprovar web ni carta. **(Nils va triar quins; l'estructura és deduïda)**
- **Un local és 100 % vegà si és al catàleg, si ell mateix ho diu (`confirmed-vegan.ts`) o si ho corregeix algú amb compte.** L'etiqueta d'OpenStreetMap sola vol dir «amb opcions veganes». **(Nils, 29-12)** Ho substitueix part de la decisió del 27-12 que es basava només en OSM.
- **En un local vegà fora del catàleg, un plat que sembla de carn, llet o ou surt «Desconegut»**, no «No vegà». **(Nils, 27-12)** Sense ser una còpia d'OpenStreetMap.
- **El nom d'un local no fa dir mai «100 % vegà»**: «vegà» al nom vol dir, com a molt, «Carta mixta». **(deduït, 24-12)**
- **Un destacat ha de ser 100 % vegà i tenir imatge.** **(Nils, 22-12)**
- **Els destacats a l'inici són els de la ciutat, amb un màxim de 20 per ciutat a les grans.** **(Nils, 22-12)**
- **Tots els locals curats surten al mapa; els productes de l'escàner no.** **(deduït, 27-12)**
- **Ampliar el catàleg amb locals no 100 % vegans** és la issue 45 i no es fa ara. **(Nils, 22-12)**
- **Quan una cerca per nom ja té un local amb aquell nom a la llista, s'espera a Geoapify com a molt 1,5 s**, sense saltar-la: saltar-la fa desaparèixer resultats. **(mesurat, 29-12)**
- **La cerca de restaurants barreja Geoapify, Photon, Nominatim i la llista d'Overture (Catalunya i Andorra)**; la llista només es fa servir en cercar per nom. **(deduït, 29-12)**

## Fals «vegà» i classificació

- **30-12-2026 · Els usos amagats sí que es passen a la IA** per a cosmètics, neteja, roba, llar, medicaments i llaminadures (instruccions de l'escàner); en la resta de menjar i beguda, el que l'etiqueta o la carta no diu no fa dubtar. Substitueix la nota d'avui que deia que la llista no es passava. **(Nils; el text és deduït)**
- **30-12-2026 · L'avís de medicaments surt quan la llista parla d'«excipients»** i el resultat no és vegà, sense IA. La llista d'usos amagats no es passa a la IA: en els aliments només compta l'etiqueta, i les regles ja coneixen els ingredients que faltaven. **(Nils va demanar l'avís i va dir que no sabia si calia la resta; la manera és deduïda)**
- **30-12-2026 · Usos animals amagats (issue 52): només compta el que diu l'etiqueta als aliments.** En el vi, la cervesa, els sucs, el pa, la brioixeria i la fruita, un possible ús que no surt als ingredients (clarificants, L-cisteïna, cobertures) no canvia el veredicte; si surt escrit, sí. El carbó d'os del sucre no es té en compte. A les llaminadures sí que cal mirar-ho (gelatina). A cosmètica, roba i llar, sí. En medicaments, sí, amb l'avís que el veganisme és «en la mesura del possible i practicable» i la salut va primer (no en suplements ni cosmètics). **(Nils)**
- **30-12-2026 · Les regles coneixen més ingredients que abans passaven per vegans.** Pepsina, castoreum i bilis són d'origen animal; quall sense especificar (`rennet`, `présure`), E627, E631, E635, E640, quitosan, guanina, esqualè, queratina i proteïna de seda són dubtosos. **(deduït)**
- **El text escrit i els codis de barres els jutja Decision 2, no les regles** (29-12): una crida pregunta per tota la llista (el veredicte) i per cada ingredient (el que se subratlla). Les fotos (IA i regles), les cartes i les receptes no canvien. Si Decision 2 no respon, no surt cap «vegà» i no es desa. **(Nils)** Les regles endevinen i confonen idiomes. Per ingredients sol, en codis de barres només 2 de 21 vegetals sortien «vegà». **(mesurat)** El jutge de l'app: cap fals «vegà» en 143 textos i 97 codis de barres; surten «vegà» 40 de 43 vegetals en text i 17 de 21 en codis de barres. **(mesurat, `eval-judges.ts --final`)**

- **Un sol compte no pot pujar un local a vegà o vegetarià**, només baixar-lo. **(deduït, 23-12)** Pujar a 100 % vegà o tancar-lo demana dues persones. **(deduït, 22-12 i 23-12)**
- **Els productes escanejats es corregeixen per a tothom, cap amunt o cap avall**, també a «Vegà». Guanya l'últim canvi. **(Nils, 29-12)** S'accepta que un sol compte pugui crear un fals «vegà» fins que es desfaci.
- **Una etiqueta fotografiada la jutgen la IA i les regles juntes**: la IA copia la llista i diu quins ingredients són animals; si no entén les paraules, «Desconegut». **(deduït, 27-12)** Un idioma que no sabem llegir no és «Probablement vegà» (24-12).
- **Una etiqueta sense llista ja no agafa mai el veredicte de la IA** (27-12).
- **«Fals seitons» i «mock duck» són «Probablement vegà», mai «Vegà».** **(deduït, 29-12)**
- **La descripció pot explicar el nom** del plat (p. ex. «almond butter»), però no si parla d'una opció o alternativa. **(deduït, 29-12)**
- **Una marca de cosmètica que experimenta amb animals continua «No vegà»** encara que algú corregeixi el producte. **(deduït, 29-12)**
- **Les correccions de la gent tenen l'última paraula** sobre les regles i els models, en plats i en productes. **(deduït)**

## Escàner i productes

- **Quan Gemini es nega a copiar una etiqueta**, una segona crida curta demana només els ingredients animals i els dubtosos. Mai «Probablement vegà» sense llista. **(deduït, 27-12)**
- **Els productes amb un sol origen i una etiqueta vegana mostren el veredicte, i no es demana a la IA que jutgi els additius de doble origen** (E471 decideixen les regles). **(deduït, 27-12)**
- **Un producte vegetarià diu «No vegà» en gran**, i a sota que és vegetarià. **(Nils, 24-12)**
- **Les fotos i els enllaços no es corregeixen, de moment.** **(Nils, 29-12)**
- **No s'entrenarà cap model propi**: els generals ja saben què és animal. **(deduït, 27-12)**

## Avisos, correccions i dades de la comunitat

- **Corregir i avisar d'un plat mal classificat**: els avisos van a `dish_reports` sense compte, i es llegeixen des de Supabase. **(Nils, 29-12)** Un avís no canvia la carta; corregir per a tothom continua demanant compte. **(deduït)**
- **Qualsevol correcció de restaurants es desa com una entrada nova amb autor i data**, i la fitxa n'és la suma. **(deduït, 22-12)** La forma definitiva és pendent.
- **Les correccions i els restaurants afegits són per a tothom** (24-12).
- **Un local tancat** es marca amb dues persones en 180 dies, amb avisos a `venue_closure_reports`. **(deduït, 23-12)**
- **Els límits de peticions compten per `CF-Connecting-IP`**, no per `X-Forwarded-For`. **(deduït, 22-12)**
- **Els originals pujats s'esborren només amb `MENU_SOURCE_RETENTION_DAYS`**, perquè no es pot desfer. **(deduït, 22-12)**
- **Els comptes**: un compte no es fa servir per modificar res que vegin els altres sense iniciar sessió. Sense compte es continua podent llegir i analitzar cartes. **(deduït, 22-12)**
- **El cor és del plat, no de la visita** (**Nils**, #122): un per persona, restaurant i plat. Es posa des de la fitxa, la carta o el diari; cal compte, però no cap visita anotada, i treure el plat d'una visita o esborrar-la no el treu. La fitxa els compta sense noms i la ressenya diu els plats que han agradat a qui l'escriu. La fitxa i la carta només en posen als plats vegans; el diari, també als escrits a mà, però no als adaptables; l'API no ho comprova (**deduït**).

## Privacitat, legal i dades

- **Ser vegà o vegetarià no s'envia ni surt a les ressenyes**: es queda al dispositiu. **(deduït, 27-12)**
- **Cada ressenya té «Denuncia»**, que obre un correu a `support@vegantools.org`. Sense tauler de moderació. **(deduït, 27-12)**
- **Edat mínima: 16 anys per crear un compte; sense compte, cap límit.** **(Nils, 27-12)**
- **El registre de l'API no guarda la IP ni els paràmetres de l'adreça.** **(deduït, 27-12)**
- **La cerca de restaurants no guarda la ubicació de forma permanent**, i la IP no surt de l'API (22-12). **(deduït)**
- **Les còpies de seguretat es conserven tres mesos com a màxim.** **(Nils, 27-12)** `npm run backup` esborra les de més de 90 dies.
- **La clau pública de Supabase només serveix per iniciar sessió i per llegir les quatre taules de `supabase-keepalive.yml`.** **(deduït, 25-12)**
- **Les cartes curades i les ressenyes van amb el nom d'usuari del compte**, no el nom sencer. **(deduït, 25-12)** Dos comptes amb el mateix nom són pendents.
- **Les fotos d'una visita no es publiquen** i ja no es demanen al diàleg de visita. **(Nils, 24-12)**
- **Les dades de Gemini només van a empreses que no guarden res** (`zdr` a OpenRouter). **(deduït, 29-12)**

## Models i costos

- **Gemini** és el proveïdor de la cerca web (5.000 cerques al mes gratuïtes amb facturació). **(comprovat, 22-12)**
- **Els models es trien només a `gemini-models.ts`.** **(deduït, 22-12)**
- **Prepagament de Gemini amb límit diari a producció**; el límit és `GEMINI_DAILY_BUDGET_USD`. **(Nils, 22-12)**
- **Clau de Gemini**: la clau amb facturació és a Render i al `.env` de l'ordinador (no hi ha cap variable a Windows). **(Nils, 29-12)** El projecte amb saldo és a Render; el límit és `GEMINI_DAILY_BUDGET_USD`. Abans de gastar quota, cal dir el cost estimat.
- **Per triar un model nou**, la skill `triar-model` diu què cal comprovar. **(Nils, 28-12)**
- **Cap model no es comprova amb clau de producció sense avisar-ho prèviament i dir el cost.** **(Nils, 29-12)**

## Interfície i experiència

- **Demanar els fitxers del mapa des del principi (#193): provat i descartat (30-12).** Al web real, amb mòbil simulat, el mapa sortia 0,6 s abans però la primera pintada 0,7 s més tard (amb prioritat baixa, igual). Endarrerir el SDK del compte sol no hi guanyava res. **(Nils: no traslladar la lentitud; el descart, deduït)**
- **El disseny nou**: tots els colors i lletres a `tokens.css`; cap altre fitxer no en defineix de propis. **(deduït, 24-12)**
- **Els títols són amb EB Garamond.** **(Nils, 27-12)**
- **Iniciar sessió, crear un compte i recuperar la contrasenya són el mateix diàleg.** **(Nils, 27-12)**
- **La benvinguda va centrada, també al mòbil.** **(Nils, 27-12)**
- **Tres icones a la fitxa: «Hi he estat», «M'agrada» i «Vull anar-hi»**; quan ja hi has anat, la fulla es converteix en la teva nota. **(Nils, 25-12)**
- **Les pàgines per llegir** (Sobre, privacitat, condicions) fan servir una sola plantilla. **(Nils, 27-12)**
- **Els formularis**: afegir i corregir un local és el mateix formulari (`PlaceForm`). **(Nils, 27-12)**
- **El perfil té el diari i les ressenyes en dues pestanyes.** **(Nils, 27-12)**
- **La portada es diu «El dia a dia vegà, més fàcil».** **(deduït, 22-12)**
- **Tot diàleg nou fa servir `useDialog`**; el mapa i els diàlegs tenen accessibilitat per teclat. **(deduït, 22-12)** Pendent: `EditRestaurantModal`.
- **Una sola llista de cuines** (`apps/web/src/utils/cuisine.ts`) per al pin, les targetes, la fitxa i els filtres: 15 grups amb dibuix propi i coberts quan no se sap. Les paraules concretes (tailandès, indi, falàfel) porten el dibuix del seu grup; el thai no en té cap de propi i el sushi sí. Japonès també surt al filtre d'Asiàtic. Amanides i poke van als coberts. **(Nils, 30-12)**
- **Dibuixos de cuina**: realistes i amb colors propis, títols d'una sola cosa (sense «i»). **(Nils, 30-12)**
- **Filtres de cuina en dos nivells**: només els grups que hi ha a la zona (la cerca, o els destacats a menys de 20 km), se'n poden marcar uns quants, i les paraules concretes dels marcats surten a dalt. Sense cap paraula marcada, compta el grup sencer. **(proposat per l'agent, acceptat per en Nils, 30-12)**
- **Les cuines concretes es poden buscar** (tailandès, indi, falàfel) encara que no tinguin dibuix, al cercador principal i als filtres. **(Nils, 30-12)** Si els destacats de la zona no en tenen cap, el cercador principal busca locals a 5 km. **(deduït)**
- **Famílies i subcuines**: el kebab és una paraula d'Orient Mitjà (amb el dibuix del durum). L'ordre és per nombre de locals a la zona. En Nils les voldrà revisar més endavant. **(Nils, 30-12)**
- **Els colors dels pins**: daurat per a destacats, tres colors per a vegà, vegetarià i la resta. **(Nils, 22-12)**
- **Recursos**: una sola pàgina, amb imatges servides des de `public/images/resources`. **(Nils, 22-12)**
- **Els errors els veu qui fa servir l'app**: una pàgina que falla no tomba l'app (`PageErrorBoundary`). **(Nils, 23-12)**

## Idioma

- **Català si el navegador en té a qualsevol posició**, o el castellà com a primer; la resta, anglès. **(Nils, 27-12)**
- **Els horaris s'han de tornar a format OSM** quan entren, i el text en català i en anglès el genera el codi. **(Nils, 29-12)**
- **Les cadenes noves es tradueixen a `i18n.ts` (`ca` i `en`).** **(deduït, AGENTS.md §5)**
- **El vocabulari limitat (com els horaris) es tradueix per programa; el text lliure (plats, motius que escriu el model), amb IA i a la mateixa crida.** El motiu dels materials es desa en els dos idiomes (`reason` i `reasonCa`). **(Nils, 30-12)**

## Procés i organització

- **Una sola llista de feina**: les issues de GitHub, amb les etiquetes `ara`, `després`, `aparcat`, `en curs`. El roadmap no porta estat. **(Nils, 24-12)**
- **Les normes de branques i PR són a `AGENTS.md` §4.1**; les skills hi remeten. **(Nils, 24-12)**
- **Fusió automàtica per defecte**, sense permís, si passa la CI; excepcions per a migracions, ajustos a Render o Supabase i canvis visibles que no ha vist. **(Nils, 24-12)**
- **`main` no accepta res que no hagi passat la CI.** La suite sencera la passa la CI, no l'ordinador. **(Nils, 27-12)**
- **Màxim quatre feines obertes**, com a avís (`npm run feina`). **(deduït, 24-12)**
- **Abans de dir que una feina està acabada**, la CI ha de passar amb l'últim commit. **(AGENTS.md §4.2)**
- **Quan es treballa en dos xats alhora**, `E2E_PORT` evita que un provi el build de l'altre. **(comprovat, 23-12)**
- **Còpies de seguretat**: `npm run backup`, provades cada vegada que es fan. **(deduït, 23-12)**
- **Destacats i disseny**: el disseny de l'app és el que Nils ha aprovat a les maquetes. **(Nils, 22-12)**
- **Velocitat**: cap canvi de producte només per ser més ràpid sense comentar-ho abans amb Nils. **(Nils, 18-11, AGENTS.md §7)**
- **Ordre de feina**: primer el que funciona bé (cobertura, encert, robustesa), després les funcions noves. **(Nils, 27-12)**
- **Lleugeresa**: organització lleugera, sense Scrum. **(Nils, 16-11)**

---

## Pendent

- **Dos comptes amb el mateix nom d'usuari**: cal una taula nova i decidir què passa amb els repetits. **(Nils)**
- **Esborrar un compte**: la política promet eliminació permanent, però les còpies el conserven fins a tres mesos.
- **Festius** (`PH off`) es mostren però no compten per a «Obert ara».
- **Les fotos d'una visita** no es publiquen, i una foto de 4 MB no cap al dispositiu.
- **Les cartes que necessiten JavaScript o són imatges dins d'un web** encara no es llegeixen.
- **El lector de cartes**: les 116 cartes de Barcelona llegides amb l'antic lector s'han de tornar a mirar per icones d'al·lèrgens abans de publicar-ne més.

- **Cartes consultades per setmana (#148)**: es mira amb els comptadors que ja hi ha, sense dades d'usuari. Cada consulta de carta compta una vegada a `menus.cache.hit` (ja era desada) o a `menus.cache.miss` (cal llegir-la), i això inclou les dues rutes de cartes de restaurant. Consulta a Supabase (SQL Editor), últims set dies:
  ```sql
  select sum(count) as cartes_consultades
  from public.usage_counters
  where metric in ('menus.cache.hit', 'menus.cache.miss')
    and day >= current_date - 6;
  ```
  Limitació: un `miss` que després falla també compta; les cartes curades que el web mostra sense passar per l'API no compten. **(deduït, pendent de comprovar amb un recompte real)**
