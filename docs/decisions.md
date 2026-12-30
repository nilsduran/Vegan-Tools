# Vegan Tools — Decisions vigents

Aquest document diu **com és el projecte ara**. El roadmap diu què toca fer; les issues, qui fa què. L'historial complet (116 entrades, de novembre a desembre de 2026, amb el què es va descartar i per què) és a [`decisions-historial.md`](./decisions-historial.md).

**Com s'usa**
- Una entrada per decisió no òbvia, la més nova a dalt. Tres o quatre línies; si cal més, enllaça.
- No s'esborra ni es reescriu: si una decisió canvia, s'afegeix una entrada nova que digui quina substitueix.
- Llegeix-lo abans de proposar canvis d'abast o de reobrir un tema.
- Cada entrada indica l'origen: **(Nils)** si ho ha dit ell, **(deduït)** si surt del codi o de documents antics i ningú ho ha confirmat.

---

## 2026-12-29 — S'esborren les cartes curades: eren inventades

- **Les 16 cartes escrites al codi s'esborren, amb tot el que les servia.** Els plats d'un local destacat surten, com els de qualsevol altre, de la carta que s'ha llegit d'ell i que és a la memòria compartida; si no n'hi ha, es llegeix del seu web en obrir-la. **(Nils, 29-12-2026)** Substitueix les dues entrades sobre cartes curades (la data i «només del local que té el seu `id`»).
- **No es corresponien amb les cartes reals.** Mad Mad Vegan té uns 50 plats i se n'ensenyaven 7, alguns que no hi són (Döner, Dirty Fries, Carrot Cake); a Desoriente, 12 dels 13 no existeixen; d'Alive se n'ensenyaven 7 d'unes desenes. **(comprovat als webs i PDF el 29-12-2026)** Vrutal i Blu Bar no s'han pogut obrir des del núvol.
- **El lector troba la carta de Mad Mad (PDF), Desoriente i Alive** a partir del web desat. No s'ha llegit cap carta amb la IA. **(comprovat)**
- **Els locals que només tenen Instagram, o cap web, es queden sense carta** fins que algú en pugi fotos o un PDF. **(deduït)**
- **L'enllaç de Gallo Santo passa a la pàgina de Gràcia**, que és on hi ha els plats; la portada no en té. **(comprovat)**
## 2026-12-29 — La cerca de restaurants té una llista pròpia, a més dels proveïdors

- **Cal trobar locals que ara no surten en buscar-los, amb canvis generals.** **(Nils)** El Restaurant Bella's (Diagonal, 640) serveix de prova i no s'ha d'afegir a mà ni ajustar res per ell.
- **S'afegeix la llista de locals d'Overture Maps de Catalunya i Andorra** (49.819, 2,9 MB al repositori): gratuïta, llicència CDLA-Permissive-2.0, sense clau ni migració. Les altres ciutats destacades queden per a més endavant. **(deduït)**
- **No substitueix Geoapify**: de 50 locals de Barcelona que Geoapify té, la llista sola en troba 29. Es barregen. **(mesurat)**
- **El que fallava a part de les dades:** «Restaurant X» enviava la paraula «restaurant» als proveïdors, i la cerca per nom a Geoapify només es feia si l'autocompletat no tornava res, que gairebé mai passa. Ara es fan les dues alhora, i cada cerca amb ubicació gasta dues peticions de quota. **(comprovat al codi)**
- **Després de desplegar-ho, moltes cerques trigaven uns 3,7 s** (sense ubicació, 1 s): la cerca per nom de Geoapify sol esgotar el temps. Si la llista ja té un local amb aquell nom, ja no es demana. **(mesurat; la causa, deduïda)**
- **La llista no es fa servir en «cerca en aquesta zona»**, només en cercar per nom. **(deduït)**
## 2026-12-29 — La carta es torna a mirar al web només quan algú toca el botó

- **Només amb el botó «Actualitza la carta».** **(Nils)** Es descarta llegir-les soles en obrir-les (era la recomanació de l'agent) i un repàs programat de totes.
- **Si el web dona els mateixos fitxers, no es paga cap IA** i només s'apunta la data de la comprovació. **(deduït)**
- **Una carta nova no substitueix la desada** si la desada es va revisar a mà o la va pujar una persona (les dels lots no tenen l'original desat), si hi falta un plat que algú havia corregit, si és molt més curta o si està a mitges. Qui l'ha demanada la veu igualment. **(deduït)** Les 62 de Barcelona, doncs, no es canvien soles: per canviar-les cal tornar-les a passar pels lots.

## 2026-12-29 — Les cartes curades no diuen quan es van llegir

- **Totes deien «1 de març de 2026», i és fals.** **(Nils)** Es treu la data i no se'n posa cap altra: `sourceCapturedAt` queda buit mentre ningú no n'hagi llegit la carta. **(deduït)**

## 2026-12-29 — Un producte escanejat es corregeix per a tothom, com un plat

- **Qualsevol compte pot corregir el veredicte i el motiu d'un codi de barres**, cap amunt o cap avall, també a «Vegà». Guanya l'últim canvi. **(Nils)** Substitueix la regla que una aportació no podia fer un producte més permissiu. **S'accepta** que un sol compte pugui crear un fals «vegà» fins que es desfaci, com amb els restaurants (24-12-2026). Es va descartar aturar-ho a «Probablement vegà», que era la proposta de l'agent.
- **Les fotos i els enllaços no es corregeixen, de moment.** **(Nils)** Una foto no té cap codi que la identifiqui quan una altra persona en fa una, i aquests resultats no es desen. **(deduït)**
- **La correcció es posa a sobre en respondre**, i el que es desa del producte continua sent el que diuen les fonts. `POST /v1/products/:gtin/evidence`, que la web no feia servir, escrivia sobre el producte i el canvi es perdia amb cada versió del classificador: s'ha substituït per `/correction`. **(deduït)**
- **En corregir, desapareixen els ingredients assenyalats que contradiuen el veredicte nou**, i l'origen diu «Corregit per una persona». **(deduït)**
- **Una marca de cosmètica que experimenta amb animals continua sortint com a «No vegà»**, encara que algú corregeixi el producte: és una comprovació de la marca, i no de la composició. **(deduït)**
## 2026-12-29 — Els horaris, en un sol format quan entren

- **Tot horari que es desa des del formulari o des del web d'un restaurant es converteix al format d'OpenStreetMap**, vingui en català, castellà o anglès. Si no s'entén sencer, el formulari ho diu i el del web no es desa. **(proposat per l'agent, acceptat per en Nils)**
- **El text en català i en anglès el genera el codi** a partir d'aquest format; no es tradueix res a mà. El formulari també ensenya l'horari en l'idioma de l'app. **(el primer, Nils; el segon, deduït)**
- **Si una part no s'entén, no es diu «Obert ara» ni «Tancat ara»**, i aquella part es mostra tal com ve. Abans `Mo-Fr 13.00-16.00` sortia com a tancat a les 14 h. **(proposat per l'agent, acceptat per en Nils)**
- **Una segona regla per al mateix dia el substitueix si les hores se superposen, i s'hi afegeix si no.** OpenStreetMap sempre el substitueix, però molta gent escriu el dinar i el sopar en dues regles. **(deduït)**
- **D'un text lliure d'un web només es desa l'horari si parla dels set dies**: sovint continua a la línia següent. **(deduït)**
- **Pendent**: els festius (`PH off`) es mostren però no compten per a «Obert ara», i l'hora continua sent la del dispositiu.

## 2026-12-29 — Els avisos de plats mal classificats van a la base de dades, sense compte

- **Es desen a `dish_reports` i no cal compte** (#146). **(Nils)** L'agent recomanava un correu a `support@vegantools.org`, com amb les ressenyes; es descarta. Es llegeixen a Supabase ([`dish-reports.md`](./dish-reports.md)): cap tauler ni notificació.
- **Un avís no canvia la carta.** Corregir un plat per a tothom continua demanant compte; l'avís és per a qui no en té o no sap la resposta. **(deduït)**
- **Corregir i avisar surten al mig de la pantalla, també al mòbil**, com la benvinguda. **(Nils)** Els altres diàlegs continuen a baix. **(deduït)**
- **No es desa res de qui avisa**, ni tan sols si ha iniciat sessió. A canvi, no se li pot respondre. **(deduït)**
- **El local i el plat surten de la carta que té el servidor**, no del que envia el navegador. Límits: 20 avisos per hora i connexió, i 200 al dia entre tothom, perquè ningú no ompli la base de dades. **(deduït)**

---
## 2026-12-29 — Linktree i les cartes amb una pàgina per secció

- **D'una pàgina d'enllaços (Linktree i semblants) només se segueixen els enllaços que diuen que porten a la carta**, i mai cap del mateix servei. Dels 8 Linktrees de restaurants provats, 7 acabaven en un article del blog de Linktree i un en una pàgina d'accés de Google. Ara un porta a la carta, un a una carpeta de Drive que no es pot llegir i 6 diuen que no se n'ha trobat cap. Un d'aquests la té a Canva, que tampoc no es pot llegir. **(comprovat)**
- **Si la carta té una pàgina per secció, es llegeixen totes** (`/carta.html` i `/carta/paelles.html`), fins a 12; amb més, solen ser les fitxes dels plats. L'Alqueria passa de 8 preus a 63. **(deduït; la mesura, comprovada)**
- **Si una secció no es pot obrir, la carta s'ensenya a qui l'ha demanada, però no es desa per a tothom.** **(la #142; com es fa, deduït)**
- **Una carta sense preus passa davant de la portada** si l'adreça diu que és la carta i té més text. A UDON es llegia la portada. **(comprovat)**
- **Mesura**: en 178 adreces de les 116 cartes desades, abans i després, no se'n perd cap. No s'ha llegit cap carta amb la IA. **(mesurat)**

## 2026-12-29 — Una icona que només ha vist el model no fa vegà un plat dubtós

- **El *Som tam* de Thai Barcelona sortia «marcat a la carta» i no ho està**: només porta les icones de sense gluten i picant, i el PDF té el text dibuixat, així que `pdf-marks.ts` no hi pot respondre. **(comprovat a la carta)**
- **En fotos i PDF, un plat que sovint porta alguna cosa animal passa a «Desconegut»** si la icona no s'ha trobat al fitxer i la carta no diu «vegà» amb paraules. El *som tam* entra a la llista d'aquests plats. **(proposat per l'agent, acceptat per en Nils)**
- **Què s'hi perd**: unes croquetes que només portin la icona de vegà, en una foto, també surten «Desconegut». **(acceptat per en Nils)**
- **Límit**: un plat que no és a la llista encara depèn del que hi vegi el model. No s'ha provat la lectura sencera amb la IA. **(deduït)**

## 2026-12-29 — La marca de vegà, buscada en el dibuix del PDF

- **El jutge s'inventa marques.** De 81 plats «vegans» de vuit cartes en PDF, 5 no porten la marca: el *Som tam* de Thai Barcelona, les *Braves de moniato* (vegetarianes i amb ou) i el *Poke de falàfel* d'A Vocados, i les *Trufas* i l'*Ensalada* d'Aruku. Canviar-li la pregunta no ho arregla. **(mesurat)**
- **La icona es busca en el PDF mateix, sense IA** (`pdf-marks.ts`): la que la llegenda té al costat de «vegà», per la forma i, si la de vegetarià és el mateix dibuix, pel color. També val per a asteriscos. **(proposat per l'agent, acceptat per en Nils)**
- **Només treu un «vegà», mai no en posa.** Si la carta marca els plats vegans i aquest no porta la marca, passa a «Desconegut», tret que el nom o la secció diguin que és vegà. **(la comprovació, Nils; l'excepció, deduïda)**
- **Mesura**: respon en 4 de 29 PDF, i a les parts que s'han mirat a mà encerta els 174 plats comparats. Atrapa 4 dels 5 errors. S'ha fet mirant aquestes mateixes cartes: no n'hi havia cap altra amb icones que es poguessin llegir. **(mesurat)**
- **Límits**: no pot dir res d'una foto, d'un PDF amb el text dibuixat (Thai Barcelona) ni d'una llegenda amb una icona diferent de la dels plats (Boa-Bao). Per això la #142 continua oberta.
- **Descartat de moment: un segon model que miri les icones.** Gemini 3.1 Flash-Lite atrapa 3 dels 5 errors, no els d'A Vocados, i no és estable. **(mesurat; les repeticions van quedar a mitges)**
## 2026-12-29 — Locals de Barcelona confirmats

- Dels 27 que quedaven per mirar, 13 es declaren vegans a la seva web, carta o perfil propi i passen a `confirmed-vegan.ts`; en total n'hi ha 18 fora del catàleg. El perfil propi de xarxes compta com la web. Els directoris i la premsa, no. **(deduït)**
- Els altres 14 continuen «amb opcions veganes»: no s'hi ha trobat cap declaració pròpia, o sembla que han tancat.

---

## 2026-12-29 — Plats vegans que les regles rebaixaven

- **La descripció pot explicar el nom**: «Nutter Butter» amb «almond butter», o «Pollo BBQ Veggie» amb «vegan chicken», ja no baixen. No val si la descripció porta res d'animal, ni si parla d'una opció, un extra o una alternativa: «Vegan chicken option» no fa vegà el plat. **(deduït)**
- **«Fals seitons», «mock duck»: «Probablement vegà», mai «Vegà».** El fals cranc sovint es fa amb peix. **(deduït)**
- **«Vegan coconut feta cheese» és un sol formatge vegà**, i «pistachio cream» es llegeix com ja es llegia «crema de pistacho». **(deduït)**
- **Mesura**: de 9.563 plats desats, les regles en deixen de rebaixar 20. Llegits un per un, 19 són correctes; l'altre, un croissant de crema de festuc, ja no el baixa la paraula «cream» i el decideix el jutge. **(mesurat)**
## 2026-12-29 — OpenStreetMap sol no fa cap local 100 % vegà

- **Miquetes Màgiques té `diet:vegan=only` i serveix peix.** Un local és 100 % vegà si és al catàleg, si ho diu ell mateix (`confirmed-vegan.ts`) o si ho corregeix algú amb compte. L'etiqueta d'OpenStreetMap sola vol dir «amb opcions veganes». **(Nils)**
- **Primer se sap què és el local i després es llegeixen els plats**: la carta sola pot confondre. Per això les cartes dels confirmats es llegeixen com les d'un local vegà. **(Nils)**
- La confirmació es fa a mà; la carta no confirma res automàticament. A Barcelona n'hi ha cinc de confirmats fora del catàleg, i la resta d'etiquetats a OpenStreetMap queden pendents de mirar. **(deduït)**
- Substitueix la part de la decisió del 28-12-2026 que no aplicava dubtes als locals que només consten a OpenStreetMap.

---

## 2026-12-29 — Segona poda d'issues, abans de la beta

- **Sis issues tancades.** El tema fosc (#48) i el mapa accessible (#50) s'ajunten a la #49. Els escenaris exploratoris (#55) es fan quan es toca la zona. Els locals desats al mapa (#61), el glossari (#64) i el resultat sense repeticions (#73) passen a «Idees sense issue». **(proposat per l'agent, acceptat per en Nils)**
- **Quatre de noves**: un fals «vegà» per revisar (#145), avisar d'un plat mal classificat (#146), cartes que caduquen (#147) i comptar les cartes consultades (#148). **(proposat per l'agent, acceptat per en Nils)**
- **A `ara`**: #42, #145, #117, #142 i #146. **(proposat per l'agent, acceptat per en Nils)**

---

## 2026-12-29 — Les icones d'al·lèrgens, amb el lector nou

- **Es pregunta a part si un plat del grup vegà té al costat la marca de llet, ou, peix o marisc.** Si la té, passa a «no ho sabem», encara que la carta en digui «vegà». A Indian Herbs, Decision 2 ja treia del grup vegà 6 dels 7 plats amb la icona de lactis; el que quedava és «Cheela (Vegano)». **(la regla, Nils; el dubte, deduït)**
- **Va dins la segona consulta que ja es feia**, i en fotos i PDF també es fa pels «probablement vegà». En 7 cartes, només baixa aquest plat. Preguntar en una sola opció si la carta es contradiu no el trobava. **(mesurat)**
- **Si no se'n pot saber la resposta, un plat no surt com a «vegà»**, sinó com a «probablement vegà». **(deduït)**
- **El menú de migdia no passa davant de la carta**, com els de festes. **(Nils)**
- **Substitueix la PR #137**, que feia el mateix amb una pregunta més al lector antic. El lector antic, que només queda de reserva, no mira les icones. **(deduït)**
- **Límit**: en un web, les icones que són imatges no arriben al text i no es comproven. **(vist al codi)**

---

## 2026-12-29 — El lector en tres passos, dins l'app

Posa en pràctica l'entrada següent. **(Nils)** Només s'activa amb `OPENROUTER_API_KEY`; sense la clau, o si un pas falla, la carta es llegeix com abans.

- **Qui fa què**: DeepSeek copia, Decision 2 jutja i GPT-6 Luna tradueix. No es fa la «primera versió tot amb Gemini» que es proposava, perquè DeepSeek costa menys. Gemini 3.1 copia els PDF i les fotos amb un costat de menys de 700 píxels, i així no cal cap eina per convertir PDF ni ampliar fotos. **(Nils; el repartiment, deduït)**
- **Prova amb 26 locals a l'atzar de fora de Barcelona**: d'11 se'n va obtenir algun document, i se'n van llegir 10 que no s'havien llegit mai. 6 eren cartes o llistes de plats; 4 eren portades o pàgines sense carta, i el lector les rebutja per 0,02 centaus o menys. Cap fals «vegà» clar a les 5 que es van llegir amb el procés nou. **(mesurat; revisades per l'agent)**
- **Cost**: de 0,06 a 0,28 centaus les quatre cartes d'una pàgina o en text, i de 4 a 15 segons. Els PDF llargs són una altra cosa: 2,7 centaus un de 17 pàgines, i 6 un de 16 que repetia la carta en diversos idiomes, que es va tallar i es va haver de tornar a llegir. **(mesurat)**
- **Una carta repetida en diversos idiomes es copia una sola vegada.** Amb aquesta instrucció, el PDF de 16 pàgines es copia sencer (102 plats) per 0,6 centaus; no s'ha tornat a jutjar. En 15 fitxers més, el canvi només treu «Patatas» d'una carta, a part de bases, salses i avisos. **(mesurat)**
- **Les pàgines d'un PDF que repeteixen la carta en un altre idioma es treuen abans de llegir-lo**, per no pagar-les a cada pas. **(Nils)** Es reconeixen perquè tenen els mateixos preus, sense IA. En 10 PDF reals, treu 10 pàgines de 16 i 4 de 6 als dos que en repeteixen, i cap als altres. El Fornet passa de 6,0 a 1,1 centaus. **(mesurat)** Demana la llibreria `unpdf`, sense dependències. **(deduït)**
- **No es copia del text del PDF**, tot i costar la meitat: amb columnes barreja les seccions, i en un cas enganxa el «vegà» d'un plat al nom del següent, que porta pollastre. **(comprovat)**
- **Drex Max v2.5 no substitueix Decision 2.** Amb les mateixes cartes i tres passades, cap fals «vegà» i 0,05 centaus la carta, però troba 29 plats vegans de 57 (Decision 2, 53). Dubta en hummus, falàfel i patates. Amb una pregunta més senzilla i el llindar més favorable arriba a 46. **(mesurat; la decisió, deduïda)**
- **Tradueix GPT-6 Luna i no DeepSeek.** **(Nils)** En 50 plats a l'atzar de 5 cartes, puntuats sense saber de quin model eren, Luna treu 98 en anglès i 99 en català; Gemini 3.1, 99 i 99; DeepSeek, 92 i 92; Gemma 4, 96 i 51; Haiku 5.5, 76 i 57. En una carta en tres idiomes DeepSeek deixava el nom anglès en castellà i anglès les 6 vegades, i Luna cap de 2. Costa 0,09 centaus per carta en lloc de 0,05. **(mesurat; puntuat per l'agent)**
- **Les cartes només van a empreses que no guarden res** (`zdr` a OpenRouter), perquè el text de privacitat ho promet. **(deduït)**
- **No es tradueix abans de jutjar, ni alhora que es copia**: dels 4 plats vegans que Decision 2 no troba, 3 ja tenen el nom en anglès, i un error de traducció podria acabar en un fals «vegà». **(comprovat; la decisió, deduïda)**
- **Quin pas costa més**: en els 10 documents de la prova, comptant el cost de Luna per plat, uns 0,5 centaus per carta aprofitada. Copiar amb Gemini és el 36 %, jutjar el 31 %, traduir el 26 % i copiar amb DeepSeek el 7 %. Un sol PDF llarg és més de la meitat del total. DeepSeek no va fallar en cap dels 7 documents que li tocaven. **(calculat amb costos mesurats)**
- **Luna no copia els PDF**: ho fa bé, però costa el mateix que Gemini 3.1 en tres PDF (1,28 i 1,30 centaus) i triga més. **(mesurat)**
- **Les regles antigues rebaixen plats marcats com a vegans**: «almond butter», «vegan coconut feta cheese» i «fals seitons» surten amb mantega, formatge i peix. No es treuen, perquè també aturen errors del jutge; cal arreglar el classificador. **(deduït)**
- **«La carta l'indica com a vegà» es pregunta a part**, només dels plats que surten vegans, perquè Decision 2 no dona motius i una croqueta només es creu vegana si la carta ho diu. **(deduït)**

---

## 2026-12-28 — Els lots de Claude: locals vegans confirmats, català i plats adaptables

- **En un local 100 % vegà, tots els plats són vegans.** **(Nils)** Fora del catàleg, només si el local mateix se'n declara (`confirmed-vegan.ts`, amb la font de cada un): l'etiqueta d'OpenStreetMap també la té Miquetes Màgiques, i la seva web només parla d'«opcions veganes». **(comprovat; la condició, deduïda)**
- **La carta s'agafa en català quan la web la té**, si ensenya tant de la carta com l'altra. De 46 locals de Barcelona llegits en castellà, uns 23 la tenen. **(Nils; mesurat)**
- **Els menús de festes tampoc no compten dins d'una carta normal**: se'n treuen les seccions. **(Nils)** Cinc cartes en portaven.
- **Als lots, també es diu quan un plat seria vegà traient un sol ingredient fàcil**, amb un avís que la carta no ho diu. **(Nils)** A l'app no: allà les instruccions només accepten el que diu la carta.
- **Una «V» sense llegenda no vol dir vegà.** Can Capablanca la posa en una coca amb beixamel. Aquestes cartes s'han apartat. **(deduït)**
- **Les 116 cartes d'aquests lots no s'han de publicar sense tornar-ne a mirar les icones d'al·lèrgens**: es van llegir abans de la regla del 29-12-2026. **(deduït)**

---

## 2026-12-28 — Com es llegeix una carta: el lector copia i Decision 2 jutja amb la carta davant

Substitueix la proposta de l'entrada següent. Encara no s'ha canviat res a l'app; pendent que en Nils ho aprovi.

- **Tres processos comparats** amb 7 cartes noves (4 webs, 2 en foto i un PDF), sense provar totes les combinacions. **(Nils: tres com a molt; la tria, deduïda)**
  1. *Un sol model ho fa tot*: dona falsos «vegà» amb els dos lectors, com un «Veg. Korma» marcat «opció vegana».
  2. *El lector jutja i Decision 2 revisa el text copiat*: cap de clar, però troba menys plats vegans, i si el lector s'equivoca de secció el revisor també.
  3. *El lector només copia nom, preu i text, i Decision 2 jutja tots els plats veient la foto o el text original*: cap fals «vegà» clar i més plats vegans. **És el proposat. (mesurat)**
- **Lectors empatats en el tercer procés**: 60 plats vegans o probables cadascun. DeepSeek V4.1 Flash 1214 surt a uns 0,2 centaus per carta amb la revisió inclosa i Gemini 3.1 Flash-Lite a uns 0,4. DeepSeek va copiar més plats en dues cartes (54 i 74, contra 51 i 54). Dues passades de DeepSeek i una de Gemini. **(mesurat)**
- **Les fotos petites s'amplien abans de llegir-les.** El que dèiem que DeepSeek inventava en una foto borrosa venia d'enviar-la a 490 píxels d'ample; al doble, la llegeix bé. **(mesurat)**
- **«Probablement vegà» és una opció de la pregunta, no una certesa baixa.** Sense aquesta opció, el revisor contestava «no ho sé» a l'hummus, el falafel i les patates fregides. Les probabilitats només fan de llindar. «Vegà si ho demanes» també és una opció pròpia. **(mesurat)**
- **Drex Max v2** és més barat que Decision 2, però en tres de quatre maneres de preguntar va donar per probablement vegà un pad thai amb «nam pla», i només admet 16 preguntes per petició. **(mesurat)**
- **Primera versió proposada: tot amb Gemini** (3.1 Flash-Lite copia i tradueix, Decision 2 jutja). Llegeix PDF sencers (dos provats, sense cap fals «vegà» clar), mentre que per a DeepSeek l'API hauria de convertir-los en imatges i ampliar fotos, i avui no té cap eina per fer-ho. **(comprovat; la proposta, deduïda)**
- **Decision 2 es queda per jutjar.** Comparat amb 12 models de decisió més d'OpenRouter en aquest mateix procés (7 cartes, 57 lectures de plats vegans): Decision 2 en troba 53 i cap fals «vegà», dues vegades, per 0,13 centaus la carta. Guardian 1 Decider costa cinc vegades menys, però en tres passades va dir «vegà» d'un cheesecake cada cop i en va trobar entre 47 i 52. Drex Max v2 no n'erra cap, però en troba 49 i costa igual. Els altres erren, perden més plats o no accepten bé les fotos. En quatre cartes més, Guardian i Drex coincideixen gairebé del tot amb Decision 2. Escurçar el text de les opcions estalvia un 20 % i perd quatre plats. **(mesurat; les etiquetes les ha posat l'agent)**
- **Traduir és un pas a part, i costa tant com llegir**: de 0,3 a 0,5 centaus per a 40 o 60 plats amb Gemini 3.1, que ho fa bé. DeepSeek costa unes quatre vegades menys i també tradueix bé, amb algun castellanisme. Fallava pel format que se li demanava: quan un plat no tenia descripció, escrivia un sol guió en lloc de dos. En JSON, tots els plats són complets en 6 de 6 lectures. **(mesurat; la qualitat, mirada en una mostra)**
- **Els originals es continuen desant.** 61 cartes ocupen 19 MB, i són fitxers a part de la base de dades. Amb 1 GB gratuït n'hi caben unes 3.000. Falta esborrar l'original antic quan una carta es torna a llegir. **(mesurat; esborrar l'antic, deduït)**
- **On es perden més cartes és abans de llegir-les.** De 107 locals de Barcelona sense web a OpenStreetMap, se n'ha trobat web per a 42 i carta aprofitable per a unes 22. De les altres 20: 4 webs rebutgen els servidors, 3 no s'obren, 3 no tenen carta i 10 només en donen una part o cap plat. Sis dels deu webs que «no s'obrien» es van obrir en un altre intent, i l'app no ho torna a provar. No se saltarà cap bloqueig. **(mesurat; no saltar-los, deduït)**
- **Primer, els passos on es perd més**, no l'últim 1 % dels que ja van bé. **(Nils)** Èxit de cada pas amb aquests 107 locals: trobar el web 39 %, obrir-lo 69 % (83 % si es torna a provar), treure'n una carta aprofitable 63 %, copiar-la 94–100 %, trobar-hi els plats vegans 93 %. En total, un 21 % dels locals. **(mesurat)**
- **Overture Maps no serveix per trobar més webs.** Dels 65 locals sense web, en proposa per a 21, i només 1 és del local i té la carta. 10 locals tenen un domini que ja no existeix, 3 webs són buits o en venda, 2 dominis ara són pàgines de joc, 4 són d'un altre lloc i 1 ens rebutja. Gemini troba gairebé tots els webs vius; dels altres locals, alguns poden haver tancat. Foursquare demana un compte i no s'ha provat. **(mesurat)**
- **Un domini antic pot haver canviat d'amo**: que un directori digui que és el web d'un local no vol dir que encara ho sigui. **(comprovat)**
- **Dels 13 webs oberts sense carta aprofitable, 5 sí que la tenen.** Una ja es llegia bé (els preus no porten «€»). Les altres 4 es troben ara amb regles generals: se segueix la pàgina de comandes en línia, es llegeixen els productes que van dins les dades de la pàgina, i una sèrie d'imatges numerades en una pàgina de carta en són les pàgines. A més, un horari «11.00 - 03.00» ja no compta com a preus, i un web que falla es torna a provar una vegada; un que ens rebutja, no. 3 més només es veuen amb un navegador, 1 la té en una altra plataforma i 4 no la publiquen. **(comprovat)**
- **La cerca de Google és el pas més car quan s'acaba la quota gratuïta** de 5.000 al mes: 14 dòlars per 1.000, uns 1,1 centaus per local. Cal recordar els locals on no s'ha trobat res per no tornar-los a buscar cada vegada. **(mesurat; recordar-ho, deduït)**
- **Què queda per resoldre**: les taules d'al·lèrgens es llegeixen malament, i un plat amb salsa ponzu va sortir «probablement vegà» quan sol portar peix. Les etiquetes les ha posat l'agent. **(mesurat)**

---

## 2026-12-28 — Quins models llegeixen i revisen les cartes

Encàrrec: llegir una carta per menys d'un centau, millor una dècima, i veure si convé un sol model o una barreja. **(Nils)** Encara no s'ha canviat res a l'app.

- **Proposta: Gemini 3.1 Flash-Lite llegeix i Gemini Decision 2 revisa.** Uns 0,3 centaus per carta amb un format curt (una línia per plat), contra uns 2,4 del format actual. Pendent que en Nils ho aprovi. **(deduït de les proves)**
- **Mesura amb 10 cartes que no s'havien fet servir per ajustar el format**, una passada de Gemini i dues de DeepSeek. Amb Decision 2 al darrere, Gemini 3.1 no va deixar cap fals «vegà» clar. DeepSeek V4.1 Flash 1214 costa uns 0,1 centaus, però en va deixar un a La Fuga («V» hi vol dir vegetarià) i fins a quatre en una foto de poca qualitat. Dues van fer canviar la lectura de fotos i una, la de la marca «V», i per tant ja no són del tot noves. **(mesurat)**
- **Revisors, amb 95 plats etiquetats** (`npm run eval:reviewers`), falsos «vegà» i vegans perduts: Gemini Decision 2, 0 i 0; Decider 1.3 gratuït, 0 i 1; GPT-6 Luna Decisions, 0 i 4; jev 1.16, 1 o 2 segons la passada i 1; Decider 1.2, 2 i 0. Amb més falsos: Microsoft Decision 1.1, Decider Flash 1.3, LingDT, Solar Decide, Nemotron 3.5 Decision i Celeris 1.1. Una passada, i dues de jev; les etiquetes les ha posat l'agent llegint les cartes. **(mesurat)**
- **Altres lectors, amb el format curt**: Gemini 3.5 Flash-Lite, Haiku 5.5, GPT-6 Luna i Gemma 4 31B també passen els 38 plats inventats, però són més cars que el que aporten, perden plats o fallen amb les icones. Fora per falsos «vegà»: Gemma 4 26B i Nemotron 3.5 Lightning i 3 Nano Omni. GLM 5.3 Flash només es va provar amb una versió anterior del format. **(mesurat)**
- **Gemini 3.1 ja no s'atura a mitja carta** amb el format curt: Alive i El Vergel, senceres 5 de 5 i 3 de 3 vegades. Amb el format de l'app sí que ho feia (vegeu l'entrada del 22-12). **(mesurat)**
- **En un local 100 % vegà no cal classificar els plats**, només llegir-los: així una «pizza quatre formatges» no es confon. Que ho és se sap del local, i no cal deduir-ho de la carta. **(Nils)**
- **Què vol dir «V» o «VG» es diu en una línia de les instruccions**, sense codi. **(Nils)** Amb la línia, DeepSeek ja no falla a La Fuga (3 de 3). A la foto de poca qualitat continua donant dos falsos «vegà», perquè s'inventa el que no llegeix: «miso» on diu «miel». El revisor també ha de rebre la llegenda de la carta; si no, dubta de plats vegans bons. **(mesurat)**
- **Per a models nous**, la skill `triar-model` diu què s'ha de comprovar. **(Nils)**

---

## 2026-12-28 — La web oficial d'un local, la que diu el model

- **S'agafa l'adreça que respon el model, no la primera pàgina que ha consultat.** Les fonts de Google solen ser directoris (mapcarta, restaurantguru, la guia de la ciutat) i passaven davant de la resposta bona. Una font només es fa servir si el model no dona cap adreça i el domini porta el nom sencer del local. **(comprovat)**
- **Si la pàgina s'obre i no parla del local, es descarta**: el domini d'un local vegà ara és una web d'apostes. Si no s'obre, es conserva, perquè molts webs rebutgen els servidors, tret que la pàgina o el domini no existeixin. **(deduït)**
- **La cerca de webs comença amb `gemini-3.5-flash-lite`.** Els dos models encerten igual (14 de 20 webs conegudes), però 3.5 fa 39 cerques en lloc de 95 i triga 1,3 s en lloc de 3,1. Una passada. Els productes i les marques continuen amb 3.1, perquè no s'ha mesurat. **(Nils; que només siguin les webs, deduït)**
- **Mesura** amb els mateixos 50 locals: l'app passa de 9 a 15 webs encertades de 20, i de 26 directoris a cap. **(mesurat)**
- **Locals de Barcelona amb opcions veganes i sense web a OpenStreetMap**: 107, i s'ha trobat web per a 42; algunes no s'obren. **(mesurat)**

---

## 2026-12-28 — Què diem quan falta informació

Tres casos de la [issue 44](https://github.com/nilsduran/Vegan-Tools/issues/44). **(proposat per l'agent, acceptat per en Nils)**

- **Producte sense ingredients d'una marca 100 % vegana: «Probablement vegà», mai «Vegà».** La marca ho ha de dir al seu web, sense excepcions, i l'API baixa la pàgina i ho comprova. No val la paraula de la IA ni un «100% vegan» solt, que pot ser d'un sol producte. **(la comprovació, deduïda)** Sense mesurar amb la cerca real: el 28-12-2026 el pla gratuït de Gemini responia 429.
- **Producte sense res d'origen animal plausible (un videojoc): «Probablement vegà».** Amb un codi de barres i només el nom, ho diu la IA si no hi veu cap dubte. **(deduït)**
- **Si la IA apunta un possible origen animal, «Desconegut»**, també a les fotos i als enllaços. D'un tambor deia «probablement vegà» i, a la mateixa resposta, que hi pot haver pell. Amb un codi de barres, la roba no es jutja mai pel nom: unes malles sense composició també sortien bé. **(deduït de la mesura)**
- **Plat que només diu «paella» o «brou»: «Desconegut», i que es pregunti al local.** Si diu amb què està fet, continua decidint la segona revisió de la IA. No s'aplica quan la carta el marca com a vegà. **(l'excepció de la marca, deduïda)** Només aquestes dues paraules i les equivalents: «sopa del dia» i similars queden com estaven.
- **Si una base de dades diu que un producte no és vegà**, el que en digui la web en general ja no ho canvia. **(deduït)**
- **Un plat que sol portar làctics, ou o brou («croquetes de bolets», «brownie») és com a màxim «Probablement vegà»**, si la carta no diu que és vegà. **(proposat per l'agent, acceptat per en Nils)** Als locals 100 % vegans no s'aplica cap d'aquests dubtes, perquè seria massa curós **(Nils)**, ni als que només hi consten a OpenStreetMap **(deduït)**: en 116 cartes reals, 7 dels 8 plats que baixaven eren de locals que es declaren vegans. Per això els dubtes es posen en ensenyar la carta, i es desa tal com s'ha llegit.

---

## 2026-12-28 — Què es recorda en anar a Google a iniciar sessió

- **«Hi he estat», «M'agrada» i «Vull anar-hi» continuen on eren en tornar de Google.** L'app surt de la pàgina, i abans la visita no s'obria. Es desa només a la pestanya (`sessionStorage`), serveix un sol cop i únicament si es torna amb la sessió iniciada, al mateix local i en menys de 15 minuts: un diàleg que s'obre sol més tard seria una sorpresa. **(Nils va demanar el comportament; els 15 minuts, deduït)**
- **Un compte nou veu primer la benvinguda**, i després el formulari de la visita. **(deduït)**
- **«M'agrada» no es desa fins que s'ha iniciat sessió.** Abans quedava a la llista encara que es deixés Google a mitges. **(deduït)**

## 2026-12-27 — Models de Claude per llegir cartes en lots

- **Encàrrec.** Fer els lots amb el pla de Claude, i comparar Haiku 5.5, Sonnet 5.6 i Opus 5.6 en mode medium. **(Nils)**
- **Mesurat**, una passada per model amb les instruccions de l'app: 38 plats de resposta coneguda, les fotos de Casa Carmen i quatre cartes web llargues (Alive, Barnabier, Biocenter, Barbas). **(comprovat)**

| | Encerts de 38 | Falsos «vegà» | Plats de les 4 cartes | Preu equivalent per API, tot |
|---|---|---|---|---|
| Gemini 3.5 Flash-Lite (ara) | 35 | 0 | 240 | 0,13 $, sense les fotos |
| Haiku 5.5 | 35 | 0 | 238 | 0,12 $ |
| Sonnet 5.6 | 36 | 0 | 239 | 1,17 $ |
| Opus 5.6 | 36 | 0 | 239 | 2,22 $ |

- **Cap model perd plats.** La diferència és a Alive: el menú del dia surt com un plat o com uns quants.
- **Sonnet, el més adequat per als lots**: jutja gairebé igual que Opus, amb un català més bo que Haiku i Gemini. Haiku diu «desconegut» més sovint i tradueix pitjor. **(deduït; en Nils ha triat Sonnet)**
- **Gemini afirma més**: diu «vegà» d'un seità arrebossat sense saber de què és l'arrebossat; els tres de Claude ho deixen en dubte.
- **Només des de l'ordinador d'en Nils.** Les condicions no permeten servir altres persones amb un pla. La web pública i la cerca continuen amb Gemini.
- `npm run eval:models -- claude-sonnet-5-6 --menus --web` ho repeteix. Els textos de les cartes són a `eval/results/web-menus`, fora de git.

---

## 2026-12-27 — Els menús especials no passen davant de la carta

- **Un menú de festes, de grup, infantil, de degustació o només de begudes es deixa per al final**, i només es llegeix si al web no hi ha res més o si és la pàgina que s'ha demanat. A Blu Bar s'havia desat el menú de Nadal com si fos la carta. **(Nils; que inclogui les begudes, deduït)**
- **Es coneix per les paraules de l'adreça** i, en un PDF, també per les de l'enllaç, perquè el fitxer es pot dir «1794.pdf». En una pàgina no es miren les de l'enllaç: a Pura Vita feien perdre la carta. **(comprovat)**
- **Tampoc no són mai la carta** els avisos legals en PDF ni els vídeos inserits: dos locals tenien un vídeo de YouTube com a carta. **(comprovat)**
- **Mesura**, 169 webs sense Gemini: set locals canvien a millor (Blu Bar, Gut, Gauthier Soho, Unity Diner, ARK, demasie i Gelaaati) i cap no perd la carta que tenia. La Vietnamita passa del menú infantil al de degustació, perquè no s'hi troba cap altra pàgina. **(mesurat)**

---

## 2026-12-27 — Què hi ha al mapa del lloc

- **Tots els locals curats, sí; els productes de l'escàner, no.** Cada local té contingut propi. Una pàgina de producte repeteix el que ja diu Open Food Facts, i la primera visita pot gastar una cerca web. Continuen sent accessibles amb l'enllaç. **(deduït)**
- **Sense `priority` ni `changefreq`**: Google diu que no els fa cas. `/profile` en surt perquè és la pàgina de cadascú. **(deduït)**

## 2026-12-27 — Miniatures difuminades i pàgina de valors antiga

- **A «Recents» de l'escàner, la miniatura d'un producte amb carn o peix surt difuminada**, amb la mateixa regla que la foto gran: només els «No vegetarià». Es descobreix a la fitxa del producte. **(Nils)**
- **Esborrada `ValuesPage`**, amb els seus textos i estils: no hi portava cap enllaç. El que diu el projecte és a «Sobre» i a [`docs/values.md`](values.md); el manifest llarg queda a l'historial de git. **(Nils)**

---

## 2026-12-27 — Lectures de carta a mitges

- **Gemini de vegades s'atura a mitja carta i diu que ha acabat**, i no hi ha cap error. Un PDF de 74 plats s'havia quedat curt 4 vegades de 9, i la carta del Virens, en 15 plats de 40. **(comprovat)**
- **Després de llegir, es torna a mirar la carta amb la llista de plats i es demanen només els que falten**, fins a tres vegades o fins que no en surt cap. Va alhora que la revisió dels plats vegans, i els plats afegits també es revisen. **(deduït)**
- **Mesura**: 9 lectures d'aquell PDF, totes de 74 plats (una havia començat amb 8), i 11 cartes més sense cap plat inventat. Una carta sencera triga entre 1 i 5 s més, i cada lectura gasta almenys una petició més. **(mesurat)**
- **Les instruccions de la primera lectura no canvien**: les versions que ho van provar perdien plats (22-12-2026). **(deduït)**
- **Si aquesta comprovació falla, la carta es queda com estava**: és millor que no donar-ne cap. **(deduït)**
- **La dieta d'OpenStreetMap es perdia en buscar un local pel seu identificador** (Nominatim i Geoapify): un local 100 % vegà hi sortia sense dir-ho. **(vist al codi)**

---
## 2026-12-27 — El disseny nou a les pàgines per llegir

- **«Sobre», privacitat i condicions fan servir la mateixa plantilla** (`ReadingPage`), també la còpia de la política sense JavaScript. El text legal no canvia. **(maqueta aprovada per en Nils)**
- **«Sobre» queda en quatre idees curtes** i els enllaços al codi, la privacitat i les condicions. Ja no diu que la ubicació «es queda al dispositiu», perquè la cerca l'envia al servidor. **(maqueta aprovada per en Nils; el segon és comprovat amb la política de privacitat)**
- **Recursos conserva tot el contingut**, encara que la maqueta només n'ensenyi una part. Vídeos, documentals i llibres es trien amb el selector de sempre, i les donacions ja no van dins d'un requadre verd. **(deduït)**

## 2026-12-30 — Franquícies: el nom pot dir on és el local

- **Una franquícia comparteix la carta si té la mateixa pàgina web, encara que el nom només afegeixi la ubicació** («Ribs» i «Ribs Lleida», «SandwiChez» i «SandwiChez Gràcia»). La clau és la pàgina i la dieta; el nom es comprova en llegir la carta (`sameBrandName`). **(Nils, en resposta a la targeta de decisió)**
- **Efecte secundari acceptat**: «Verd i Bo Express» també compartiria carta amb «Verd i Bo», perquè una paraula afegida al final compta com a ubicació. **(deduït)**
- **Les claus de marca desades abans d'aquest canvi incloïen el nom i no coincideixen amb les noves.** Aquelles cartes compartides deixen de servir-se fins que el local es torni a llegir. **(deduït)**

## 2026-12-27 — Franquícies: una carta per marca

- **Els locals d'una marca comparteixen la carta**, amb l'avís que pot variar segons el local, i el que té carta pròpia fa servir la seva ([issue 42](https://github.com/nilsduran/Vegan-Tools/issues/42)). **(Nils)**
- **Són la mateixa marca si tenen el mateix nom i el mateix web** (`brand-menu.ts`). Descartat `brand:wikidata`: només el té OpenStreetMap, i a Barcelona només 4 marques dels 252 locals. Un local amb una pàgina pròpia al web de la marca, com els de Dionisos, té la seva carta. **(deduït)**
- **Només es comparteix la carta llegida del web que el servidor coneix**, no la que puja algú: aquesta és d'aquell local. **(deduït)**
- **Una carta llegida com a 100 % vegana només passa a un altre local curat com a tal**: si no, hi donaria per vegans tots els plats. **(deduït)**
- **Corregir un plat d'una carta de marca el corregeix a tots els locals que la fan servir.** **(deduït)**
- **`preanalyze:menus` no desava res si l'API no havia vist abans el local.** Ara primer l'hi demana. També compta una marca com una sola carta. **(vist al codi)**

---

## 2026-12-27 — El disseny nou als formularis

- **Afegir un local i corregir-lo són el mateix formulari** (`PlaceForm`), i **pujar una carta és la mateixa peça** (`MenuUpload`) sota el mapa, a la pàgina de la carta i quan una lectura falla. Eren tres versions diferents. **(Nils: un sol formulari; la peça de la carta és deduïda)**
- **«Afegeix un restaurant» no té el mapa petit de la maqueta.** L'adreça només se situa en desar-lo; després el mapa ja va al punt nou. **(deduït)**
- **Abans de pujar una carta sense compte, l'app diu que només la veurà qui la puja** (#58). **(Nils)**
- **El formulari de visita ja no demana etiquetes** (#56). Les d'una visita antiga es conserven. **(Nils)**
- **En corregir un plat hi ha quatre respostes, sense «probablement»**: això ho diu una lectura, no una persona. Si el plat era «probablement», no n'hi ha cap de marcada i es queda igual fins que se'n tria una. **(maqueta aprovada per en Nils; el segon és deduït)**
- **L'enllaç de la carta surt buit**, no amb el web del local: aquell web ja l'ha provat l'app abans de demanar res. **(deduït)**
- **Una llista ja no es pot marcar com a pública**: només és al dispositiu i no la veia ningú més. **(deduït)**

## 2026-12-27 — Lector de cartes: subpàgines, cartes en imatge i motius clars

- **Encàrrec** ([issue 53](https://github.com/nilsduran/Vegan-Tools/issues/53)): repetir la mesura i arreglar el que falli. **(Nils)** També s'ha provat, sense Gemini, amb 169 webs: 97 de Barcelona i 72 del catàleg.
- **Una carta en imatge es llegeix si el nom del fitxer diu que ho és** («Cafeteria-menu.png»), juntament amb el text de la pàgina. Una pàgina amb preus sempre va abans: a Mallow i Cantina Lab, fotos de plats que es deien «menu» li prenien el lloc. **(comprovat)** Descartat mirar totes les imatges d'una pàgina: gairebé totes són fotos de plats, i també es desarien com a original. **(deduït)**
- **D'una pàgina interior només se segueix la carta que hi ha just a sota** (`/biocenter` i `/biocenter/menu`) i, si no té preus, el PDF de carta del mateix web. Biocenter passa de 3 plats a 33, i sense begudes és tota la carta. **(comprovat)**
- **La segona revisió dels plats vegans es fa per lots de 80.** Abans, en una carta amb més de 80 plats vegans, la resta es quedaven sense revisar. **(vist al codi)**
- **Quan un web no es pot llegir, l'app en diu el motiu** i proposa pujar la carta, també des del QR. Abans hi podia sortir «fetch failed» o l'error de Gemini en anglès. **(deduït)**
- **No es fa res amb els webs que comproven si ets una persona**: es diu que no ens hi deixen entrar. **(deduït)**
- **Encara no es llegeixen** les cartes que necessiten JavaScript: caldria un navegador al servidor. Tampoc els webs amb el certificat incomplet, com el de Mercer, que cap dels 169 no té. **(comprovat)**

---

## 2026-12-27 — La suite sencera, a la CI i no a l'ordinador

- **En local, només els tipus, els tests del que s'ha tocat i mirar la pantalla; la resta la passa la CI.** **(Nils)** Són les mateixes comprovacions, la CI hi triga uns 2 minuts i l'ordinador va just de memòria: només les proves de navegador hi trigaven 5 minuts. `main` ja no accepta res que no hagi passat la CI. **(comprovat)**

## 2026-12-27 — El disseny nou a configuració, inici de sessió i benvinguda

- **Iniciar sessió, crear un compte i recuperar la contrasenya són el mateix diàleg, amb un enllaç per passar de l'un a l'altre**, en lloc de tres pestanyes. **(maqueta aprovada per en Nils)**
- **Al mòbil surten de baix, com els altres diàlegs**, i no a pantalla completa com a la maqueta: així es veu d'on vens. **(deduït)**
- **La benvinguda va centrada i amb més espai, també al mòbil.** **(Nils)** Els tres passos fan la mateixa mida i «Enrere» és una fletxa a dalt, perquè el botó de continuar no es mogui. **(deduït)**
- **El títol diu per a què s'inicia la sessió** quan és per a una cosa concreta («Inicia sessió per valorar»); si no, «Hola de nou». **(deduït)**
- **«Com t'identifiques?» només es pregunta a la benvinguda** i es canvia a Configuració. En crear un compte es desava sense preguntar-ho. **(deduït)** La benvinguda es donava per feta quan el compte tenia més de vint segons, i qui confirmava el correu o entrava amb Google no la veia mai: quedava com a «Vegà» sense haver-ho triat. **(comprovat al codi)** Diu «Es queda en aquest dispositiu», perquè la dieta ja no surt a les ressenyes.
## 2026-12-27 — En un local vegà fora del catàleg, un plat que sembla de carn és «Desconegut»

- **Decisió** ([issue 54](https://github.com/nilsduran/Vegan-Tools/issues/54)): si OpenStreetMap diu que un local és 100 % vegà però no és al catàleg, un plat que sembla de carn no surt «No vegà»: l'app diu que no n'està segura. **(Nils)** Es van descartar deixar-ho com estava, perquè uns «calamars» vegans hi sortien «No vegà», i refiar-se de l'etiqueta, que a vegades és errònia i faria vegana tota la carta.
- **És de transició**: la base de dades pròpia tindrà cada vegada més restaurants, i en un local comprovat tots els plats ja surten vegans. Per això és una regla petita, sense tocar les instruccions de Gemini. **(Nils: la base creixerà; la conseqüència és deduïda)** Val per a locals comprovats, no per a una còpia d'OpenStreetMap, que en tornaria a portar els errors. **(deduït)**
- **També els plats que semblen de formatge, llet o ou**, pel mateix motiu. **(deduït)**
- **Cap plat passa a vegà per l'etiqueta**: les regles i la segona revisió s'apliquen com en qualsevol local. Les correccions de plats continuen tenint l'última paraula. **(deduït)**
- **Compta el que sap el servidor, mai el que envia el navegador.** També hi compta algú amb compte que digui que el local és vegà, i si diu que no ho és, la regla s'atura. **(deduït)**
- **Es desa la carta tal com s'ha llegit**, i el dubte s'hi posa en ensenyar-la: així, si el local canvia o entra al catàleg, no queda cap plat mal desat. **(deduït)**

---
## 2026-12-27 — Els títols, amb l'EB Garamond

- **En Nils veia que les lletres dels títols feien onades, i ha triat l'EB Garamond.** **(Nils)**
- **La causa era la Sansita**: la «h», la «i», la «m» i la «n» baixen un 1,4 % de la línia, i la «k» i la «r» no. A la mida dels títols, amb la pantalla al 150 %, és un píxel sencer. En mostres grans no es nota. A l'EB Garamond totes les rectes queden al 0,2 %. **(mesurat)**
- **Es dibuixa al 110 %** (`size-adjust`), perquè té les minúscules petites. Així no cal canviar cap mida. **(deduït)**
- **Descartades**: Cormorant Garamond (massa prima als títols petits), Fraunces, Bricolage Grotesque, Alegreya Sans, Gabarito i Hanken Grotesk. **(provades en captures)**

## 2026-12-27 — Menys issues obertes, i què ve després de la base

- **Quan la base estigui feta, primer que el que hi ha funcioni bé**: cobertura; encert, robustesa i confiança; i velocitat general. **(Nils)** Les funcions noves esperen. **(deduït)**
- **Quinze issues tancades** en una revisió de les 39 obertes. **(proposat per l'agent, acceptat per en Nils)**
  - Deu de llunyanes passen a «Idees sense issue» del roadmap, amb l'enllaç per reobrir-les.
  - Els formularis (#59) i l'avís de carta sense compte (#58) es fan amb el disseny nou (#102), que refà aquelles pantalles. La portada (#66) va amb el mapa (#65): totes dues comencen per tornar a mesurar.
  - Les etiquetes fotografiades (#43) ja es proven amb `npm run eval:labels`: fotos reals, errors de lectura, gallec i basc. Les fotos són d'Open Food Facts, i no pròpies com deia la issue.
- **Les etiquetes es treuen del formulari de visita** (#56), dins de la #102: no arriben al compte ni es veuen enlloc. **(proposat per l'agent, acceptat per en Nils)**
- **La #54 continua oberta**: en Nils encara no ha decidit quina prova cal per donar per 100 % vegà un local de fora del catàleg.

---

## 2026-12-27 — L'idioma d'una primera visita

- **Català si el navegador té el català a qualsevol posició de la llista d'idiomes, o el castellà com a primer.** La resta, anglès. Abans només comptava el primer idioma, i qui viu a Catalunya amb el navegador en castellà veia el web en anglès. L'enllaç (`?lang=`) i el que s'ha triat abans continuen manant. **(Nils)**
- **Inconvenient acceptat**: qui té el navegador en castellà fora de Catalunya també veu el web en català d'entrada. **(Nils)**
## 2026-12-27 — Quan Gemini es nega a copiar una etiqueta, se li demanen només els ingredients animals

- **Problema**: amb alguns productes coneguts, Gemini no torna cap text (`RECITATION`) i l'app demanava una foto millor, tot i que la foto era bona. La mateixa foto un dia es copia i un altre no. **(comprovat amb vuit productes)**
- **Decisió**: una segona crida curta demana només els ingredients animals i els dubtosos (`classifyLabelWords`). Si n'hi ha d'animals, l'app ho diu; si no, «Desconegut» i el consell d'escanejar el codi de barres o escriure els ingredients. Mai «Probablement vegà»: sense la llista, les regles no poden comprovar res. **(límit posat en l'encàrrec; el detall és deduït)**
- **Descartat, demanar un ingredient per element**: conserva la llista, però quan Gemini no s'hi nega se'n deixa. En una amanida hi faltaven la tonyina, l'ou i la mantega; amb instruccions més estrictes, s'hi va tornar a negar. **(mesurat)**
- **Descartat, passar a l'altre model de la llista**: també s'hi nega. **(mesurat amb dos productes)**
- **Una etiqueta sense llista ja no agafa mai el veredicte de la IA.** Abans, si la IA deia que era una etiqueta i no en copiava res, podia sortir «Probablement vegà». **(vist al codi)**
- **A la fitxa d'un producte sense ingredients**, la foto desada a Open Food Facts no fa la segona crida: l'app demana escriure els ingredients. **(deduït)**

---

## 2026-12-27 — Revisió legal: la dieta es queda al dispositiu, ressenyes denunciables i edat mínima

- **Encàrrec.** Tancar el que faltava del RGPD i normes semblants. **(Nils)** El detall és **(deduït)**, sense consulta a cap advocat. L'inventari i el que cal fer a cada proveïdor són a [`data-protection.md`](./data-protection.md).
- **Ser vegà o vegetarià ja no s'envia ni surt a les ressenyes.** Pot revelar una convicció, que el RGPD protegeix més, i l'app deia «vegà» de qui no ho havia triat. Si no surt del dispositiu, no cal demanar consentiment.
- **Cada ressenya té «Denuncia»**, que obre un correu a `support@vegantools.org`: la llei de serveis digitals demana una via per avisar. Sense tauler de moderació.
- **16 anys per crear un compte; sense compte, cap límit.** **(Nils)** És l'edat més alta que demana el RGPD a la UE per consentir (a Espanya, 14). Descartat 18: el contingut és per a tothom.
- **No s'hi afegeix cap avís d'IA nou**: els resultats ja diuen que la lectura és automàtica i que cal confirmar-ho.
- **Render només serveix `privacy/index.html` amb la barra final** (`/privacy/`), i els enllaços la porten.

---

## 2026-12-27 — Política de privacitat completa, i llegible sense JavaScript

- **Per què.** Google va rebutjar la verificació de l'inici de sessió: la pàgina «no té prou contingut». El text només sortia en executar JavaScript, i no deia què rebem de Google, que Gemini llegeix les fotos ni quant duren les còpies. **(Nils n'ha passat l'avís)**
- **El text és a `legal/privacy-text.ts`**, i no a `i18n.ts`, perquè el build també l'escriu a l'HTML de `/privacy` i `/privacitat`, i perquè `i18n.ts` es baixa a totes les pàgines. Cada frase descriu el que fa el codi: si canvia l'un, canvia l'altre. **(deduït)**
- **El registre de l'API ja no apunta la IP ni els paràmetres de l'adreça.** Hi sortien les coordenades i el text de cada cerca, encara que la pàgina deia que no es desaven. **(deduït)**
- **Contacte públic: `support@vegantools.org`.** **(Nils)**
- **Còpies de seguretat: tres mesos com a màxim.** `npm run backup` esborra les de més de 90 dies quan la nova ha anat bé. **(Nils)**

---

## 2026-12-27 — El disseny nou al perfil

- **Diari i ressenyes en dues pestanyes, i els filtres del diari darrere un botó**, que diu quants n'hi ha d'activats. **(maqueta aprovada per en Nils)** Els filtres s'obren al mateix lloc i no en un diàleg, perquè es vegi com canvia la llista. **(deduït)**
- **Els totals només són a dalt, al costat del nom.** La maqueta els repetia a les pestanyes, i en Nils no vol res dues vegades. La mitjana i «Com valoro» compten tot el diari, encara que hi hagi filtres. **(deduït)**
- **El període es tria per anys, de moment 2027 i 2026, i la puntuació amb un rang de mitja en mitja fulla.** **(Nils)** Si un extrem passa l'altre, l'arrossega, i així el rang sempre és vàlid. **(deduït)**
- **«Com valoro» també filtra el diari**: prémer una barra tria aquella nota, i arrossegar, un rang. **(Nils)** Al mòbil, moure el dit amunt o avall continua desplaçant la pàgina. **(deduït)**
- **«Tanca la sessió» és al perfil**, al costat de l'engranatge, i no només a Configuració com a la maqueta: hi quedava massa amagat. **(Nils)**
- **Una ressenya des del perfil només es pot eliminar.** Per canviar-la s'edita la visita, que és d'on surt. **(deduït)**
- **La cuina del diari es filtra amb les mateixes etiquetes que la fitxa**, i no amb el text que es va desar amb la visita. **(deduït)**
- **El nom d'un local porta a la seva fitxa**, i no al mapa. L'avatar i com t'identifiques a cada ressenya ja no surten: és el teu perfil. **(deduït)**
- **Un preferit nou no en substitueix cap**: amb quatre triats, primer se n'ha de treure un. Abans se n'anava l'últim sense avisar. **(deduït)**
## 2026-12-27 — Una etiqueta fotografiada la jutgen la IA i les regles juntes

- **Combinat, i no la IA sola ni les regles soles.** La IA, a més de copiar la llista, diu quins ingredients són animals. Substitueix «No es demana a la IA que jutgi les etiquetes» (24-12-2026). **(Nils; l'app només canvia per a les etiquetes fotografiades)**
- **Per què**: en etiquetes que ningú havia fet servir per ajustar les regles, elles soles donaven 10 falsos «vegà» de 91, sobretot per errors de lectura («mante quilla»), i la IA cap. Les mesures són a `benchmark-results.md`. **(mesurat)**
- **Com decideixen** (`classifyLabel`): **(proposat per l'agent, acceptat per en Nils)**
  - animal segons la IA: no és vegà;
  - animal només segons les regles: «Desconegut», i es diu la paraula;
  - paraules que la IA no entén: «Desconegut»;
  - additius de doble origen (E471): decideixen les regles, perquè la IA dubta fins i tot de la lecitina de productes amb etiqueta vegana. Només compten els seus dubtes en idiomes que les regles no llegeixen.
- **Si es corregeix el text de la foto**, el que hi havia vist la IA continua comptant mentre la paraula hi sigui. Si no, corregir una lletra podia convertir un «No vegà» en «Probablement vegà». **(deduït)**
- **Es descarta que les regles exigeixin reconèixer tots els ingredients**: només entendrien senceres 2 de 36 etiquetes veganes reals. **(mesurat)**
- **Es descarta entrenar un model propi o fer fine-tuning**: els models generals ja saben què és animal, el criteri cap en les instruccions i un servidor amb GPU surt més car. Es reconsideraria per funcionar sense connexió, o si un error es repeteix i no s'arregla amb instruccions. **(proposat per l'agent, acceptat per en Nils)**

---

## 2026-12-25 — El disseny nou a la fitxa, les ressenyes i la visita

- **Encàrrec** ([issue 102](https://github.com/nilsduran/Vegan-Tools/issues/102)): portar la distribució de les maquetes a la resta de pantalles, en PR petites. Aquesta és la primera.
- **Res no surt dues vegades a la fitxa ni al panell del mapa.** **(Nils)** La mitjana només és al costat del nom, i ja compta les valoracions de la gent; tocar l'adreça porta a les indicacions, i ja no hi ha cap botó a part (al panell, l'adreça ja no es copia). **(deduït)** La llista i els marcadors del mapa encara ensenyen la del catàleg, perquè no carreguen les ressenyes de cada local.
- **Tres icones iguals, en aquest ordre: «Hi he estat», «M'agrada» i «Vull anar-hi».** Quan ja hi has anat, la fulla es converteix en la teva nota amb la data, i en tocar-la s'obren les teves visites. **(Nils, entre deu propostes)** Descartat: la capsa verda amb «Hi has estat?» de la maqueta, que cridava massa i barrejava la mitjana amb la nota d'una persona. **(Nils)**
- **Abans de les ressenyes, «Què hi pots menjar»**: fins a sis plats de la carta (quatre al mòbil), que és el que l'app sap i altres guies no. En Nils hi trobava a faltar alguna cosa a l'escriptori i no volia copiar HappyCow, i després l'ha volgut també al mòbil **(Nils)**; que fossin plats és **(deduït)**. Només hi surten i es compten els «vegà», mai els «probablement vegà». El botó de la carta va en aquest bloc, i no surt dues vegades.
- **La teva ressenya no surt entre les dels altres**: és a les teves visites. La fitxa ja no té diari a part. **(deduït)**
- **Una visita no es desa sense fulles.** La base de dades vol una nota, i abans el diari hi posava un 4,5 que ningú havia triat. Per tant, tota visita publica una ressenya. **(deduït)**
- **On la maqueta i una decisió anterior no coincideixen, guanya la decisió**: el diàleg de visita no demana fotos, i els plats i les etiquetes continuen plegats. **(deduït)**
- **Es pot treure la data d'una visita** amb una creu al costat, en lloc de la casella que hi havia. **(deduït)**
- **Sota les fulles no hi ha cap text** que digui quantes n'has triat ni què volen dir, encara que la maqueta en tingués. **(Nils)**
## 2026-12-27 — El web d'un local curat no fa vegà un altre local

- **Problema**: si un local no té web, el servidor en busca un amb Gemini. Si trobava el d'un local curat amb el mateix nom en una altra ciutat, tota aquella carta es llegia com a vegana, sense revisar els plats, i es desava per a tothom. **(comprovat amb una prova; a les 11 cartes recents de producció no n'hi ha cap)**
- **Decisió**: quan se sap de quin local és la carta, només es dona per vegana si aquell local és el curat, tant en llegir-la com en servir la que hi ha desada. El web només decideix en un enllaç enganxat o un QR del qual no se sap el local. Per això l'app ara diu de quin local és la carta quan l'actualitza o quan algú n'enganxa l'enllaç des de la fitxa; abans només n'enviava el nom. El servidor es refia del registre que ja té del local, no del que rep. Substitueix el que feia `shared-menu.ts` des del 26-12-2026. **(Nils ha acceptat l'arranjament; el detall és deduït)**
- **Conseqüència**: una sucursal d'una marca vegana que no és al catàleg es llegeix plat per plat, i uns «calamars» vegans hi poden sortir «No vegà». Se soluciona afegint-la al catàleg. El mateix si un local curat surt amb l'`id` d'un altre proveïdor i el nom escrit diferent.

---

## 2026-12-26 — Una carta desada passa per les regles de paraules d'avui

- **Problema**: les regles només s'aplicaven en llegir la carta. Un plat marcat com a vegà amb una paraula que les regles encara no coneixien ho continuava estant, encara que després l'aprenguessin.
- **Decisió**: s'apliquen cada vegada que se serveix una carta compartida (`shared-menu.ts`), sense Gemini i sense tocar el que hi ha desat. Només poden baixar un plat; les correccions de la gent van després i tenen l'última paraula. Els locals 100 % vegans se salten les regles, com en llegir-les. **(deduït)**
- **Mesurat** amb les 11 cartes que l'API ensenya com a recents (341 plats, 58 vegans): cap plat no canvia. És una protecció per a les regles que vindran. Costa uns 0,6 ms per plat vegà.
- **Fora**: les cartes publicades amb enllaç propi. El web ja no té cap botó per publicar-ne, i no diuen si el local és vegà ni si algú havia corregit un plat a mà.

---

## 2026-12-25 — La base de dades només respon a l'API, i les ressenyes les signa el compte

- **Clau pública de Supabase**: només serveix per iniciar sessió i per llegir les quatre taules de `supabase-keepalive.yml`. El web no en feia servir res més. La migració `202612250001_public_key_access.sql` tanca la resta, també les taules que es creïn més endavant. Es va descartar repetir els límits de l'API en polítiques de files: serien dues llistes de regles per mantenir. **(deduït)**
- **Nom d'una ressenya**: és el nom d'usuari del compte, el mateix que mostra el web. No el nom sencer que dona Google, que no és públic. **(deduït)**
- **Queda obert**: dos comptes poden tenir el mateix nom d'usuari. Fer-los únics vol una taula nova i decidir què passa amb els repetits. **(pendent d'en Nils)**

---

## 2026-12-25 — Una carta curada només és del local que té el seu `id`

- **Problema**: el web també buscava la carta per trossos del nom, sense mirar on era el local. «Vega», «Verde» o «D'Vegan», en qualsevol ciutat, obrien la carta d'un altre restaurant, amb tots els plats vegans. **(comprovat amb noms del repositori)**
- **Decisió**: només per `id`, com ja feia l'API. Els 15 locals curats que tenen carta la troben així. Es va descartar acceptar també el mateix nom a prop: si el mateix local surt amb l'`id` d'un altre proveïdor, la carta es busca com la de qualsevol altre. **(deduït)**

---

## 2026-12-24 — Dues vies més de fals «vegà»: la fusió de resultats i els preferits

- **Dos resultats a menys de 35 m amb un nom dins de l'altre es continuen ajuntant**, però si els noms no són el mateix (sense accents, espais ni puntuació) se'n mostra un tal com és, sense agafar res de l'altre: ni la dieta, ni el web, ni l'horari. Abans «Hummus» sortia com a 100 % vegà si al costat hi havia «Hummus Vegan», i en podia ensenyar la carta. No ajuntar-los es va descartar: tornarien els duplicats d'un mateix local escrit diferent en dos proveïdors. Conseqüència: un dels dos no surt, com abans, i si era el que deia que és vegà, es perd l'etiqueta. **(deduït)**
- **Un preferit que només se sap pel diari no diu com de vegà és.** Abans es desava com a vegà, sense cap prova. El que ja hi ha desat es corregeix en llegir-ho, sense tocar la base de dades: es reconeix per l'enllaç del mapa, que cap proveïdor no dona. **(deduït)**

---

## 2026-12-24 — El nom d'un local no fa dir mai «100 % vegà»

- **Problema**: `getRestaurantDiet` llegia el nom abans que `isVegetarian`. Un local d'OpenStreetMap vegetarià que es digués «Restaurante Vegetariano y Vegano» sortia com a «100 % vegà» a la llista, al panell i al pin. **(comprovat al codi)**
- **Decisió**: «vegà» al nom vol dir, com a molt, «Carta mixta», i només si cap dada no diu que és vegetarià. Els 100 locals curats ja porten `isVegan: true`: cap no depenia del nom. **(deduït)**
- **El filtre «Vegà» fa servir la mateixa lectura que l'etiqueta i el pin.** Un local que només és vegà pel nom surt a «Carta mixta». Conseqüència: els vegans de debò que OpenStreetMap no marca (`diet:vegan=only`) surten d'aquest filtre fins que algú ho digui a la classificació. **(deduït)**
- **Canviar el nom d'un local tampoc no li dona opcions veganes**: es manté la regla de les correccions de la comunitat.

---

## 2026-12-24 — El disseny nou a l'app: inici, mapa, carta i escàner

- **Encàrrec**: aplicar les maquetes aprovades («no acaba de ser perfecte, però és un bon primer disseny»). **(Nils)** La resta de pantalles ja tenen els colors i les lletres nous; la seva distribució va en altres PR.
- **Una sola base**: `tokens.css` té els colors, les lletres, set mides i dos radis; cap altre fitxer no n'ha de definir de propis. El tema fosc només canvia les variables, i per això s'han pogut esborrar gairebé totes les regles de tema fosc per component. **(deduït)**
- **Els estils d'una pantalla van en un fitxer seu** (`map.css`, `carta.css`, `result.css`, `HomePage.css`), que importa el component que els fa servir. `styles.css` i `menu.css` es van buidant a mesura que es refà cada pantalla. **(deduït)**
- **Un producte vegetarià diu «No vegà» en gran**, i a sota que és vegetarià: la pregunta que fa qui escaneja és si és vegà. **(Nils, a la maqueta)**
- **Al costat del mapa, a l'ordinador, surten els 20 destacats més propers** abans de cercar res. Amb tots, la llista era massa llarga i alentia la pàgina. **(deduït)**
- **Tocar un local al mòbil obre la fitxa a mitja alçada**, i no sencera: així es veu on és. **(Nils, a la maqueta)**
- **Si un ingredient animal no es pot situar a la llista, no se'n subratlla cap.** Una paraula sense marcar al costat d'altres de marcades sembla que estigui bé. **(deduït)**
- **«Destacats a prop de…» i no «Destacats a…»** quan cap local no és a menys de 15 km de la ciutat triada. **(deduït)**
- **Les icones de cuina són provisionals** (`utils/cuisine-glyph.ts`): falta tancar la llista de cuines.
## 2026-12-24 — La beta, sense fotos a les visites

- **El diàleg de visita ja no demana fotos.** No es publicaven mai, i es quedaven al dispositiu sense que l'app ho digués. **(Nils)** La ressenya tampoc no les envia a l'API, que les descartava.
- **Les fotos que algú ja tenia** es conserven i es continuen veient al diari del local, només en aquell dispositiu. **(deduït)**
- **Descartat per ara**: desar-les només al dispositiu, perquè es perden en canviar de mòbil i omplen l'espai de les llistes i del Top 4; i publicar-les, perquè `docs/values.md` obliga que algú les revisi abans. **(deduït)**
- **Plats i etiquetes, plegats per defecte**, perquè el formulari era massa llarg. **(Nils)** El títol de les etiquetes ja no diu que coincideixen amb els filtres del mapa, perquè no els canvien. **(deduït)**
- **Les fulles es pinten a la dècima**: un 4,3 té la cinquena al 30 %. **(Nils)** Cada pas pinta la mateixa àrea i no la mateixa amplada, perquè per amplada el 10 % semblava buida i el 90 % plena. Se segueix triant de mitja en mitja. **(deduït)**
- **La valoració que es toca a la fitxa passa al diàleg.** **(Nils)** Si ja hi ha una ressenya, el diàleg s'obre amb el seu text i la seva puntuació, perquè n'hi ha una per local i desar-la en blanc l'esborrava. **(deduït)**
- **«Edita la ressenya i visita» obre l'última visita**, amb la data, els plats i les etiquetes que tenia. Per apuntar-ne una de nova es toquen les fulles. **(Nils)** Abans n'apuntava una amb la data d'avui, encara que només es corregís una falta. Primer posa al dia el diari, perquè la visita pot ser d'un altre dispositiu. **(deduït)**
- **Pendent (#56)**: les etiquetes encara no arriben al compte ni es veuen enlloc. Si s'inicia sessió amb Google, la pàgina es recarrega i la valoració tocada es perd.

---

## 2026-12-24 — CI més curta sense treure tests, i avisos de seguretat

- **Encàrrec.** Que la CI no creixi amb els tests ni s'acosti a cap límit, però que continuï sent un paracaigudes. **(Nils)** El límit no són els minuts, il·limitats en un repositori públic, sinó 20 jobs alhora.
- **Els tests van en paral·lel a la CI.** S'executaven un fitxer darrere l'altre. Al portàtil continuen així, perquè hi pot haver uns quants xats provant alhora. **(deduït)**
- **La CI se salta el que un canvi no pot trencar**: tot, si només hi ha documentació o instruccions; les proves de navegador, si no toca el web ni el domini. Es fa amb `if` a cada job: amb `paths`, GitHub deixaria la PR esperant per sempre. En cas de dubte s'executa tot. **(deduït)**
- **A `main` no es cancel·la cap execució.** Render espera que passi la CI de cada commit; si la fusió següent la cancel·lés, aquell canvi es podria quedar sense desplegar. **(deduït)**
- **Fora `@capacitor/cli`**: 18 dels 21 avisos venien del seu `tar`, i les apps natives estan aparcades. `capacitor.config.ts` es queda, i diu com tornar-la a posar. **(deduït)**
- **Queden dos avisos mitjans** de `minimatch`, dins de `workbox-build`: només s'executa en compilar i amb patrons nostres.

---

## 2026-12-24 — Les correccions i els restaurants afegits són per a tothom

- **Qualsevol compte pot fer qualsevol canvi tot sol**: tancar un local, dir que és vegà o corregir un plat cap amunt o cap avall. De moment gairebé no hi ha usuaris, i esperar una segona persona ho aturava tot. **(Nils)** Substitueix la regla dels dos comptes per tancar (22 i 23-12-2026) i la que es va aprovar per dir que un local és vegà. **S'accepta** que un sol compte pugui crear un fals «vegà» fins que es desfaci. Quan hi hagi més gent, s'ha de tornar a mirar.
- **Cada canvi és una fila de `community_edits` que no es reescriu mai**, i el que es veu es calcula: per a cada camp guanya l'últim canvi. Així es pot desfer un canvi o tots els d'un compte (`docs/backup.md`). Límit de 20 al dia per compte. No hi ha tauler de moderació ni reputació. **(Nils)**
- **No es corregeix la dada del proveïdor, es posa a sobre en respondre.** Per això el web que dona una persona no compta com a conegut, i un local que la gent diu que és vegà no fa que l'analitzador doni per vegans tots els plats: això només ho fan els curats. **(deduït)**
- **Escriure «vegà» al nom d'un local no el fa vegà**: cal dir-ho a la classificació. **(deduït)**
- **Afegir un local demana compte i una adreça amb carrer que es trobi al mapa.** Abans, si fallava, se n'inventava un només en aquell navegador. **(deduït)**
- **La web ja no desa cap correcció al navegador**, i només diu «desat» quan l'API ho confirma. Els tancaments que s'havien indicat abans (al navegador o a `venue_closure_reports`, que es queda sense ús) no es copien: cal tornar-los a indicar. **(deduït)**
- **En esborrar un compte**, els seus canvis es queden, sense autor ni nota. **(deduït)**
- **Els productes escanejats van a part** ([issue 90](https://github.com/nilsduran/Vegan-Tools/issues/90)), però la taula ja els admet perquè només calgui executar una migració. **(Nils)**

---

## 2026-12-24 — Posició i horaris dels 100 locals curats

- **Encàrrec.** Issue #46: posar cada punt del mapa al lloc de la seva adreça. **(Nils)** S'han geocodificat les adreces dels 100 locals i se n'han mogut 58, els que eren a 20 m o més. El més lluny era Casa Albets, a 8,2 km; catorze més eren entre 200 m i 1 km lluny.
- **Dues fonts independents per punt**, a menys de 45 m l'una de l'altra: el registre oficial d'adreces (ICGC a Catalunya, Berlín, Base Adresse Nationale a França, cens dels Estats Units, GSI al Japó) i OpenStreetMap o Spinach. A Londres i Toronto, on no hi ha cap registre obert, OpenStreetMap i Spinach. Photon i Nominatim compten com una sola font, perquè tots dos surten d'OpenStreetMap; Photon no responia. **(deduït)** Consulta: 24-12-2026.
- **Vuit centres de `FEATURED_CITY_HUBS`** eren una còpia del punt antic del seu únic local, i s'han mogut amb ell.
- **Adreces**: Herbivore és al número 2 del Raval de Sant Pere, i no al 4 ([el seu web](https://www.herbivore.es/contacto/)), i Casa Albets no es diu «Can Albets». És una masia sense número: el punt surt del topònim de l'ICGC i de les coordenades de la seva fitxa a Tripadvisor.
- **Valoracions**: amb els punts nous, Brammibal's i Land&Monkeys agafen la de la botiga correcta i no la d'una altra de la mateixa cadena.
- **Sense resoldre**: el número 47 de chaochao. (Pequín), que cap font no situa; el punt és al seu carrer. T's Tantan és dins de l'estació de Tòquio i el punt és el de l'estació.
- **El Petit Vegà** és a Tavertet. Spinach i Macarfi encara el situen a Camprodon, on era abans; les [ressenyes de setembre del 2026](https://gastroranking.es/r/el-petit-vega-den-pep-i-la-laura_221019/) ja són de Tavertet.
- **Horaris.** Si dues fonts actuals obren els mateixos dies, es deixen les hores en què totes dues diuen que és obert. Si els dies no coincideixen, o només hi ha una font, es treu l'horari. **(proposat per l'agent; en Nils ha aprovat la regla i la taula)** Dels 76 que hi havia, 14 es queden igual, 44 canvien i 18 es treuen; la taula és a la [PR 85](https://github.com/nilsduran/Vegan-Tools/pull/85). Les fonts són el web del local i Spinach, i a vegades OpenStreetMap, OpenTable o la premsa.
- **Compte amb Spinach** per Nadal: dona l'horari de la setmana en curs, i el dijous i el divendres d'aquesta consulta podien ser els de festa. **(deduït)**
- **El Gat Vegà** (Manresa) es queda a Muralla del Carme, 5, on el situa l'Ajuntament, sense horari: una ressenya del gener del 2026, que només s'ha vist citada en un cercador, diu que ja no és al mercat. Cal trucar a la botiga.
- **Moo Moo** (Copenhagen) es queda sense enllaç: va obrir la temporada del 2026, però el web continua suspès. Cal tornar-ho a mirar a la primavera.
- **La Perra Verde** (Barcelona) perd l'enllaç, perquè el domini ja no porta al seu web. El local és actiu.

---

## 2026-12-24 — A Supabase hi faltaven peces de tres migracions

- **Què faltava**, comprovat amb una consulta peça per peça: la taula `user_top4`, la regla d'una visita per lloc i dia, dos permisos de lectura i `restore_backup_rows`. El Top 4 no s'havia desat mai a cap compte, i esborrar un compte hauria fallat en arribar-hi. En Nils hi ha executat un script amb només el que faltava. **(Nils)**
- **`202610270001` ja no es pot executar tal com està**: toca `spatial_ref_sys`, que va desaparèixer en treure PostGIS. En un projecte nou, amb totes les migracions per ordre, funciona. **(deduït)**
- **`usage_counters` sí que comptava**: l'API ja hi podia escriure. Substitueix el «probablement» de l'entrada de les còpies de seguretat.
- **Que una migració s'hagi executat no vol dir que hi sigui tota.** Es comprova mirant si hi ha les taules, els índexs i els permisos.

---

## 2026-12-24 — GitHub avisa si la base de dades rebutja el que s'escriu

- **Per què.** Les visites es van rebutjar durant mesos i la comprovació de producció continuava en verd, perquè només demanava `/` i `/health`.
- **L'API compta cada escriptura rebutjada**, només amb el nom de la taula, a `usage_counters`. `/health/writes` escriu un comptador i falla si no pot, si no hi ha base de dades o si hi ha hagut rebuigs des d'ahir. `smoke-api.mjs` el consulta dos cops al dia i GitHub avisa per correu. **(Nils)**
- **Es compta per sota dels magatzems** (`databaseFetch`), i no a cadascun, perquè el problema era justament el codi que ignora l'error. No es compten les lectures ni la fila que ja hi és (la mateixa visita des de dos dispositius). **(deduït)**
- **Descartat**: un compte de prova que escrigui una visita real cada vegada. Demana una contrasenya a GitHub i deixa dades falses. **(deduït)**
- **No veu** els errors que només passen al navegador, els que encara no ha provocat ningú, els fitxers de carta originals (Storage), ni una estona sense connexió amb Supabase entre dues comprovacions.
- **Pot donar un avís fals** si algú envia a l'API dades mal formades a mà. S'accepta: rebutjar-les abans amagaria errors com el de les visites, que era un identificador mal format. **(deduït)**
- **Trobat en provar-ho i pendent**: la base de dades rebutja totes les correccions dels locals que són a `venues`, perquè `city_hub` és obligatori i `saveVenue` no l'envia. En tancar un local que no hi és, també rebutja l'esdeveniment i el bloqueig. L'avís saltarà cada vegada que passi, fins que s'arregli amb les correccions compartides (#41).

---

## 2026-12-24 — Menys feines obertes alhora, i una skill per organitzar-les

- **Context.** En Nils tenia la sensació d'obrir massa PR, i va preguntar per un orquestrador i per branques per temàtica o per user story. **(Nils)**
- **El problema no era el nombre de PR**: moltes de petites entraven en minuts. S'encallaven les grans, com la PR 35 (31 commits), on una decisió sobre la portada aturava la correcció de les cartes antigues. I les decisions pendents estaven repartides entre xats. **(deduït)**
- **Els errors petits de la mateixa zona van junts**, un commit per error. **(Nils)** Menys builds a Render, sense barrejar temes.
- **Màxim quatre feines obertes, com a avís i no com a bloqueig.** L'agent en va proposar tres; **quatre ho ha dit en Nils**. `npm run feina` ho compta.
- **Skill `organitzar`**, que es consulta quan cal. **(Nils)** Es descarta un xat orquestrador permanent: gastaria més, quedaria antic i seria una altra llista per mantenir.
- **Es descarten les branques llargues per temàtica**: acumulen conflictes i un sol dubte ho atura tot. Una feina gran es parteix en issues que van a `main`.

---

## 2026-12-24 — Un local vegà també es reconeix pel seu enllaç

- **Problema**: a MadMad, «Calamares rebozados» sortia «No vegà». Des de la fitxa del local ja es dona per vegà, però en enganxar-ne l'enllaç (o llegir-ne el QR) ningú deia de quin restaurant era, i s'analitzava com qualsevol altre. **(Nils: si el local és vegà, els plats també)**
- **Ara** l'adreça es compara amb el domini propi dels locals curats. No compten les xarxes socials ni una pàgina dins del web d'un altre (Souls és una parada d'un mercat que també ven carn). **(deduït)**
- **No canvia** el que es va decidir el 21-12-2026: només compten els locals curats. Els vegans fora del catàleg són la [issue 54](https://github.com/nilsduran/Vegan-Tools/issues/54).

---

## 2026-12-24 — Cada xat comença amb `main` al dia

- **Per què.** Un xat obert en una carpeta endarrerida llegeix instruccions i tauler antics, i una norma escrita a `AGENTS.md` tampoc li arriba. **(Nils ho va plantejar i ha aprovat la solució)**
- **`npm run feina`**, que ja s'executa en començar cada xat, fa `git fetch` i avança la carpeta només si és a `main` i no té canvis (`--ff-only`). En una altra branca només diu quants commits falten. Avisa si han canviat les instruccions o les dependències.
- **No executa `npm ci`**: podria trencar un servidor o unes proves en marxa. **(deduït)**
- **Cada branca integra `main`** en reprendre la feina i abans de la PR, perquè els conflictes surtin aviat i la CI provi el codi que es fusionarà. **(Nils)** Es descarta que GitHub ho exigeixi (`strict`): cada fusió obligaria a actualitzar totes les altres PR i a repetir-ne la CI. **(deduït)**
- **Els conflictes d'aquest registre es resolen sols** (`merge=union` a `.gitattributes`): git conserva les entrades de totes dues branques. Val perquè aquí només s'hi afegeix. Al web de GitHub encara pot sortir com a conflicte, fins que la branca integra `main`. **(deduït)**
- **S'accepta** que els fitxers de la carpeta principal canviïn mentre un altre xat hi llegeix: la feina es fa en worktrees.

---

## 2026-12-24 — Revisió dels 130 locals curats: en queden 100

- **Encàrrec.** Trobar quins locals curats han tancat, s'han mogut o ja no són vegans, i decidir-ho amb una taula. En Nils ha aprovat totes les propostes. **(Nils)** Fonts consultades els dies 23 i 24-12-2026. La base són la guia Spinach («Fully vegan», que no mostra els locals tancats que s'hi van buscar) i, a Barcelona, Barcelona Veg Friendly; la resta, el web de cada local i premsa local. HappyCow, Tripadvisor i Wanderlog s'han fet servir per saber si un local és obert, on és i si és vegà, sense copiar-ne valoracions ni textos; per a Cat Tuong, Bloom Sushi i part de Pequín són l'única font.
- **Tancats (17)**, a `closed-venues.ts` amb la posició de l'adreça que tenien, perquè les altres botigues d'una cadena continuïn sortint:
  - Girona: Bionèctar ([HappyCow](https://www.happycow.net/reviews/bionectar-girona-33551/74418) i web caigut).
  - Berlín: [Frea](https://www.frea.de), [Kopps](https://kopps-berlin.de) i Cat Tuong ([HappyCow](https://www.happycow.net/reviews/cat-tuong-berlin-53569), [Wanderlog](https://wanderlog.com/place/details/1176653/cat-tuong)). Cat Tuong és el menys segur: hi ha una ressenya del 27-6-2026.
  - París: Bloom Sushi, rue Jouffroy d'Abbans ([HappyCow](https://www.happycow.net/reviews/bloom-sushi-paris-311626), Wanderlog).
  - Los Angeles: [Shojin Downtown](https://www.timeout.com/los-angeles/restaurants/shojin-organic-natural) i [Burgerlords](https://www.timeout.com/los-angeles/restaurants/burgerlords).
  - Nova York: [Cadence](https://www.theinfatuation.com/new-york/reviews/cadence-east-village) i Jajaja d'East Broadway ([HappyCow](https://www.happycow.net/reviews/jajaja-new-york-city-91051), [MapQuest](https://www.mapquest.com/us/new-york/jajaja-mexicana-376619300)).
  - Toronto: [Planta Yorkville i Planta Queen](https://www.blogto.com/eat_drink/2026/05/planta-toronto-closed/), [La Bartola](https://www.blogto.com/eat_drink/2025/02/la-bartola-toronto-closing/), [Odd Burger](https://www.blogto.com/eat_drink/2025/07/odd-burger-closing-toronto/), [The Hogtown Vegan](https://www.blogto.com/eat_drink/2026/09/hogtown-vegan-toronto-closed/) i [Parka](https://www.blogto.com/eat_drink/2023/12/parka-food-co-closed).
  - Tòquio: [2foods Shibuya Loft](https://www.businessinsider.jp/article/297370/) i [Great Lakes](https://tabelog.com/en/tokyo/A1305/A130503/13242716/).
- **Trets perquè no són 100 % vegans o cap font no ho diu (11)**, sense marcar-los com a tancats: [Vedang](https://www.speisekarte.de/berlin/restaurant/vedang_plant_burger_mall_of_berlin/speisekarte), [Chay Viet](https://www.berlin-vegan.de/rezension/chay-viet/), [Just What I Kneaded](https://www.justwhatikneadedbakery.com), [Gia](https://www.saveur.com/culture/toronto-vegan-restaurants/) i, a Pequín, [Pure Lotus](https://www.happycow.net/reviews/pure-lotus-beijing-3934), [Gong De Lin i The Veggie Table](https://www.guangzhoudaytrips.com/vegetarian-restaurants-in-beijing/), [Tianchumiaoxiang](https://www.happycow.net/reviews/tianchu-miaoxiang-beijing-3265), [QingChun Perma](https://www.thebeijinger.com/blog/2025/09/25/vegetarian-and-vegan-friendly-chinese-restaurants-beijing-0), [Ye Bo Zhai](https://www.diningcity.cn/en/beijing/116289_ye_bo_zhai_gong_ting_su_shi) i [Blossom](https://versently.com/blog/best-vegetarian-restaurants-in-beijing).
- **Trets perquè no n'hi ha rastre a l'adreça que teníem (2)**: Greta de Girona ([el seu web](https://www.restaurantgreta.com) només diu Barcelona i Sant Cugat) i What The Pitta de Soho. Tampoc no es marquen com a tancats: no hi ha dues fonts. S'han esborrat les cartes curades de Greta de Girona i de Bionèctar.
- **Adreça o nom corregits (13)**: [B12](https://www.b12restaurant.cat/), The Vegan Corner, Greta de Sant Cugat, [Temple of Seitan](https://www.templeofseitan.co.uk/locations), En Root, [Unity Diner](https://www.unitydiner.co.uk), Purezza, [Doomie's](https://www.doomiesrestaurants.com), [Avant Garden](https://www.avantgardennyc.com), [Vege Tiger](https://www.happycow.net/reviews/suhu-beijing-119699), [DuLi](https://www.happycow.net/reviews/duli-plant-based-restaurant-beijing-457909), [chaochao.](https://www.happycow.net/reviews/chaochao-vegan-food-and-natural-wine-bar-beijing-447637) i The Farm Cafe, que ara es diu [Marugoto Vegan Dining Asakusa](https://veganmania.jp/en/places/vegan-131). Els `id` no canvien. A Purezza, Unity Diner i The Vegan Corner només estava malament el número. Photon no responia: les posicions són de Nominatim, i a Tòquio, del geocodificador oficial del Japó. El punt de chaochao. és al seu carrer, però no s'ha pogut situar el número 47.
- **Enllaços**: 22 locals més amb l'enllaç corregit, afegit o tret. S'ha tret el de Moo Moo, Satdha, En Root i Marugoto, perquè no n'hi ha cap que funcioni.
- **Horaris dels locals moguts o reanomenats**: es queden els d'Avant Garden (dues fonts iguals) i els nous de B12 (el seu web i Spinach; divendres no coincideixen en l'hora de tancar i s'hi ha posat la més curta, les 23 h). Als altres s'ha tret el camp. **(deduït, regla de `local-curat`)**
- **Aujourd'hui Demain (París)** es queda, tot i que ara només és botiga amb menjar per emportar; el restaurant és Présent. **(Nils)** Toronto i Pequín es queden amb tres locals cadascuna. **(Nils)**
- **Perquè la llista no torni a envellir**: cada local té `lastChecked` (la data de l'última revisió), i `npm run curated:oldest` mostra els que fa més temps que no es miren. No avisa sol. **(Nils)** `audit:pins` falla si falta la data. **(deduït)** La data no vol dir que s'hagin revisat l'horari ni el punt del mapa.
- **Per tornar a mirar**: El Gat Vegà de Manresa (cap activitat datada de 2026), Moo Moo de Copenhaguen (gelateria de temporada, web suspès) i el web de La Perra Verde.
- **No revisat**: els horaris i la posició dels altres locals. Comparats amb Spinach, almenys set punts més són entre 400 m i 1 km lluny: Vöner, Satdha, Maciel's, La Veggiesseria, La Luciérnaga, La Cookessa i Madonna Palamós.
- **Producció**: `scripts/sync-venues-to-supabase.mjs` no s'ha executat. La còpia de la base de dades encara té els locals antics, però el mapa surt del catàleg del codi. L'API pública no té cap carta desada amb l'`id` dels 11 locals que no són 100 % vegans (comprovat el 24-12-2026), que s'haurien llegit donant per vegans tots els plats.
- **Límits coneguts, d'abans d'aquest canvi**: Tianchumiaoxiang continuarà sortint com a vegà si ve d'OpenStreetMap, on té `diet:vegan=only`; i qui havia obert la fitxa d'un local tret en conserva la còpia al navegador.

---

## 2026-12-24 — El navegador ja pot esborrar: la llista de mètodes del CORS va escrita

- **Problema**: `@fastify/cors` només permet `GET, HEAD, POST` si no se li diu res més. Des del web, el navegador blocava eliminar una ressenya, una visita o el compte i desar els restaurants preferits. **(comprovat a producció i en un navegador)**
- **`methods` porta els que fan servir les rutes**, i els orígens permesos no canvien. Si una ruta nova en fa servir un altre, s'ha d'afegir allà. **(deduït)**
- **Les proves unitàries i les E2E no ho veien**: les unes no passen per cap navegador i les altres simulen l'API. Ara ho miren una prova de l'API i `npm run smoke:api`, que pregunta a l'API desplegada el mateix que un navegador.

---

## 2026-12-24 — Les tasques passen a issues de GitHub

- **Les issues són l'única llista de feina**; `docs/roadmap.md` es queda amb objectius i fases. En Nils ha vist la llista i ha aprovat publicar-la: 39 issues, de la 40 a la 78. **(Nils)** El context es perdia entre xats en paral·lel.
- **Quatre etiquetes**: `ara`, `després`, `aparcat` i `en curs`. **(Nils)** El nivell (1–4) va al text, i les idees llunyanes queden en una llista curta al roadmap. **(deduït)**
- **`npm run feina` ja no té una llista pròpia.** Una issue està agafada quan una branca porta el seu número; els fitxers que toca cadascú surten de git, i no de zones escrites a mà. Substitueix el tauler del 22-12-2026. **(Nils; els detalls, deduïts)** Llegeix les issues per l'API pública, sense clau: `gh` trigava de 5 a 45 s amb l'ordinador carregat, i el ganxo d'inici en té 15. El límit són 60 consultes per hora.
- **Cap vulnerabilitat sense corregir en una issue**: el repositori és públic. **(Nils)**
- **Els agents pregunten abans d'obrir una issue per una idea seva**, perquè la llista no s'ompli de feina que ningú ha demanat. **(deduït)**
- **Surten de la llista**: el pla per si Supabase es pausa (és a l'entrada del 16-11-2026), la mida de les icones de navegació (refeta el 22-12-2026) i la finestra del ping de Render. **(deduït)**

---

## 2026-12-24 — Un idioma que no sabem llegir no és «Probablement vegà»

- **Problema**: una etiqueta fotografiada en portuguès amb «queijo, ovo, leite» sortia «Probablement vegà», i una d'alemanya amb «Eier» també. La IA només transcriu les etiquetes; el veredicte és de les regles, que no coneixien aquestes paraules. **(comprovat al codi; va sortir d'una pregunta d'en Nils sobre els idiomes)**
- **Portuguès afegit** perquè moltes etiquetes d'aquí són en castellà i portuguès. Afegir tots els idiomes de la font es descarta: xoquen massa entre ells («polvo» és pop en portuguès i pols en castellà) i el lèxic viatja al navegador. **(deduït)**
- **La resta d'idiomes, «Desconegut»**, amb una llista curta de paraules corrents i no amb un detector d'idioma. Un envàs en deu idiomes es llegeix pels que cobrim. **(deduït)**
- **No es demana a la IA que jutgi les etiquetes.** Podria ajudar amb els altres idiomes, però vol canviar el prompt i avaluar-ho amb quota. **(deduït)**

---

## 2026-12-24 — Branques, PR i fusió automàtica per defecte

- **Una sola versió de cada cosa.** El pla, qui fa què i com es treballa estaven repartits i no quedava clara la visió global. **(Nils)** Les normes de branques i PR queden només a `AGENTS.md` §4.1; les skills hi remeten.
- **Els agents pugen branques, obren PR i les fusionen sense demanar permís**, amb `--auto`. Substitueix els dos vistiplaus d'abans. **(Nils: «Si passa la CI mai l'he revisat més enllà d'això»)**
- **Excepció**: la PR espera en esborrany si falta una cosa que només pot fer o decidir en Nils (una migració, un ajust a Render o Supabase, un canvi visible que no ha vist). La CI no ho detecta: 4 de les primeres 35 PR portaven migracions, que s'executen a mà. **(proposat per l'agent, acceptat per en Nils)**
- **Tot surt de `main` i hi torna.** Una branca pot sortir d'una altra només si en depèn i no pot esperar, i un sol nivell: la CI no s'executa a les PR que no apunten a `main`, i si la primera canvia o es descarta cal refer la segona. **(proposat per l'agent, acceptat per en Nils)**
- **El límit són els builds de Render, no la CI**: la CI és gratuïta perquè el repositori és públic; Render dona 500 minuts de build al mes al pla gratuït i cada fusió en gasta. Per això els canvis amb el mateix objectiu van a la mateixa PR.
- **Descartat**: branca `develop`, sprints i un tauler de GitHub Projects.
- **Pendent**: passar les tasques del roadmap a issues de GitHub, que seran l'única llista de feina. En Nils ha de veure la llista actualitzada abans que es publiqui.

---

## 2026-12-23 — Els plats es veuen mentre es llegeix la carta

- **Encàrrec**: mostrar els plats a mesura que arriben, segons la maqueta. **(Nils ha aprovat la maqueta)** Els detalls següents són **(deduït)**.
- **Cap plat diu «Vegà» abans de la segona revisió.** L'API ja l'envia com a desconegut i marcat amb `checking`, i l'app hi posa «S'està comprovant»: el veredicte sense revisar no surt mai del servidor. «Vegetarià» i «No vegà» surten de seguida, perquè la revisió no els toca. En un local 100 % vegà no hi ha segona revisió i es veu «Vegà» des del principi.
- **Les mateixes crides, instruccions i format que abans**: només es llegeix la resposta mentre s'escriu (`partial-menu.ts` en treu els plats sencers). Es va descartar revisar per seccions: confirmaria abans els vegans, però amb més crides.
- **Una lectura a mitges no es desa ni es comparteix.** Els plats parcials són a la memòria de l'API (`menu-readings.ts`). Si es talla, el que ja es veia es queda, amb un avís i «Sense comprovar».
- **Qui ha vist arribar els plats els continua veient tots en acabar**; els filtres s'activen llavors. Una carta ja desada s'obre com sempre, filtrada per dieta.
- **Mesurat amb dues cartes reals (clau gratuïta, una passada)**: MadMad, primer plat a 7,0 s i final a 24,8 s; El Vergel, 12,6 s i 40,1 s. **(comprovat)** Gemini anava més lent que el dia abans; el guany és no esperar fins al final, no que la carta s'acabi abans.
- **`E2E_PORT`** canvia el port de les proves de navegador. Amb dos xats alhora, un provava el build de l'altre sense adonar-se'n. **(comprovat)**

---

## 2026-12-22 — Gemini: prepagament amb límit diari a producció, gratuït per desenvolupar

- **Per què.** Les condicions de Gemini només permeten el servei de pagament en una app oberta a usuaris de la UE, i el pla gratuït ja no inclou la cerca de Google amb els models de text Gemini 3 (comprovat el 22-12-2026: 429).
- **Decisió**: un saldo de prepagament petit i un límit diari; per desenvolupar i avaluar, sobretot plans gratuïts. **(Nils)** El límit no s'activa fins que `GEMINI_DAILY_BUDGET_USD` és a Render: cal posar-la abans d'activar la facturació.
- **Com**: dos projectes de Google. La clau del projecte amb saldo només és a Render, amb `GEMINI_DAILY_BUDGET_USD`; la de `.env` és d'un projecte sense facturació i no pot gastar. Recàrrega automàtica desactivada. **(deduït)**
- **El límit** (`gemini-budget.ts`) suma el cost estimat de cada resposta segons els tokens i el desa a `usage_counters` (`gemini.cost_microusd`), perquè Render reinicia l'API sovint. En arribar-hi, el reconeixement s'atura fins l'endemà (UTC); les cartes desades i els codis de barres continuen funcionant. No compta el cost de la cerca de Google, gratuïta fins a 5.000 cerques al mes. **(deduït)**
- **Models retirats**: `gemini-3.0-flash` no existeix i `gemini-2.5-flash` el respon `gemini-3.5-flash-lite`; trets de la cerca de webs i del polit de comentaris. **(comprovat)**

---

## 2026-12-22 — Models de Gemini: el més barat que encerta el mateix

- **Encàrrec**: models moderns i adequats, amb el mínim cost necessari. **(Nils)**
- **Les cartes es llegeixen amb `gemini-3.5-flash-lite`; la resta comença amb `gemini-3.1-flash-lite`.** Amb text de webs reals, 3.1 s'atura a mitja carta sense avisar: Alive, 27, 15, 15 i 7 plats; El Vergel, 22 de 42 en els 4 intents. 3.5 en dona 44-50 i sempre 42. Una carta costa uns 0,02 $. La comparació inicial, amb cartes curtes i dues fotos, no ho va detectar: cal provar sempre cartes web llargues. **(comprovat)**
- **La segona revisió dels plats vegans sí que comença amb 3.1**: és curta i no en va deixar passar cap. **(comprovat)**
- **Data límit**: Google pot retirar `gemini-3.1-flash-lite` a partir del 7-5-2027 i en recomana la reserva actual, que el rellevaria sola.
- **`gemini-3.6-flash` és l'últim recurs, només per a fotos, etiquetes i enllaços**: costa unes quantes vegades més i una sola carta podria gastar el límit del dia. No s'ha pogut mesurar: amb la clau gratuïta ha respost sempre 503 o 429, igual que 3.8 Flash. **(deduït)**
- **Descartat Gemma 4 com a reserva de les cartes**: a la prova només ha donat 503 i 429.
- **Encàrrec sobre altres fabricants**: models tan barats com sigui possible, sense que la qualitat se'n ressenti gaire. **(Nils)**
- **Altres fabricants, provats amb OpenRouter** (38 plats de resposta coneguda i les dues fotos de Casa Carmen; una passada completa per model). Cost de les tres cartes: Gemini 3.1 Flash-Lite 0,030 $ (35 encerts), 3.5 Flash-Lite 0,049 $ (34), Muse Ember 1.1 0,011 $ (35), GPT-6 Luna 0,008 $ (34), DeepSeek V4.1 Flash 0,0055 $ (34), Hy4 Flash 0,004 $ (34, però lent i amb noms mal llegits). Descartats: Gemma 4 26B (2 falsos «vegà»), Inkling 2 Mini, Qwen4 35B i Mistral 5 Nano (respostes tallades o plats perduts). Sense provar: Claude Haiku 5.5, Mistral 5 Flash, GLM 5.3 Flash i Ministral 8B (crèdit esgotat o format no acceptat). **(comprovat)**
- **De moment es queda Gemini**: caldria un altre proveïdor per a les cartes i mantenir Gemini per a la cerca web. GPT-6 Luna i DeepSeek V4.1 Flash encara no s'han provat amb cartes web llargues. **(deduït)**
- **Prioritats**: trobar la font de la carta, latència i cost; els encerts dels models ja són semblants. Uns cèntims també compten. **(Nils)**
- **Trobar la pàgina de la carta: només regles generals, cap codi per a un restaurant concret.** **(Nils)** Compten els preus de debò (no versions, enllaços ni percentatges) i, des d'una portada, es prefereix la pàgina de carta del mateix web. No se surt cap a altres webs, excepte PDF, contingut incrustat i plataformes de cartes: sense aquest límit, una prova va acabar en un article d'una revista. Si es dona una pàgina interior amb pinta de carta, es llegeix aquella, perquè en un portal els enllaços porten a altres restaurants. **(deduït, provat abans i després amb els 84 webs de fora de Catalunya del catàleg)**
- **Una lectura sense cap plat és un error** també amb fotos i en tornar a analitzar (abans es desava com a carta bona), i **cada plat conserva la pàgina** del PDF o de la foto. **(comprovat)**
- **Encara no es llegeixen** les cartes que només són imatges dins d'un web ni les que necessiten JavaScript. **(vist al codi)**
- **Latència**: el primer plat està escrit en 1,5 s, però s'esperen 11-20 s a tenir-los tots. Mostrar-los a mesura que arriben és el que més la reduiria. **(comprovat)**
- **Models de decisió** (només trien entre opcions, no escriuen): no poden llegir la carta, que és gairebé tot el cost. Com a segona revisió, Gemini Decision 2 va encertar 38 de 38 plats i va separar bé 26 plats segons si solen amagar ingredients animals; jev 1.16 i Decider 1.3 van donar un fals «vegà» cadascun. Una passada. **(comprovat)**
- **La segona revisió dels plats vegans es queda com està**: amb 60 plats i 3 passades, ni la revisió actual ni Gemini Decision 2 en deixen passar cap dels 30 amb risc. L'actual en treu 25 del grup vegà (Decision 2, 21), dona 3 avisos innecessaris (Decision 2, 5) i explica què cal preguntar. Decision 2 costa 4 vegades menys (0,0011 $ contra 0,0042 $) i triga 0,5 s contra 5-9 s, però no escriu el motiu. **(comprovat)**
- **Models gratuïts d'OpenRouter, descartats per a l'app**: amb les dades protegides, Gemma 4 i GLM 5.3 han respost 429 i Flint 1.1 no ha acabat en 75 s; Particle 1, Intellect 4, Nemotron 3.5 Super VL i LFM 3 exigeixen poder entrenar amb les dades. Només Decider v1.3 ha funcionat, i no pot llegir cartes. **(comprovat)**
- **La cerca web es queda a Gemini**: 5.000 cerques al mes incloses amb facturació; a OpenAI i Anthropic, 10 $ cada 1.000. **(comprovat)**
- **Fora `GEMINI_MODEL` i `GEMINI_WEBSITE_MODEL`**: passaven per davant del codi, i la segona encara apuntava a un model retirat. Els models es trien només a `gemini-models.ts`. **(deduït)**
## 2026-12-23 — Fusió de contribucions, seguretat i privacitat

- **Encàrrec.** Ajuntar les tres branques, que canviaven els mateixos fitxers. **(Nils)** El criteri de cada punt és **(deduït)**.
- **Tancar un local**: dues persones en 180 dies, amb els avisos a `venue_closure_reports`, que no depèn de la taula `venues`. Substitueix el que diu l'entrada de privacitat: els avisos dels locals del mapa ja no es perden quan l'API es reinicia. El tancament en si, per a aquests locals, encara és només en memòria.
- **Mentre no s'executi la migració `202612220001`, els avisos de tancament només són en memòria.** Cal executar-la abans de desplegar.
- **Límits de peticions**: `CF-Connecting-IP` només compta a Render (variable `RENDER`); fora d'allà la podria escriure el client. En IPv6 es compta per xarxa /64.
- **Un sol compte no pot pujar un local a vegà o vegetarià**, només baixar-lo.
- **Cartes desades de locals marcats vegans o vegetarians**: es donen per bones des del migdia (UTC) del 22-12-2026, no des de la mitjanit. L'etiqueta «100 % vegà» dels locals de Geoapify va ser errònia a `main` fins a les 07:55 UTC d'aquell dia. **(comprovat a l'historial)**

---

## 2026-12-23 — Els errors es veuen: pàgines que no s'obren i coses que no s'han desat

- **Encàrrec.** Que els errors els vegi qui fa servir l'app, i en Nils. **(Nils, transmès per una altra sessió)** Els detalls següents són **(deduït)**.
- **Una pàgina que falla no s'emporta l'app** (`PageErrorBoundary`): la capçalera i la navegació es queden. Abans, un sol fitxer que no arribava deixava la pantalla en blanc.
- **Recàrrega automàtica només si el servidor té una altra versió**, i un cop per versió. Es mira a `index.html`. Recarregar sempre que falla un fitxer es va descartar: sense connexió, canviaria el missatge per la pàgina d'error del navegador.
- **La ressenya va amb la visita**: queda pendent igual que ella, i s'envia el pròxim cop que s'obre el diari, si mentrestant no se n'ha escrit una altra del mateix lloc des d'un altre dispositiu. El diàleg diu «Desat!» només quan el compte ho té tot. Si en quatre segons no ho té (l'API de Render triga fins a un minut a despertar-se), diu que queda pendent. El Top 4 també queda pendent: abans, el del compte esborrava el canvi.
- **Sense fer**: `EditRestaurantModal` encara diu que la correcció s'ha desat encara que l'API la rebutgi. L'està canviant una altra branca, i les correccions compartides l'han de refer.
- **Trobat de passada i pendent**: les fotos i les etiquetes d'una ressenya no es publiquen, perquè la taula no té on posar-les, i l'app no ho diu. A més, una visita amb una foto de 4 MB no cap al dispositiu: ara l'app avisa que no s'ha desat, però cal treure la foto.

---

## 2026-12-22 — Recursos: «Algú, no alguna cosa»

- **Encàrrec.** Millorar el contingut i el disseny de `/resources`: «ha de fer reflexionar, inspirar, però sobretot no avorrir». **(Nils)**
- **Continua sent una sola pàgina, i més curta.** Comença amb un joc de quatre preguntes i no amb la definició, que ara és un enllaç. Vídeos, documentals i llibres (els mateixos dotze) es trien segons el temps que es té. **(deduït; Nils: «està prou bé»)** Sense frases de farciment ni enllaços interns a dalt, i les dades de la terra en un gràfic de formatget. **(Nils)**
- **Imatges de veritat**: cartells, portades i miniatures de YouTube, no dibuixos. **(Nils)** Es serveixen des de `public/images/resources`, perquè carregar-les d'Unsplash o d'Amazon enviava la IP del visitant només d'obrir la pàgina. El cartell de *Seaspiracy* (una xarxa amb peixos) i la portada de *Why We Love Dogs…* (un entrepà o cansalada, segons l'edició) es queden, com a excepció a l'espai segur de `values.md`: és una pàgina de conscienciació, apartada de l'ús habitual, que com a molt es veurà un cop. L'excepció només val per a portades i cartells reals a `/resources`. **(Nils, transmès per una altra sessió)** Els documentals amb imatges dures ho avisen.
- **Cap santuari a la pàgina**: els diners per als animals són escassos i no és on tenen més efecte. **(Nils)** En lloc seu, una entitat internacional i una de catalana; el tercer lloc és per a Vegan Tools. **(Nils)** Són The Humane League, recomanada per Animal Charity Evaluators, i l'Associació Vegana de Catalunya, que no ho és, i la pàgina ho diu. **(Nils, triades d'una taula de deu)** L'Associació promou santuaris al seu web, i en Nils la prefereix igualment a ADDA i FAADA. Que es comuniqui en català era un criteri per triar, no un argument per als usuaris: la pàgina no ho esmenta. **(Nils)** `values.md` passa a donar suport a entitats efectives, i surten del roadmap la capa de santuaris al mapa i la d'esdeveniments a santuaris. **(Nils, transmès per una altra sessió)** L'escàner continua tractant els santuaris com a llocs vegans: no és una qüestió de donacions.
- **Donar a Vegan Tools**: ajornat. Encara no hi ha usuaris a qui demanar diners, i no s'afegeix cap botó de donació. **(Nils, transmès per una altra sessió)** Mentrestant, la pàgina demana que en parlis als teus amics vegans, amb un botó per compartir. **(Nils)**
- **Fora el punt sobre drets d'autor** de `values.md`. **(Nils)**
- **Dades corregides amb la font**: la definició actual de The Vegan Society és de 1988, no de 1979; «carnisme» és de 2001, no de 2009; i la posició de 2025 de l'Academy of Nutrition and Dietetics només parla d'adults que no estan embarassats ni alleten, no de «totes les etapes de la vida».
- **Enllaços**: cap de trencat. **(Nils)** `blackfishmovie.com` ha caducat i ara porta a un web pirata de futbol. El suplement Vegan Vitality ja no és a amazon.com: s'ha tret, i la B12 s'explica sense marca. Quan la interfície és en català, el llibre de Melanie Joy surt amb la portada de l'edició catalana i porta a la botiga de l'Associació Vegana de Catalunya **(Nils)**; dels altres tres no s'ha trobat cap edició en català. El de Carol J. Adams porta al web de l'autora, perquè des d'aquí Amazon acabava en una cerca. Els altres conserven l'enllaç d'afiliat.

---

## 2026-12-23 — Còpies de seguretat a mà, provades cada vegada

- **Encàrrec.** Una manera senzilla i provada de copiar les dades de producció i restaurar-les. **(Nils, transmès per una altra sessió)** Els detalls següents són **(deduït)**.
- **`npm run backup`** ([`backup.md`](./backup.md)): un script de Node amb la mateixa clau secreta que l'API. Descartats la CLI de Supabase (demana Docker engegat i la contrasenya de la base de dades) i `pg_dump` (s'ha d'instal·lar, i també la demana); cap dels dos copia els fitxers d'Storage.
- **Una còpia només és bona si s'ha pogut restaurar.** En acabar, l'script la restaura en un Postgres incrustat i buit, amb les migracions del repositori, i compara totes les files. Si falta res, la carpeta queda marcada com a incompleta i no es pot restaurar.
- **Restaurar no esborra res**: torna a posar el que falta o ha canviat, i deixa el que és nou. Qui ha esborrat el compte després de la còpia no torna, ni les seves dades, si no es demana (només cal en un projecte nou).
- **Les contrasenyes no es copien** (l'API de Supabase no les dona). Amb Google s'entra igual; amb contrasenya, cal fer-ne una de nova.
- **Taules noves: cal un `grant` explícit a `service_role`.** Des del 30-10-2026 Supabase no els dona accés sol, i sense això l'API rep «permission denied». `usage_counters` és del novembre: probablement no ha comptat mai res a producció; ho arregla la migració `202612230101_backup_restore.sql`. Un test falla si una taula nova no té el permís o no és a la còpia.
- **Pendent d'en Nils**: la pàgina de privacitat promet «eliminació permanent», però un compte esborrat continua a les còpies fins que s'esborren (la guia proposa tres mesos).
- **Comprovat** només amb dades inventades i un Supabase simulat. Falta la primera còpia real, que fa en Nils.

---

## 2026-12-22 — Spikes: aportacions que no es desaven, CI, paraules catalanes i accessibilitat

- **Encàrrec.** Buscar temes importants que no fossin a cap tasca en marxa i resoldre'ls. **(Nils)** La tria i la resta de punts són **(deduït)**.
- **Cap visita del diari no s'havia desat mai al compte**: l'app creava ids com `visit_1734…` i la columna només accepta UUID. Tampoc les ressenyes amb mitja fulla (la columna era un enter d'1 a 5, i l'app puntua de 0,5 a 5). L'API amagava l'error, en feia una còpia en memòria i responia que tot anava bé. Comprovat amb les migracions en un Postgres incrustat, no a producció.
- **Un magatzem de Supabase no fa veure que ha desat.** Si falla, l'API respon amb error. El diari viu primer al dispositiu, i cada canvi queda pendent fins que el compte el té; així també es recuperen les visites antigues. Les etiquetes i les fotos d'una visita encara es queden només al dispositiu.
- **Els magatzems es proven amb un Postgres de debò** (`real-schema.test.ts`, PGlite, només per a tests): és el quart error d'aquesta mena que els magatzems en memòria no podien veure. Tota taula on la gent escrigui hi necessita un cas.
- **Les correccions de restaurants les veu tothom: només hi ha una versió de cada fitxa.** Les contribucions s'han de limitar perquè una persona amb mala fe no ho pugui destrossar tot, i en Nils anirà fent còpies de seguretat de tant en tant. **(Nils)** Encara no està fet: avui editar una fitxa o afegir un local només canvia el dispositiu de qui ho fa. Dels locals del mapa el servidor ho descarta, i dels curats ho desa però no ho llegeix ningú.
- **Forma proposada per a les correccions (deduït, per validar)**: cada canvi es desa com una entrada nova amb autor i data, i la fitxa n'és la suma; així es pot desfer un canvi, o tots els d'un compte, sense recórrer a una còpia de seguretat. Límit diari per compte. Pujar un local a «100 % vegà» o tancar-lo demana dues persones; baixar-lo, una.
- **CI**: Chromium s'instal·la sense `--with-deps`. La imatge ja té les biblioteques; `apt` només hi afegia fonts, i un mirall lent va gastar els 20 minuts d'una execució. Descartat desar el navegador a la memòria cau: es baixa en uns 10 s.
- **Versions majors**: TypeScript 7 ja compila amb els tipus d'ara. `jsdom` ha d'anar a l'arrel, al costat de Vitest, que és qui el carrega. La CLI de Capacitor 9 es descarta: demana Node 24 i les apps natives estan aparcades. Les PR de Dependabot de totes dues s'han tancat el 23-12-2026; les de GitHub Actions i `concurrently` s'han fusionat. **(Nils ho ha delegat)**
- **Classificador `2026.12.2`**: les paraules de carta en català i castellà són en una llista escrita a mà (`menu-terms.ts`), perquè el lèxic d'Open Food Facts descriu productes envasats. Un plat que només a vegades porta ingredients animals (croquetes, canelons) surt com a dubtós, mai «no vegà». Les paraules que xoquen amb una altra llengua («be», «raps») només compten amb context.
- **Accessibilitat: tot diàleg nou fa servir `useDialog`** (`utils/dialog.ts`: el focus hi entra i no en surt, Escape el tanca i el focus torna on era), i un resultat que surt lluny del focus es llegeix amb `useAnnouncement`. Falta `EditRestaurantModal`, que altres branques estan canviant.
- **`e2e/accessibility.spec.ts` falla si apareix un problema nou** (axe, tema clar i perfil mòbil). Porta una llista de 7 errors acceptats que només es pot escurçar. Axe no ho veu tot: que la llista de resultats no es pot obrir amb el teclat va sortir recorrent la pàgina amb el tabulador, no de l'eina.
- **Pendent d'en Nils: els canvis d'accessibilitat que es veuen** (grisos i verds més foscos, botons de 24 px com a mínim, enllaç per saltar al contingut) i el tema fosc, que té textos gairebé invisibles. Vegeu les issues [#48](https://github.com/nilsduran/Vegan-Tools/issues/48) i [#49](https://github.com/nilsduran/Vegan-Tools/issues/49).

---

## 2026-12-22 — Seguretat: què necessita compte
- **Modificar res que vegin els altres demana compte** (correccions i notes de cartes publicades, pujades que entren a la memòria compartida). Sense compte es continua podent llegir i analitzar cartes. **(Nils va demanar arreglar-ho tot; el criteri és la recomanació de l'auditoria)**
- **Cartes llegides sense compte**: es comparteixen només si surten del web que el servidor ja coneix d'aquell restaurant. Si l'API s'acaba de despertar i no el coneix, no es comparteix. **(deduït)**
- **Tancaments**: calen dos comptes. **Productes**: una aportació no pot fer un veredicte més permissiu. **(deduït)**
- **Ubicació**: s'ha tret `ip-api.com`; sense capçaleres de l'hoster, Barcelona. **(deduït)**
- **Originals pujats**: l'esborrat només s'activa amb `MENU_SOURCE_RETENTION_DAYS`, perquè no es pot desfer. **(deduït)**
- **Pendent**: capçaleres HSTS i anti-marcs del web (tauler de Render). Els avisos d’`npm audit` que queden són els de l’entrada de dependències.

---

## 2026-12-22 — Un tauler local per saber qui fa què

- **Encàrrec.** Un organitzador comú perquè els xats en paral·lel no dupliquin feina. **(Nils, transmès per una altra sessió)** Avui dos xats han fet els mateixos arranjaments en dues branques.
- **`npm run feina`** (`scripts/feina.mjs`): el roadmap diu què cal fer; el tauler, qui ho fa ara. És un fitxer dins del directori de git compartit pels worktrees, perquè una còpia per branca no serveix per coordinar-se. Només veu aquest ordinador. **(deduït)**
- **Una tasca que xoca amb una altra no s'agafa** si no s'hi posa `--igualment`; els xocs amb branques o canvis sense commit només avisen, perquè hi ha branques velles. Caduca quan la branca es fusiona o desapareix. **(deduït)**
- **Es mostra sol en començar cada sessió de Claude Code** (hook `SessionStart` a `.claude/settings.json`), i la regla per fer-lo servir és a `AGENTS.md`. **(Nils ho ha aprovat)**

---

## 2026-12-22 — Procediments compartits, dependències vigilades i comprovació de producció

- **Encàrrec.** Tancar els buits d'una revisió del projecte, tot gratuït i senzill. **(Nils)** Els detalls següents són deduïts.
- **Tres skills a `.claude/skills/`** (`eval-ia`, `tancar-tasca`, `local-curat`): només el procediment; les regles continuen a `AGENTS.md`. `.gemini/rules` hi remet, perquè en part el contradeia. De `.claude` no es versionen els worktrees, `settings.local.json` ni `launch.json` (té rutes locals).
- **Dependabot**: una PR agrupada al mes per a npm i una per a GitHub Actions; les versions majors d'npm, a part. Les alertes de seguretat s'activen a GitHub, no en aquest fitxer.
- **`npm audit fix`** sense `--force`: de 22 avisos a 8, cap de crític. Els 8 demanen versions majors i venen de `@capacitor/cli` (`tar`, `plist`), `vite-plugin-pwa` i `@fastify/static` (`glob`, `minimatch`). `--force` baixaria Capacitor a la 0.0.113. npm no passava Vite de 7.3.6 a 7.3.8, i s'ha canviat l'entrada del `package-lock.json` a mà.
- **Producció es comprova dos cops al dia i a mà** (`production-smoke.yml`). L'script espera fins a 150 s que l'API es desperti, i no serveix per mantenir-la desperta. Només mira `/health` i `/`: no detecta errors de Gemini, Geoapify ni Supabase.

---

## 2026-12-22 — Destacats a l'inici i direcció de disseny

- **A l'inici (portada i mapa sense cerca) només surten els destacats**, amb un màxim de 20 per ciutat a les grans. Substitueix el límit de 10. **(Nils)** Per això els 5 locals de Barcelona i els 6 de Copenhaguen que ja eren al catàleg passen a destacats. **(deduït)**
- **Tots els destacats han de tenir imatge.** **(Nils)** Ho comproven un test i `audit:pins`.
- **L'anell daurat del pin es manté**: vol dir «destacat», i al principi el porten tots. Un pin verd sense anell és un local vegà trobat en cercar. **(deduït)**
- **Ampliar el catàleg, també amb locals no 100 % vegans**, és a la issue [#45](https://github.com/nilsduran/Vegan-Tools/issues/45) i no es fa ara. **(Nils)**
- **Disseny**: de quatre propostes (A Afinat, B Parada de mercat, C Etiqueta, D Cartell), en Nils prefereix l'A, amb marge per explorar-la. De les quatre variants de l'A (Lletra, Color, Forma, Fotografia), les que més li agraden són Lletra i Fotografia, amb més pes de Lletra. **(Nils)**
- **De les combinacions, la preferida és «Mana la lletra»**, sobretot l'inici del mòbil. Condicions: títols més petits; pins amb icona, mai amb fotos de plats; la carta plat per plat, més semblant a les propostes anteriors que al quadrat de color; i «Comprendre el veganisme» en poc espai vertical. **(Nils)**
- **Segona volta**: la carta va amb targetes; «Comprendre el veganisme» és només un títol que porta a la pàgina; els destacats són daurats i prou, sense estrella. **(Nils)** Si els destacats són daurats, els pins vegetarians no poden ser ambre. **(deduït)** Les icones de cuina es revisen (emojis, de línia o pròpies): per decidir.
- **Tercera volta dels pins**: el daurat ha de semblar una resplendor, no un groc pla, i no s'ha de confondre amb «vegetarià»; menys colors i una llegenda senzilla; el local obert només es fa més gran, sense canviar de color; la puntuació s'ha de veure. A l'ordinador, els destacats s'alineen amb la resta. A l'escàner, la paraula «Vegetarià» va marcada com amb un retolador groc. **(Nils)** Proposta: un sol verd, ple si és vegà, mig ple si és vegetarià i buit si no ho és, i «Carta mixta» en lloc de «Amb opcions veganes». **(deduït, per confirmar)** Les categories de cuina s'estudien en una sessió a part.
- **Quarta volta dels pins**: vora daurada amb una resplendor suau; puntuació centrada; tots de la mateixa mida menys l'obert; tres colors diferents per a vegà, vegetarià i la resta (descartats el ple/mig/buit i el segon to); icones en color, emojis o pròpies, quan hi hagi les cuines. La fulla partida per a «vegetarià» no convenç. **(Nils)**
- **Cinquena volta**: la puntuació va a la base del pin, sota la icona i sobre la punta; el color, per decidir. Les banderes, més juntes. **(Nils)** Els tres botons de l'inici no poden ser franges de colors diferents enganxades: mesuraven igual (64 px), però la separació clara es fonia amb el verd clar i el del mig semblava més gruixut. **(comprovat)**
- **Sisena volta**: el brot per a «vegetarià» (gairebé segur); puntuació blanca o del color del pin, més petita i sempre dins del pin, visible només en fer zoom; 11 px entre banderes. Els botons de l'inici encara no: cap de les caixes amb icona no fa «wow». **(Nils)**
- **Setena volta**: puntuació blanca i mitjana, amb la icona en un cercle i el número en una càpsula a sota (descartats l'envolupant convexa i el pin blanc interior); un punt més de brillantor i ombra als destacats. De l'inici, s'itera sobre «El resultat a la vista» (l'escàner gran i dos de petits, amb dibuixos); descartats el codi de barres gegant, «On ets?» i «Damunt la taula». **(Nils)**
- **Colors de vegetarià i carta mixta**: per triar. Mesurat: cap taronja no s'allunya alhora del verd i del daurat (fosc, s'acosta al verd amb daltonisme; clar, al daurat), i el lila sí. **(comprovat)** En Nils vol que els colors es distingeixin i combinin entre ells, i proposa el groc: mesurat, és el que més se separa del verd. **(Nils)** Els pins no porten cap marc interior, només la vora blanca com els verds. **(Nils)** En Nils proposa després taronja `#ec8a4c` i blau gris `#708ba0`, i troba massa intens el verd de les maquetes (`#0a5a3a`), que no és el del logo (`#0f5c45`); falta que ho confirmi. El taronja es distingeix bé del verd fosc i prou bé del blau gris, també amb daltonisme. **(comprovat)** Continua obert: el vegà ha de ser verd, però no cal que sigui fosc **(Nils)**. Provades sis harmonies de la roda de colors; amb un verd clar, el vegetarià no pot ser taronja, perquè amb daltonisme es confonen **(comprovat)**. En Nils dubta entre bosc, albercoc i boira (`#12694a`, `#f9a870`, `#a9b5bc`) i verd, groc i gris (`#185b37`, `#f9e824`, `#c7c7cc`) **(Nils)**. Amb el groc, l'etiqueta «Vegà» no pot ser llima, perquè les dues es confonen **(comprovat)**. **Triats: vegà i destacats `#12694a`, vegetarià `#f9a870`, carta mixta `#98a3a9`** **(Nils)**. El verd `#12694a` passa a ser també el dels botons i el logo, per no tenir-ne dos **(deduït)**. Amb daltonisme, el parell que menys se separa és vegetarià i carta mixta; la icona i el text ho compensen **(comprovat)**.
- **La resta de pantalles, amb el mateix disseny**: maquetes de perfil, configuració, entrada, fitxa i ressenyes, formularis, filtres, escàner, recursos, mode fosc i ordinador, per revisar. **(Nils ho demana)** Hi ha tres propostes: el diari i les ressenyes del perfil en dues pestanyes, els filtres del diari en un sol botó, i els tres colors també per dir com menja qui escriu (el vermell queda només per a productes i plats). **(deduït)** Revisió: un local ensenya una sola nota, sempre amb fulles i mai amb estrelles, també al mapa i a l'inici; la mitjana del perfil porta la fulla; la fulla va darrere del número, una mica més alta que les xifres i centrada amb elles; els formularis no expliquen com funciona el sistema per dins; es pregunta «Com t'identifiques?» i no «Com menges?»; a l'escàner, res no enfosqueix la imatge de la càmera. **(Nils)**
- **Inici d'ordinador**: escanejar un producte és el menys útil allà i va a la dreta, a la mateixa línia que els altres dos. «Trobar restaurants» és el més important i pesa una mica més (més ample i amb la lletra una mica més gran); els altres dos, iguals entre ells i sense exagerar la diferència. Al mòbil continua sent el primer. **(Nils)**
- **Un destacat ha de ser 100 % vegà.** **(Nils)** Ja ho comprovaven un test i `audit:pins` per als locals curats; ara l'API tampoc accepta com a destacat un local de la base de dades que no ho sigui.
- **Vegetarià ja no porta la llet ratllada**, que volia dir el contrari: porta l'ou, com ja feia la carta. **(Nils assenyala l'error; la icona és deduïda)**
- **Títol de la portada: «És vegà?»** en lloc de «Què vols menjar avui?», que era massa restrictiu i feia pensar en un cercador de restaurants com HappyCow. **(Nils demana el canvi)** «És vegà?» no el va convèncer. Ara és «El dia a dia vegà, més fàcil», que surt als mockups que ha donat per bons. **(deduït)**

---

## 2026-12-22 — Privacitat, límits, tancaments i memòria cau de cartes

- **Encàrrec.** Resoldre els tres punts de privacitat i seguretat i deixar a punt la preanàlisi de cartes. **(Nils)**
- **La IP ja no surt de l'API.** S'ha tret `ip-api.com`. Qui no dona permís d'ubicació ni tria ciutat comença a Barcelona. **(deduït, era una de les opcions del roadmap)**
- **Els límits de peticions compten per `CF-Connecting-IP`**, que posa Cloudflare davant de Render, i no per `X-Forwarded-For`, que escriu el client. Comprovat en viu: canviar `X-Forwarded-For` posava el comptador a zero, i enviar un `CF-Connecting-IP` propi dona 403. En IPv6 es compta per xarxa /64. Si algun dia l'API surt de darrere de Cloudflare, cal revisar `client-ip.ts`. **(comprovat)**
- **Tancar un restaurant demana dues persones** en 180 dies. Qui ho indica deixa de veure'l al seu dispositiu. Els locals que no són a la taula `venues` (la majoria dels d'OpenStreetMap) només guarden els avisos en memòria, fins que l'API es reinicia. Per desfer un tancament: a Supabase, tornar `venues.status` a `verified_active` i esborrar la fila de `venue_external_mappings`. **(deduït)**
- **La memòria cau compartida de cartes no havia funcionat mai a producció**: es llegien dues columnes que no existeixen (`payload`, `saved_at`) i l'error quedava amagat. Les 12 cartes més recents donaven 404. Ara es llegeixen bé i els errors surten al registre. **(comprovat)**
- **Una carta es troba encara que el local vingui d'un altre proveïdor**: mateix nom i a menys de 300 m, la mateixa regla que els locals curats. Una altra botiga de la mateixa cadena no hi coincideix. **(deduït)**
- **No se serveixen cartes desades abans del 22-12-2026 d'un local marcat vegà o vegetarià que no sigui curat**: podien tenir tots els plats marcats com a vegans per error. **(deduït)**

---
## 2026-12-22 — Velocitat del veredicte de productes i de l'anàlisi de cartes

- **Encàrrec.** Millorar la velocitat dels dos colls d'ampolla: saber si una cosa és vegana, i l'anàlisi de la carta. **(Nils)** La resta de punts són **(deduït)**.
- **La memòria cau de cartes a Supabase no s'havia llegit mai**: la consulta demanava columnes que no existeixen (`payload`, `saved_at`) i l'error s'ignorava. Ara es llegeix, i abans de buscar el web. Les cartes anteriors al 23-11-2026 es tornen a analitzar, perquè no van passar la segona revisió dels plats vegans.
- **El temps d'una carta és el que triga Gemini a escriure-la** (~500 tokens per segon). S'han provat tres dreceres i s'han descartat comparant plat per plat: llegir la carta en 2–3 parts alhora (perdia plats en alguns intents, multiplica les peticions i només guanyava temps clar en una de tres cartes), un format de resposta més curt i una revisió que només torni els plats dubtosos (perdien plats o en donaven més per vegans). Les instruccions i el format es queden com estaven.
- **Un codi de barres només és en una base d'Open Facts**: es respon amb la primera que el té, sense esperar les altres.
- **Gemini saturat o sense quota** (`gemini.ts`): sense quota es passa al model següent de seguida; si un model triga massa, se n'engega un altre alhora i guanya el primer. Pot gastar una petició més.
- **Fotos de més de 700 kB** es redueixen al dispositiu abans d'enviar-les (2048 px; 3072 px les cartes). El codi de barres es busca abans a la foto sencera amb els formats habituals, i després a una còpia reduïda amb tots.


## 2026-12-22 — Adreces curtes, fotos i ronda de disseny
- **Adreces**: sempre «Carrer, número, població», amb una sola funció (`shortAddress`, a `packages/domain`). Mai «Catalunya, Espanya» ni una ciutat repetida, en cap idioma. **(Nils)** Tampoc codi postal, comarca ni barri. **(deduït)** A l'enllaç d'indicacions s'hi envia l'adreça sencera, que no es veu.
- **Ciutats a la cerca**: les de fora porten regió i país per distingir-les («Toledo, Ohio, United States»); les de Catalunya, només el nom, i de la resta de l'Estat, la regió. **(deduït)**
- **Fotos de les fitxes**: són genèriques, d'arxiu, no dels locals. S'han canviat les que mostren carn, peix, marisc o ous i les que no tenen a veure amb menjar. Una foto que sembli carn però sigui realment d'un plat vegà del local sí que és vàlida. **(Nils)** Un test impedeix que tornin les descartades.
- **Horari al mapa**: diu «Obert ara» o «Tancat ara» en lloc de sortir sempre en verd. Es calcula amb l'hora del dispositiu, també per a ciutats d'un altre fus horari. **(deduït)**
- **Escàner**: el veredicte és una franja a dalt de tot, abans de la foto. **Navegació mòbil**: icona i text. **Carta**: el nom i l'avís d'antiguitat surten una sola vegada. **(Nils ha aprovat la proposta)**
- **Pendent**: mode fosc, escala tipogràfica i estils solts.

## 2026-12-21 — Tercera ronda d'UX: cerca, carta al mòbil, ubicació i pins

- **Encàrrec.** Arreglar els punts 1–7 de la revisió com a usuari corrent, amb compte amb les adreces de les franquícies. **(Nils)**
- **Els locals d'una franquícia no s'ajunten mai**: són llocs diferents. El que fallava era l'adreça: la de Nominatim es retallava a «nom, regió» («Honest Greens, Catalunya»). Ara surt dels camps separats: carrer, número i població. **(Nils: no ajuntar-los; la causa, comprovada)**
- **Cercar un plat («pizza», «sushi») dona restaurants a prop.** Un local curat de més de 150 km només surt si s'escriu el seu nom sencer o la seva ciutat; un poble llunyà, només si és conegut o es diu exactament així. Geoapify es consulta també per nom de local a 10 km, perquè el seu autocompletat prefereix pobles (Pizzale, Pizzarosto). Això pot gastar una segona petició de quota per cerca. **(deduït)**
- **Geoapify també barrejava `diet:vegan=yes` i `=only`**: hi havia pizzeries amb opcions veganes marcades com a 100 % veganes. Ara segueix la mateixa regla que OpenStreetMap (entrada següent). **(deduït)**
- **Afegir la carta al mòbil** s'obre a pantalla completa sobre el mapa (`?upload=1`) i Enrere la tanca. No es recupera el desplaçament de la pàgina sota el mapa, tret el 2026-12-14. **(deduït)**
- **El color del pin diu només com de vegà és el local**; els destacats porten anell i estrella daurats. El daurat d'abans es confonia amb el vegetarià. Hi ha una llegenda al botó «i». **(deduït)**
- **Ubicació**: el nom d'una ciutat destacada només es fa servir a menys de 120 km. Més lluny surt la ciutat real i els destacats diuen d'on són («Destacats a Barcelona»). **(deduït)**
- **La ciutat triada es recorda** només en aquest dispositiu (`localStorage`), i el mapa i la cerca la segueixen. «Fes servir la meva ubicació» l'esborra. La posició detectada no es desa mai. **(Nils: recordar-la; la resta, deduït)**
- **Finestres obertes des del panell del mapa** (iniciar sessió, llistes, editar fitxa) quedaven atrapades sota la capçalera i no es podien tancar. Ara es munten fora del panell. **(deduït)**

---

## 2026-12-21 — Cap fals «100 % vegà» per noms semblants, opcions d'OSM o el que digui el client

- **Encàrrec.** Revisar el projecte, tancar les troballes de l'escenari A i buscar errors, obvis i no tan obvis. **(Nils)**
- **Un resultat de cerca hereta les dades d'un local curat només si és el mateix lloc**: mateix nom (sense accents ni puntuació) i a menys de 300 m. Abans n'hi havia prou que un nom contingués l'altre: «Bar», «Park Café» o «Market» heretaven «Blu Bar» i «ARK» i sortien com a 100 % vegans. **(deduït)**
- **`diet:vegan=yes` d'OpenStreetMap vol dir «té opcions veganes»**, no «local vegà». Només `diet:vegan=only`, o una cuina que digui només `vegan`, fan un local 100 % vegà. El mateix amb `diet:vegetarian`. **(deduït de la definició d'OSM)**
- **L'anàlisi de cartes només suposa «local 100 % vegà» (o vegetarià) per als locals curats.** Aquest context marca tots els plats com a vegans, se salta la revisió plat per plat i el resultat es desa a la memòria cau per a tothom. Abans sortia del camp `isVegan` que enviava el navegador. Conseqüència: un local vegà d'OSM que no és al catàleg s'analitza com qualsevol altre, i algun plat pot sortir «Desconegut». Queda per decidir si es vol una via verificada (roadmap). **(deduït)**
- **Etiqueta, insígnia i pin llegeixen igual** (`apps/web/src/utils/diet.ts`), perquè no diguin coses diferents del mateix local. **(deduït)**
- **Una carta oberta és una entrada de l'historial** (`?menu=1`): Enrere la tanca. Els filtres ja no afegeixen entrades: en obrir `/map` se'n creava una de duplicada. **(deduït)**
- **Classificador `2026.12.1`**: paraules catalanes d'origen animal que no reconeixia, i la L-cisteïna (E920) com a dubtosa. **(deduït)**
- **No canviat, pendent d'en Nils** (roadmap, «Revisar tres punts de privacitat i seguretat»): la IP de cada visitant s'envia a `ip-api.com`; `trustProxy: true` deixa saltar-se els límits de peticions; qualsevol usuari registrat pot amagar un restaurant marcant-lo com a tancat. Tots tres canvien el comportament o la infraestructura, i per això no s'han tocat. **(deduït)**
- **`getZoom` de `null`**: no s'ha pogut reproduir en 16 execucions (escriptori i mòbil, obrint la carta a mig vol del mapa). Els altres mètodes del pont MapLibre–Leaflet ara tampoc no fan res si la capa ja no és al mapa. Si l'estil vectorial no carrega, el mapa passa al fons següent en lloc de quedar-se en blanc. **(deduït)**

---

## 2026-12-14 — Segona ronda d'UX (mòbil i escriptori)

- **Encàrrec.** Una segona passada per trobar errors petits des del punt de vista de la persona, en mòbil i en escriptori. **(Nils)**
- **Enllaç a un restaurant que no existeix**: abans mostrava el primer resultat d'una cerca de text (un restaurant de Bali). Ara només s'accepta un resultat amb el mateix identificador; si no n'hi ha cap, surt «Restaurant no trobat». **(deduït)**
- **Adreces desconegudes**: abans mostraven una pantalla en blanc; ara hi ha una pàgina «No hem trobat aquesta pàgina». **(deduït)**
- **Ciutat triada a l'inici**: el mapa ara s'obre en aquesta ciutat amb `/map?near=lat,lng`, en lloc de la ubicació aproximada. Els destacats mostren el poble, no el carrer, quan l'adreça porta codi postal. **(deduït)**
- **Mapa en mòbil**: ja no es pot desplaçar la pàgina sota el mapa ni hi surt el peu. Navegació: a la fitxa d'un producte, restaurant o carta queda marcada la secció d'on ve. Carta en escriptori: ja no surt del marge, i el text redundant «Carta compartida desada» s'ha tret perquè «Carta analitzada fa…» ja ho diu. **(deduït)**

---

## 2026-12-13 — Repàs d'UX en mòbil: primer el que la persona ha vingut a fer

- **Encàrrec.** Arreglar fricció fàcil de la interfície, sobretot en mòbil, pensant en els objectius de qui fa servir l'app. **(Nils)**
- **Panell del restaurant al mapa**: adreça, horari i botons (Carta, Web, Indicacions, Fitxa) van primer; M'agrada/Vull anar-hi i les valoracions, després. Abans calia passar tot el bloc de valoracions per arribar a la Carta. **(deduït)**
- **Valoracions**: un sol botó «Valora o apunta una visita». N'hi havia dos que feien el mateix, i al mapa el segon no feia res. Sense valoracions ja no es mostra «—/ 5.0», i el text diu «de la comunitat» perquè no contradigui la nota (★) que es veu als destacats. **(deduït)**
- **Horaris** en text llegible («Cada dia: 12:30–16:30») en lloc del format d'OpenStreetMap; el que no s'entén es mostra tal com ve. **(deduït)**
- **Perfil sense sessió**: el botó d'iniciar sessió va abans de les targetes de funcionalitats; abans quedava fora de la pantalla. **(deduït)**
- **`/map?place=…`** («Veure al mapa») obria el panell buit: l'enllaç no es resolia mai en carregar la pàgina. Corregit. **(deduït)**

---

## 2026-12-13 — Benvinguda: el primer pas segueix l'idioma de l'app

- **Què.** El primer pas de la finestra de benvinguda (triar idioma) ja no surt sempre en anglès amb «English» marcat: mostra l'idioma actual de l'app, i el text es tradueix. **(Nils)**
- **Substitueix** un comentari antic al codi («In English by default as requested») sense entrada al registre; aquella opció deixava el pas a mig traduir (títol en anglès, botons en català) i marcava l'idioma equivocat.

---

## 2026-12-13 — L'exploratori es fa a mida de qui el prova (i què en va sortir)

- **Criteris manuals per a tot el que cal veure amb els ulls.** Els automàtics passaven en mil·lisegons i no deixaven comprovar res: només queden automàtics els que es poden mesurar (temps, navegació, errors), i el seu resultat surt a la barra mentre el pas es manté. Filtre, carta i font (C4, C5, C6) són preguntes sí/no. **(Nils)**
- **Preguntes de sí/no amb «Explica-m'ho»**; «Sí» vol dir que es compleix. Abans eren afirmacions amb «Compleix / No compleix» i no es veia què es valorava. **(Nils)**
- **Ritme**: els passos que només comprova el programa avancen sols (5 s); els que acaben en una pregunta no tenen temporitzador, la pregunta és la pausa. Provat primer «tot amb Següent», però no calia input en les comprovacions automàtiques. **(Nils)**
- **L'exploratori final té objectiu i punts per provar**, definits per l'escenari, perquè no derivi cap a caçar errors de tota l'aplicació; i té **Pausa**, perquè el temps s'acabava. Les notes ja no es perden si la pàgina es recarrega. **(Nils)**
- **Obert, sense decidir**: en un restaurant confirmat 100 % vegà, es podria inferir que un plat sense ingredients («el pastís de la casa») és vegà, i els usuaris registrats haurien de poder corregir les dades. Xoca amb el principi de màxima precaució (`docs/architecture.md`): el que no se sap, es mostra com a «Desconegut». **(observació d'en Nils; la tensió és deduïda)**

---

## 2026-12-12 — Valoracions provisionals de fonts externes
- **Decisió**: mentre un local tingui menys de 5 ressenyes pròpies, la seva valoració ve de Barcelona Veg Friendly (punts totals ÷ votants), amb l'etiqueta «Valoració provisional» i un enllaç a la font. El David, responsable de BVEG, hi ha donat permís. **(Nils)**
- **Barreja**: valoració = (5 · externa + Σ pròpies) / (5 + n). La font perd pes a mesura que arriben ressenyes pròpies, com una imputació que s'esvaeix. **(Nils, pes 5 deduït)**
- **Reescalat**: les mitjanes de BVEG van de 4,45 a 5,0. Es mapen linealment a 4,0–5,0 per distingir els locals. A la interfície sempre s'arrodoneix a un decimal. **(Nils)**
- **Coincidència**: per nom i posició, no per id, perquè cada proveïdor té ids diferents. Nom semblant a menys de 150 m, o nom idèntic a menys de 10 km (cadenes amb diverses botigues, com Vrutal o Desoriente). **(deduït)**
- **Tancats**: els 16 locals que BVEG marca com a tancats, i el Quinoa Bar (segons la seva pàgina «In Memoriam»), no hi entren. Els noms genèrics (Tulsi, Equilibrium…) només compten com a tancats a prop de la seva adreça antiga. **(deduït)**
- **Diverses fonts**: si més d'una font valora el mateix local, les seves valoracions es fusionen en una sola, ponderada. Cada font pesa tantes ressenyes com vots tingui, fins a un màxim de 5. Una font que publica una puntuació sense vots, com Spinach, pesa el màxim. La fusió també pesa com a molt 5 ressenyes pròpies. **(Nils demana fusionar; ponderació deduïda)**
- **Mangrove Reviews** (CC BY 4.0, cal atribució): s'importen les ressenyes de locals marcats `diet:vegan=only` a OpenStreetMap. N'hi ha 88 a tot el món, gairebé totes amb un sol vot. L'escala de 0 a 100 passa a 1–5 (0 = 1 estrella, 100 = 5). Les ressenyes de Mangrove sense identificador d'OSM (unes 15.000, de llocs de tota mena) no s'han creuat. **(deduït)**
- **Spinach Guide**: en Nils n'ha obtingut el permís (2026-12-13). S'importa la puntuació pròpia de Spinach dels locals 100 % vegans de les 158 ciutats amb guia, sense rescalar, perquè ja penalitza les que es basen en poques ressenyes. Les fitxes de Spinach també mostren la valoració de Google Maps, però aquesta no s'importa: el permís de Spinach no cobreix les dades de Google. Només s'inclouen els locals 100 % vegans que surten a la llista de cada ciutat (els 400 millors). **(Nils, abast deduït)**
- **Spinach, dades importades**: 4.137 locals oberts amb puntuació (de 4.141; se n'han descartat els tancats i els que no tenien puntuació ni coordenades). Coincideixen amb 57 dels 130 locals destacats; en 14 de Barcelona es fusionen amb BVEG, i Kaf (Copenhaguen) amb Mangrove. **(deduït)**
- **Dades fora del paquet web**: les dades de les fonts (unes 700 kB) només les carrega l'API, a `external-rating-sources.ts`, que l'índex del paquet no exporta. Les valoracions dels locals destacats es precalculen a `data/external-ratings/curated.json` amb `npm run ratings:curated`, i un test falla si queden desfasades. Així el paquet web no creix. **(deduït)**
- **PlantsPack**: en Nils n'ha obtingut el permís. S'importa la mitjana de les ressenyes d'usuaris (1–5) dels locals 100 % vegans que en tenen, sense rescalar. Cada local pesa tants vots com ressenyes té, i en tenen una o dues, així que pesa poc al costat de BVEG i Spinach. La descàrrega respecta el robots.txt (10 s entre peticions, sense `/api/`). Resultat (2026-12-14): 152 locals de 1.404 ciutats. Coincideixen amb 7 locals destacats: 5 es fusionen amb Spinach o BVEG, i 1990 Vegan Living (Berlín) i Mallow (Londres) són nous. **(Nils, abast deduït)**
- **Berlin-Vegan**: en Nils n'ha obtingut el permís. El JSON obert de 148 locals vegans de Berlín té ressenyes de text però cap puntuació, així que no aporta valoracions; pot servir per contrastar els locals de Berlín. **(deduït)**
- **Vanilla Bean (ara Future Maps)**: en Nils n'ha obtingut el permís, però la seva «Future Rating» mesura la sostenibilitat, no el menjar, i el web ja no té fitxes de locals. No s'importa. **(deduït)**
- **VegOresto**: en Nils n'ha obtingut el permís, però el directori públic ha tancat (el domini redirigeix a un web per a professionals, sense ressenyes). No s'importa. **(deduït)**
- **Vegan Friendly**: sense permís, no s'importa. **(Nils)**
- **Your Vegan Passport**: també hi ha permís, però el seu directori (471 locals, 403 100 % vegans) no té cap ressenya. No aporta valoracions. **(deduït)**
- **abillion**: també hi ha permís, però la plataforma va tancar el 23 de març de 2026 i el web ja no té dades. Caldria que n'enviessin una exportació. **(deduït)**
- **Fonts descartades**: HappyCow no permet reutilitzar les seves dades. Google, Yelp i Tripadvisor prohibeixen guardar o barrejar valoracions. Qualsevol font nova necessita permís escrit o una llicència oberta. **(deduït)**

---

## 2026-12-04 — Hub curat de Copenhaguen

- **Què.** Nou hub `copenhagen` amb 16 locals 100 % vegans (10 destacats). Excepció a «no s'afegeixen hubs fora de Catalunya», perquè en Nils hi viatja i ho ha demanat. **(Nils)**
- **Els locals no vegans amb bones opcions veganes no entren al hub**: els destacats continuen sent 100 % vegans per contracte. **(Nils)**
- **Dades contrastades amb dues fonts** (Spinach Guide i HappyCow, consultades el 2026-12-04) i coordenades comprovades amb Photon. Horari només quan les dues fonts coincideixen; si no, el camp es deixa buit (Bistro Lupa, Beyla, Madenitaly, Moo Moo, Thunberg's, Coccoline). La valoració és la de Spinach. Urten, Greenburger, Plant Power Food i Café Ñ no surten a cap llistat actual, i per això no s'hi han posat. **(deduït)**

## 2026-11-28 — Escenaris exploratoris amb una persona al circuit

- **Què.** `npm run explore` executa escenaris en un navegador visible i lent, amb criteris de codi i de persona, un exploratori final i un informe (`docs/exploratory.md`). Es diuen «exploratoris» tot i que, estrictament, tenen guió. **(Nils, també la terminologia)**
- **No són al CI ni a `npm run check`**: depenen d'una persona i s'executen a petició, només els de la zona que es treballa (`--area`). **(Nils)**
- **Mida i forma uniformes**: viatges d'una persona que travessen diverses funcionalitats, 6–8 passos, ~10 minuts, la mateixa plantilla, més quatre criteris transversals automàtics. Previstos: A (fet), B carta pròpia i publicar-la, C escàner, D sortir a menjar i apuntar-ho, E aportar un restaurant, F primera visita i compte, G teclat i lector de pantalla. **(Nils va demanar més escenaris i interacció entre funcionalitats; la llista és deduïda)**
- **Res no es desa**: API en memòria que mai es reutilitza, perfil de navegador net i guarda que bloqueja qualsevol altra escriptura. **(Nils)**
- **Primeres troballes de l'escenari A** (dades de prova, escriptori i mòbil), encara sense corregir: un error de JavaScript `getZoom` de `null` en obrir una carta des del mapa (el pont MapLibre–Leaflet, a la part que `guardBridgeTransitions` no cobreix); i el botó Enrere del navegador no tanca la carta, perquè la vista de carta no és una entrada de l'historial i Enrere només treu el filtre. **(deduït)**

---

## 2026-11-28 — Pre-anàlisi de cartes de Barcelona i prioritats fins a la beta

- **Prioritat fins a la beta: el producte.** Les arrencades en fred de l'API, reclutar 20 persones de prova i els perfils de Liberapay i GitHub Sponsors passen a «Aparcat». **(Nils)**
- **Pre-analitzar 100–500 cartes de Barcelona**, prioritzant els locals oberts, vegans, populars i de Sant Gervasi. És una prioritat, no una restricció. **(Nils)**
- **Popularitat: no hi ha dada gratuïta.** OpenStreetMap no té ressenyes. Com a aproximació, `eval/menu-priorities.json` recull els noms de JustVeg, Plantspack i mitjans; cada llista on surt un local suma punts (`npm run preanalyze:menus`). Descartats: GastroRanking (el seu «vegà» és una etiqueta genèrica), HappyCow i Google Places (sense API utilitzable o amb termes que impedeixen desar-ne el contingut). **(deduït)**
- **Els directoris queden desfasats.** Rasoterra ha tancat (Time Out, abril del 2026, llegit només en un fragment de cerca) i JustVeg encara el llista. L'script exclou els tancats de la llista `closed` o amb etiquetes de cessament a OSM, i amb `--check-sites` baixa de posició els webs que no responen (no n'hi ha prou com a prova: 30 de 119 no responien, entre ells locals que sembla que són oberts). **(deduït)**
- **Comprovació de tancat amb Gemini i cerca de Google** (`--check-open`, `--open-cache` per reprendre-ho). Un local només s'exclou si Gemini diu «tancat» **i** cita almenys una font; sense font, queda com a desconegut. Provat amb 3 locals oberts; el camí «tancat» només el cobreix un test unitari perquè la quota gratuïta es va exhaurir (429) a la quarta consulta. Amb el pla gratuït cal repartir-ho en diversos dies. **(Nils ho va triar; la implementació és deduïda)**
- **Abast real: uns 250 llocs.** OSM dona uns 250 llocs vegans o nomenats a les llistes, pocs de Sant Gervasi. Arribar a 500 vol dir afegir «amb opcions veganes» o ampliar el barri. **(deduït)**
- **Franquícies: sense decidir.** Proposta: una carta per marca (`brand:wikidata`) amb excepció si un local té font pròpia, i l'avís «pot variar segons el local». Mentrestant l'script les deixa apart i no n'analitza cap (`--include-chains` per afegir-les). **(Nils ho ha plantejat; la proposta és deduïda)**
- **Corregit: falsos «vegà» per `diet:vegan=yes`.** La ruta de cerca convertia `diet:vegan=yes` (que vol dir *té opcions veganes*) en `isVegan`, i l'analitzador (`menu-analyzer.ts`) força cada plat a «vegà» quan hi ha `isVegan`: un local amb opcions veganes podia sortir amb tota la carta «vegana». El codi vigent és el del 21-12-2026. **Les cartes ja desades a la memòria cau de Supabase amb `isVegan` per aquest motiu continuen erronis**: cal revisar-les o esborrar-les. **(deduït; en Nils ho va demanar corregir)**
- **Risc detectat (corregit el 22-12-2026): la memòria cau no troba les cartes.** Es desa per `id`. Si la cerca troba el local amb Geoapify (`geoapify-…`), no troba la carta pre-analitzada amb l'id d'OSM (`osm-N-…`). Cal una clau secundària (nom i coordenades) abans de pre-analitzar de debò. **(deduït)**

---

## 2026-11-24 — Codis d'Amazon i cosmètics mal classificats

- **Fase 0 complerta.** Les migracions `202611220001_account_deletion.sql` i `202611220002_usage_counters.sql` estan aplicades a Supabase (comprovat amb una consulta al SQL Editor: taula, funció i les tres claus foranes amb `on delete set null`). El bloc «Ara» del roadmap queda buit. **(comprovat per en Nils)**
- **Pendents de decidir per en Nils:**
  - **Quota de Gemini.** El 23 i 24-11-2026 es va exhaurir (429). Mentre passa, fallen la cerca web de productes i enllaços, les fotos i les marques; la lectura de codis no en depèn. Decidir facturació o un altre pla.
  - **Marca 100 % vegana.** Proposta: si la comprovació de la marca troba (amb fonts) que tota la gamma és vegana, un producte sense ingredients passa de «Desconegut» a «Probablement vegà», amb una frase fixa. Mai «Vegà». No implementat.
  - **Productes sense res d'origen animal plausible** (videojocs, electrònica): «Probablement vegà»; on és plausible i no hi ha informació, «Desconegut» (entrada del 23-11-2026, encara sense confirmar).
- **Base de dades pròpia (proposta, no implementada).** Discutida el 23-11-2026; és al roadmap.
  - Una sola base de dades (el Postgres de Supabase), una taula per tipus de cosa: `productes` (ampliant l'actual per codi de barres), `marques` i `usos_amagats`. Cap dada de qui consulta.
  - Productes: categoria lliure (la dona la IA; cap codi en depèn), manera de jutjar fixa (composició, materials, procés amagat, experimentació de la marca, experimentació obligatòria per llei, ús d'animals, redirecció), composició o materials, veredicte i motiu de les regles (text fix en els dos idiomes), fonts, mes de comprovació i revisat a mà. Es guarda la composició perquè, si milloren les regles, es pugui tornar a jutjar tot sense IA.
  - Marques: només per a cosmètica i neteja. Estat, certificació, fonts, mes de comprovació, revisat. No es guarda el resum generat: la interfície escriu una frase fixa a partir de l'estat. **La data no es mostra mai** (en Nils no la vol a la interfície); es guarda el mes per revisar cada 6 mesos de mica en mica, i els «desconeguts» al cap d'un mes, per no gastar tota la quota alhora.
  - Usos amagats: categoria → què pot portar d'origen animal → explicació → font. Prou petita per anar sencera a la instrucció de la IA; sense RAG ni vistes materialitzades.
  - Tipus de salut (medicaments i suplements): l'experimentació obligatòria per llei no penalitza; els excipients sí (gelatina, lactosa, D3 de lanolina). Vi i cervesa (clarificants), com a millora del menjar.

- **Cap icona d'«estrelles» (Sparkles) per a les respostes automàtiques.** A en Nils no li agrada; la nota «Reconeixement automàtic» va sense icona. **(ho ha demanat en Nils)**
- **Adhesius d'Amazon.** `X00…` (FNSKU) és l'etiqueta de magatzem d'Amazon: identifica l'article al seu estoc, no el producte, i cap font pública no la tradueix. Ara l'escàner ho diu i demana el codi de barres de l'envàs o una foto. `B0…` (ASIN) sí que és el producte: es comprova la seva pàgina d'Amazon directament. **(ho va trobar en Nils amb un multivitamínic)**
- **Cosmètics arxivats com a menjar a Open Food Facts.** Una crema solar Altruist hi era amb categories en neerlandès («Zonnebrand») i sortia com a menjar. Ara les categories i el nom (p. ex. «SPF 50») es reconeixen com a cosmètica en diversos idiomes. Sense llista d'ingredients continua sent «Desconegut» fins que la cerca web (Gemini) la trobi. **(ho va trobar en Nils)**
- **La lectura amb la webcam del portàtil no té solució al programari:** 1280×720 i focus fix. De prop el codi surt borrós i de lluny té ~2 píxels per barra. Provat amb `scripts/read-frame.ts` sobre fotogrames reals: cap ajust ni tractament d'imatge no el llegeix. Al mòbil sí que el llegeix. **(diagnosticat amb en Nils)**

## 2026-11-23 — Càmera negra a Firefox i neteja de l'escàner

- **Cruelty-free: compta només la marca, a tot el món (Xina inclosa), no l'empresa mare.** Substitueix el criteri d'abans, que també castigava la marca per l'empresa mare (CeraVe per L'Oréal). Si la marca en si no experimenta amb animals, n'hi ha prou. L'empresa mare ja no es demana ni es mostra. **(ho ha decidit en Nils)**
- **La previsualització de la càmera no s'inverteix (sense efecte mirall).** Es va provar d'invertir la webcam com en una videotrucada, però en Nils la vol com a les altres branques: la imatge tal com arriba de la càmera. **(ho ha decidit en Nils)**
- **Una sola càmera a l'escàner.** Fora les pestanyes «Codi de barres» i «Càmera»: la càmera llegeix codis sola i té un obturador per fotografiar el que no en té (etiqueta, roba, activitat). Cada foto, feta o pujada, busca primer un codi al mòbil (gratis i exacte) i només si no n'hi ha cap va a la IA. Un sol botó «Puja una imatge» substitueix «Foto del codi de barres» i l'antic «Puja una imatge». Escriure ingredients queda plegat a sota. **(ho ha demanat en Nils)**
- **Formats de codi, mesurats** (`scripts/bench-barcode-formats.ts`): amb els 13 formats, ZXing tardava ~0,7 s per fotograma Full HD (la pàgina es congelava a cada intent a l'iPhone, Firefox i Chrome d'escriptori); amb EAN/UPC + QR + Code 128, ~0,15 s, amb les mateixes lectures i cap lectura falsa en cap dels dos casos. Data Matrix sol triplica el temps, així que només es busca a les fotos (un sol intent). **(deduït, mesurat)**
- **Zoom 1,5× on la càmera ho permet** (mòbils), perquè no s'acosti tant el codi que quedi borrós. No mesurat: és un canvi petit i les webcams no tenen zoom. **(acordat amb en Nils)**
- **Web Worker per a la lectura: ajornat.** Era la segona millora proposada, però amb els formats reduïts el bloqueig passa de ~0,7 s a ~0,15 s per intent a l'escriptori. Només val la pena si en un iPhone real la previsualització va a batzegades. **(deduït)**
- **El lector de cartes pot respondre «no és una carta».** Amb 22 enllaços (12 cartes reals i 10 que no ho són), 6 de cada 9 no-cartes vives es llegien com a cartes: d'un article de la Viquipèdia o d'una ressenya en treia «plats». Ara la IA decideix primer si és la carta d'un local; si no ho és, l'escàner comprova l'enllaç com un enllaç normal. Després del canvi, les 10 no-cartes surten bé. Les adreces amb «carta» o «menu» continuen anant directes al lector (és el cas habitual i estalvia una crida), perquè la xarxa de seguretat ja n'atura els errors. **(ho ha demanat en Nils; criteri deduït de la prova)**
- **Pàgines de repartiment (Glovo…) acceptades com a cartes quan s'escanegen o s'enganxen**; només es rebutgen els perfils de xarxes socials. Des del mapa, la regla anterior no canvia. PDF de cartes fins a 20 MB (els que porten fotos en fan més de 10). **(deduït)**
- **Els enllaços d'Amazon fallaven per culpa nostra, no d'Amazon.** El límit de 2 MB rebutjava la pàgina real (≈2,3 MB, amb ingredients); ara són 5 MB. Si Amazon respon amb una pàgina antirobots (captcha, estat 200), es tracta com a bloquejada en lloc de jutjar-la. I la cerca web fallava sovint perquè el model enviava `concerns` com a text en lloc de llista: ara s'accepten totes dues formes. Era la causa dels bolquers «Desconegut». **(deduït, provat amb Amazon, Decathlon i Carrefour)**
- **Pel·lícules i videojocs (producció amb animals, escenes no veganes) queden fora de la primera versió.** Aparcat al roadmap. **(ho ha decidit en Nils)**
- **Cosmètics: un sol veredicte, després de comprovar la marca.** Abans sortia «Desconegut» i, uns segons després, la comprovació de la marca deia que l'empresa mare experimenta amb animals. Ara el veredicte espera la marca, tret que els ingredients ja diguin «no vegà». Si la marca experimenta amb animals, el veredicte és «No vegà» amb una frase fixa (no generada): el mateix cas sempre es llegeix igual. **(ho ha demanat en Nils)**
- **«Empresa mare», mai «empresa matriu».** **(ho ha demanat en Nils)**
- **Les respostes de la IA van en l'idioma de la interfície**, encara que la pàgina estigui en un altre idioma. **(ho ha demanat en Nils)**
- **Temps màxim de 45 s per resposta de Gemini**, amb 25 s per model. Un model saturat pot trigar més de 30 s a respondre «ocupat». Per a enllaços bloquejats, la cerca i les paraules de l'adreça van en paral·lel. **(deduït de les proves)**
- **Productes sense res d'origen animal plausible** (videojocs, electrònica): «Probablement vegà». **Productes on és plausible** (cosmètica, bolquers amb loció, roba) i sense informació: «Desconegut», pel principi de màxima precaució. **(proposat, pendent que en Nils ho confirmi)**
- **Enllaços de botigues provats amb 8 productes triats abans de mirar el resultat** (Amazon, Decathlon, Lush, Carrefour). Decathlon, Carrefour i, a vegades, Lush bloquegen la descàrrega (403). Ara: pàgina → cerca web amb fonts → paraules de l'adreça. **Des de l'adreça sola es pot dir «no vegà» (llana, xocolata amb llet), però mai «vegà»**: un veredicte positiu es torna «desconegut». **(deduït, principi de màxima precaució)**
- **La llista d'ingredients d'una pàgina la jutgen les regles, no el model.** I en menjar sense llista, «no vegetarià» només es manté si les regles troben carn, peix o gelatina a l'explicació del model: Gemini deia que la Nutella i les galetes amb xocolata amb llet eren «no vegetarianes». **(deduït de les proves)**
- **La cerca web per a pàgines bloquejades depèn de la quota de Google Search grounding**, que avui donava 429. És la mateixa decisió de quota/facturació pendent d'en Nils. **(pendent)**
- **La imatge negra era la càmera ocupada per una altra pestanya**, no la resolució. Firefox l'obria però no enviava cap fotograma. Ara, si en 3,5 s no arriba cap fotograma, l'escàner la reobre sense demanar mida i, si continua sense imatge, mostra un missatge clar en lloc d'un requadre negre. També es demana 1280 d'amplada en lloc de Full HD. **(diagnosticat amb en Nils)**
- **Fora el mode de diagnòstic `?camera-debug` i el text d'ajuda sobre la imatge.** El diagnòstic ja havia fet la seva feina, i el text tapava la imatge. **(ho ha demanat en Nils)**
- **El camp manual accepta enllaços i els comprova de seguida**, sense el pas «codi detectat» que té un escaneig. La foto del codi de barres va sota el camp manual. **(ho ha demanat en Nils)**
- **El nom de la pestanya continua sent «Escàner».** «És vegà?» es va considerar, però és més llarg i encaixa pitjor amb la icona a la barra del mòbil. **(en Nils ho deixa així de moment)**

## 2026-11-22 — Webcams de baixa qualitat i cosmètica dubtosa
- **Lector** **(deduït, mesurat)**:
  - Amb `scripts/bench-barcode-reader.ts` (fotogrames sintètics de webcam de 640×480), la lectura depèn de tenir unes 3 píxels per barra i poc desenfocament; cap opció del lector ho canvia gaire.
  - El retall del centre empitjorava la lectura i s'ha tret.
  - S'accepta la primera lectura vàlida (ZXing no va donar mai cap codi erroni), cosa que redueix a la meitat l'espera quan només alguns fotogrames es llegeixen.
  - Enfocar la imatge per programa es va descartar: +3 lectures de 72 al triple de CPU.
  - Per a una webcam d'escriptori, el límit és físic (resolució i enfocament fix): la foto del codi és la sortida.
- **Cosmètica** **(Nils va trobar el cas: Bulldog, vegana i cruelty free, sortia «dubtosa»)**:
  - La cerca web ara també es fa si el dubte només ve d'ingredients d'origen incert, o si un producte que no és menjar no té marca.
  - Es manté la llista de la base de dades; la web hi afegeix la marca i la declaració vegana del fabricant.
  - S'ha tret l'avís «sense certificació cruelty-free a les bases de dades obertes», que donava a entendre el contrari del que volia dir.

## 2026-11-22 — Segona revisió dels plats vegans, errors d'OCR i dos fluxos més amb E2E
- **Plats vegans** (`menu-verification.ts`) **(deduït)**:
  - Les regles passen pel nom i la descripció dels plats «vegans».
  - Després, una crida de Gemini revisa només aquests plats buscant ingredients animals que el tipus de plat sol amagar.
  - Només pot rebaixar veredictes; «possible» deixa el plat com a probablement vegà amb què preguntar.
  - No s'aplica a locals 100 % vegans. És la primera idea de la llista de tècniques d'IA (probabilitat estimada ~65 %).
- **Errors d'OCR** **(deduït)**:
  - Només en text llegit d'una foto, les paraules a un error típic d'OCR d'un terme animal passen a dubtoses.
  - La distància d'edició simple es va descartar: marcava 6 etiquetes vegetals del conjunt daurat amb paraules reals («boisson»/«poisson», «frisch»/«fisch»).
  - Límit conegut: «truita» (truita de patates o el peix) surt com a no vegetariana; l'error va en la direcció prudent.
- **E2E**: cerca → carta i registre al diari, a escriptori i mòbil. Van destapar un error real del mapa: el pont MapLibre-Leaflet petava si el mapa desapareixia durant el vol cap a un restaurant. **(deduït)**

## 2026-11-22 — Productes de qualsevol tipus: combinar fonts, cercar a la web i verificar la cita
- **Problema real**: una crema solar vegana (Altruist, 8719327023839) sortia «desconeguda» amb Open Food Facts com a font. El producte hi és arxivat com a menjar, sense marca ni ingredients, i el registre buit guanyava. **(Nils ho va trobar; va demanar una solució general, no per a aquest cas)**
- **Decisió** (`product-resolver.ts`) **(deduït)**:
  - Es combinen tots els registres d'Open Facts: un registre amb ingredients guanya a un de buit, i si n'hi ha diversos, el més restrictiu.
  - Sense ingredients enlloc, o amb un codi desconegut, una cerca web identifica el producte (nom, marca, tipus) i en busca la llista d'ingredients.
  - **La llista només s'accepta si la pàgina citada la conté de debò**: el servidor la descarrega i ho comprova. Gemini a vegades torna llistes completes sense cap font de cerca, i poden ser inventades.
  - La llista la jutgen les regles. Una declaració vegana del fabricant pot resoldre dubtes d'origen (glicerina), però tot el que ve de la web es queda en «probablement» i es marca com a automàtic.
  - Una cerca fallida (quota, resposta buida) no es desa, perquè es torni a provar.
- **Lector de codis** **(deduït)**:
  - Firefox i els navegadors sense lector natiu usen ara ZXing (WebAssembly, compilat amb l'app) en lloc de ZBar, que llegia malament les webcams d'escriptori.
  - S'ha afegit «Foto del codi de barres» per quan la càmera en directe no ho aconsegueix.
  - És un canvi de servei, però per qualitat, no per velocitat: arregla un error que Nils va trobar.
- **Avaluació**: grup `coverage` amb productes triats primer i buscats després. El grup antic de codis de barres queda marcat com a esbiaixat. **(Nils ho va demanar)**
- **Límit conegut**: les cerques amb Google són irregulars (respostes buides, quota gratuïta diària) i, en el pla gratuït, el model de reserva (Gemini 3.5 Flash) es queda sense quota aviat.

## 2026-11-22 — Conjunt d'avaluació amb casos reals i on encaixa cada tècnica d'IA
- **Fet**: `npm run eval:scan` passa 56 casos reals (`eval/scan-cases.json`): 21 codis de barres de supermercat, 13 webs (Viquipèdia, zoo, aquari, Santuari Gaia), 14 descripcions de roba i activitats, 8 marques de cosmètica. Es pot executar per grups (`-- barcodes`) i surt amb error si hi ha algun fals vegà. **(Nils ho va demanar)**
- **Primera execució** (22-11-2026):
  - Webs i descripcions: 26/26 correctes.
  - Marques: 6 correctes, Garnier sense resposta (el resum deia «certificada» però sense fonts de cerca, i la regla el descarta) i 1 error de quota.
  - Codis de barres: 10/21, amb **1 fals vegà**.
- **Què es va trobar i arreglar** (deduït):
  - El text d'ingredients per defecte de la Nutella a Open Food Facts era «sugar, palm oil». Ara es classifiquen tots els idiomes, guanya el més restrictiu, i els al·lèrgens declarats (llet, ou, peix) descarten «vegà».
  - Open Food Facts respon amb pàgines d'error quan rep moltes peticions seguides; ara es reintenta una vegada.
  - Després dels arranjaments, codis de barres 19/21 i 0 falsos vegans. Els 2 restants són caigudes puntuals d'Open Food Facts.
- **Límits** (deduït):
  - Les expectatives de 4 marques estan marcades `review: true`.
  - Encara no hi ha fotos: es posen en local a `eval/photos` (fora de git, per privacitat i per l'Espai Segur).
- **Tècniques d'IA valorades** (deduït; Nils va demanar no descartar-les sense pensar-hi):
  - **Primer**: revisar només els plats que surten vegans a les cartes; les correccions de la comunitat com a dades; coincidència aproximada per als errors d'OCR; doble resposta a les fotos.
  - **Barat i obert**: un servidor MCP públic perquè els assistents d'IA consultin Vegan Tools.
  - **Per més endavant**: models propis per destil·lació (quan hi hagi milers de correccions) i LangGraph (si la cerca de reserva passa de 2–3 passos).

## 2026-11-22 — Escàner universal: codi de barres o càmera, i què fa la IA
- **Demanat**: qualsevol codi de barres o QR (menjar, roba, cosmètica amb el cruelty free de la marca, activitats), pestanyes «Codi de barres» i «Càmera», i una càmera universal (una activitat com muntar a cavall, o un producte sense codi). L'MCP no es descarta del tot per als QR que porten a una web desconeguda. **(Nils)**
- **Com**:
  - Una foto o un enllaç desconegut (botó «Comprova aquest enllaç») es classifica amb Gemini: etiqueta, menjar, cosmètica, roba, activitat, lloc, carta o altres (`universal-analyzer.ts`).
  - Els productes d'Open Products Facts es jutgen pel nom.
  - La marca de cosmètica es consulta amb Google Search i es mostren les fonts. **(deduït)**
- **Regles de qualitat** (deduït):
  - Una etiqueta d'ingredients només es transcriu; el veredicte el dona el classificador determinista.
  - El reconeixement automàtic mai no dona «vegà» definitiu (`capAutomatedVerdict`) i sempre es mostra com a «Reconeixement automàtic».
  - Un «cruelty free» sense cap font de cerca es descarta.
- **Enllaços**: es comproven només si la persona ho demana, perquè alguns QR porten enllaços privats (pagaments, invitacions).
- **MCP**: el cas dels QR desconeguts el cobreix el servidor (descarrega la pàgina amb protecció SSRF i la classifica). Un MCP només caldria si un agent d'IA hagués de triar entre eines, i aquí el flux és fix. Es pot reconsiderar si apareixen casos que el flux fix no resol. **(deduït; Nils no ho descarta)**
- **Cost**: cada foto, enllaç comprovat o marca nova és una crida a Gemini (les marques es desen 24 h a la memòria). Es mesura amb els comptadors `gemini.scan_photo`, `gemini.scan_text` i `gemini.brand`.

## 2026-11-22 — Receptes desactivades fins que tinguin la qualitat de la resta
- **Decisió**: el receptari i el veganitzador de receptes queden amagats (enllaços, targeta de la portada i rutes `/recipes`, que redirigeixen a l'inici). El codi es manté; es tornen a activar amb `RECIPES_ENABLED` a `apps/web/src/features.ts`. **(Nils)**
- **Per què**: «millor un abast més limitat però d'alta qualitat que no pas qualitat heterogènia». **(Nils)** Matisa l'entrada «L'abast ampli és deliberat» del 16-11: l'amplitud es manté on la qualitat és alta.

## 2026-11-22 — Escàner universal: un enrutador determinista, sense model ni MCP
- **Context**: Nils va proposar un classificador de categoria i potser un MCP amb una eina per a cada tipus de producte, i treure el requadre verd de la càmera. **(Nils)**
- **Decisió**: `classifyScannedCode` (domini) decideix què és cada codi: producte (codi de barres amb dígit de control vàlid, QR GS1 Digital Link, enllaç d'Open Facts), carta de restaurant, altre enllaç o text. La categoria del producte (alimentació, cosmètica, altres) la dona la base de dades que el coneix: Open Food, Beauty i Products Facts, consultades alhora. **(deduït)**
- **Per què no un model ni un MCP**: el codi ja diu què és, així que un model només afegiria latència, cost i errors a una decisió exacta. Un MCP serveix perquè un agent d'IA cridi eines; aquí no hi ha cap agent a l'escàner. **(deduït)**
- **Requadre verd retirat**: el lector analitza tota la imatge, i el requadre feia creure que el codi hi havia de cabre. **(Nils ho va suggerir)**
- **Qualitat de lectura**: els codis amb dígit de control incorrecte s'ignoren com a lectures errònies; Full HD, enfocament continu i llanterna quan el mòbil en té.
- **QR de carta**: obre `/scan/menu`, que analitza la carta i mostra què es pot demanar.

## 2026-11-22 — El diari de visites era llegible per qualsevol
- **Trobat** (deduït): `GET /v1/users/:id/visits` no demanava autenticació, i el diari inclou notes personals. Ara només el pot llegir el propietari. El Top 4 continua sent públic (no conté notes).
- **Esborrat de compte**: `DELETE /v1/users/me` esborra ressenyes, visites, Top 4 i l'usuari de Supabase Auth; si un pas falla, la petició falla i l'app no diu que s'ha esborrat. Cal aplicar la migració `202611220001_account_deletion.sql` a Supabase.

## 2026-11-22 — Comptadors d'ús agregats, sense pantalla pròpia
- **Decisió**: taula `usage_counters` (dia, mètrica, recompte) amb peticions per plantilla de ruta, encerts de la memòria cau de cartes i crides i tokens de Gemini per funció. Es consulten al tauler de Supabase; no s'ha fet cap endpoint ni panell. **(deduït, AGENTS.md §4.7)**
- **Privacitat**: mai identificadors d'usuari, ubicacions, cerques ni identificadors de restaurant.
- **Límit conegut**: «cartes consultades per setmana» (la mètrica nord) s'aproxima amb `menus.cache.hit` i les rutes de cartes; les cartes curades que el web mostra sense passar per l'API no es compten.

## 2026-11-22 — Mapa: només millores internes mentre es decideix el fons
- **Fet**: en passar el ratolí per la llista ja no es reconstrueixen tots els marcadors, i les etiquetes de nom només es creen on es veuen. Sense canvi visible. **(deduït)**
- **No fet**: la migració a MapLibre sol (proposta pendent del roadmap). L'ordre de fons preferit del mateix dia (CARTO, Geoapify, OpenFreeMap) fa que MapLibre només es carregui com a reserva, així que cal tornar a mesurar abans de decidir. **(deduït)**

## 2026-11-22 — Ordre preferit dels fons del mapa
- **Preferència**: CARTO Voyager primer, Geoapify OSM Bright Smooth segon, i OpenFreeMap com a fallback sense clau. Quan una font falla, el mapa passa a la següent. **(Nils)**
- **Per què**: Nils recorda que els fons anteriors tenien més color que OpenFreeMap `positron`. Voyager i OSM Bright Smooth necessiten clau gratuïta (CARTO des del 25-09-2026 i Geoapify); sense claus el mapa segueix funcionant amb OpenFreeMap. **(Nils)**
- **Protomaps**: Nils el vol com a tercera opció, però encara no és possible: el fitxer PMTiles del planeta fa uns 120 GB i l'API allotjada necessita clau. Pendent de decidir on s'allotja. **(deduït)**
- **Atribució**: s'escurça a «© OpenFreeMap © OpenMapTiles © OpenStreetMap», i es treu el prefix «Leaflet». **(Nils ho va demanar)**

## 2026-11-22 — Idioma accessible sense compte
- **Problema**: sense iniciar sessió no es podia canviar l'idioma (ni el tema). El selector de la capçalera es va treure el 3-10-2026 (`7b5cd94`) en crear la pàgina de Configuració, que només s'enllaçava des del perfil amb sessió. **(Nils ho va detectar)**
- **Decisió**: tornar el selector de banderes a la capçalera, a totes les pàgines, i mostrar l'enllaç a Configuració també al perfil sense sessió. **(Nils va triar «capçalera i perfil»)**
- **Retirat**: `SettingsModal.tsx`, la versió antiga de la configuració, que no s'usava enlloc. **(deduït)**
- **Pendent de valorar**: els botons de bandera fan 28×19 px, per sota dels 44 px recomanats per tocar amb el dit; és el disseny original i no s'ha canviat.

## 2026-11-21 — `main` protegida: tot entra per PR amb la CI en verd
- **Decisió**: protecció de branca a GitHub sobre `main`, també per a administradors: cal una PR (sense aprovació obligatòria, perquè és un sol desenvolupador) i que passin Typecheck, Tests, Audits, Production build i E2E. Sense force-push ni esborrat de `main`. Les branques remotes s'esborren en fusionar. **(Nils va dir que sí)**
- **Per què**: el 15-11-2026 una fusió d'una sessió d'agent (`ccb8f9b`) va trencar `main` perquè es va pujar sense esperar la CI. Amb diversos agents treballant en paral·lel, és el control que atura un error abans de producció. **(deduït)**
- **Alternativa descartada**: construir arquitectura d'IA pròpia (orquestració d'agents, indexació del codi). Els problemes reals havien estat de verificació i de context, no de falta d'eines. **(deduït; Nils ho havia preguntat)**
- **Fusió automàtica** (22-11-2026): activada al repositori perquè una PR es fusioni sola quan passa la CI. **(Nils)**
- **Conseqüència**: la CI només s'executa en PR i en pujades a `main`, així que el flux és sempre branca → PR → fusió. `strict` desactivat: no cal rebasar una PR si `main` ha avançat.

## 2026-11-18 — Velocitat: cap canvi de producte sense validar-lo
- **Decisió**: els objectius de velocitat estan bé, però no es canvia la interfície, els serveis ni els proveïdors només perquè potencialment siguin més ràpids sense comentar-ho abans. **(Nils)**
- **Com s'aplica**: si una mesura suggereix un canvi visible o de servei, es proposa amb la xifra i s'espera el sí. Els arranjaments interns invisibles i els bugs no cal consultar-los. Regla a `AGENTS.md` §4.7.
- **Revisió del que ja es va fer el mateix dia**:
  - Els vídeos de `/recursos` ara es carreguen en prémer «Reprodueix». És un canvi visible fet per velocitat i privacitat (YouTube enviava la IP de cada visitant a Google). Validat per en Nils el mateix dia: es manté. **(Nils)**
  - Motor de l'escàner compilat amb l'app en lloc de baixar-lo de jsdelivr: canvi intern, sense efecte visible; arregla el funcionament sense connexió i la petició a tercers.
  - Fragments del build i la funció d'icones de cuina en un mòdul a part: interns.
  - «Mapa ràpid al mòbil» i «Portada més lleugera» queden al roadmap com a propostes pendents de validar.

## 2026-11-18 — Proves de mòbil i escriptori, i un estàndard de velocitat
- **Context**: Nils va trobar que la càmera no funcionava a l'escàner de codis (com si no tingués permís) però sí a la foto d'ingredients, i que hi ha processos lents. Va demanar que les proves ho tinguessin en compte i que hi hagués un estàndard de qualitat i de velocitat. **(Nils)**
- **Causa del bug** (deduït): des del 29-10-2026 (`db9efd8`) l'escàner demanava formats (aztec, data_matrix, pdf417) que el polyfill ZBar no suporta, i el seu constructor llança un error. Afectava tots els dispositius sense `BarcodeDetector` natiu (iPhone, Firefox, Chrome de Windows). L'error es capturava amb els de permís i mostrava «No es pot accedir a la càmera». L'única prova que hi havia simulava el component sencer.
- **Decisions**:
  - Proves E2E amb Playwright en un perfil d'escriptori i un de mòbil, contra el build de producció i amb l'API simulada. L'escàner es prova amb una càmera falsa que mostra un EAN-13 real.
  - Pressupostos de JavaScript per ruta com a porta dura (són deterministes), i límits de temps amplis a la CI perquè les proves no siguin inestables. Estàndard a `architecture.md` §8.
  - E2E a `npm run check` i a la CI. **(deduït del que va demanar Nils)**
- **Trobat i arreglat de passada** (deduït):
  - El polyfill carregava el motor ZBar des de `cdn.jsdelivr.net` a cada visita a l'escàner: no funcionava sense connexió i feia una petició a tercers. Ara es compila amb l'app i es pre-carrega.
  - Els vídeos de `/recursos` (YouTube) es carregaven sempre, tot i `loading="lazy"`: 1,4 MB de JavaScript i la IP del visitant enviada a Google. Ara només es carreguen en prémer «Reprodueix»; la pàgina baixa a 200 kB.
  - La portada i la fitxa de restaurant carregaven Leaflet per una funció d'icones, i totes les pàgines carregaven l'escàner per culpa de l'ajudant de precàrrega de Vite.
- **Descartat per ara**: WebKit (iPhone) a la CI. La càmera falsa només existeix a Chromium, i el camí del polyfill és el mateix.

## 2026-11-18 — PostGIS retirat per l'avís crític de seguretat de Supabase
- **Context**: el Security Advisor de Supabase va marcar com a crític `rls_disabled_in_public` (14-11-2026). La causa és `public.spatial_ref_sys`, la taula de PostGIS: és de `supabase_admin`, així que no s'hi pot activar RLS (les migracions de l'octubre ho intentaven i s'empassaven l'error), i la clau pública hi podia escriure. Comprovat el 18-11 amb escriptures que no afecten cap fila: no donen error de permís. **(deduït)**
- **Risc real**: no exposava dades d'usuaris (són definicions de sistemes de coordenades), però qualsevol podia esborrar-les i trencar les consultes espacials.
- **Decisió**: treure PostGIS i `btree_gist` del tot (`202611180001_drop_postgis.sql`). L'única columna que el feia servir, `venues.location`, s'escrivia però no es consultava mai; la ubicació real són `latitude` i `longitude`.
- **Descartat**: moure PostGIS a l'esquema `extensions`, que és el que recomana Supabase. Amb una columna `geography` cal esborrar-la i refer-la, o demanar-ho al suport, per a una extensió que no s'usa.
- **Si algun dia calen consultes espacials al servidor**: instal·lar PostGIS a `extensions` des del principi (`create extension postgis with schema extensions`), mai a `public`.

## 2026-11-16 — Hosting i base de dades: els límits no són el problema, les arrencades en fred sí
- **Context**: Nils va preguntar si 500 MB de DB (Supabase gratuït) i 512 MB de RAM (Render gratuït) eren massa justos i si calia buscar opcions més generoses i fiables. També que Supabase «sovint falla i es para».
- **Mesures** (deduït):
  - L'API, sense el model ONNX, ocupa uns **70 MB de RAM** després de servir peticions. Les pujades de PDF i fotos (fins a 10 MB) l'apugen puntualment, però queda molt lluny de 512 MB.
  - Una carta analitzada són uns 3–5 kB de JSON (les curades); amb un marge generós de 50 kB per carta, 500 MB donen per a **unes 10.000 cartes**. L'objectiu de la fase 2 són 500 (≈25 MB). El que pot créixer més és la memòria cau de productes d'Open Food Facts.
- **El problema real**: el pla gratuït de Render adorm l'API després de 15 minuts i tarda prop d'un minut a tornar; Supabase gratuït es pausa després de 7 dies sense activitat (cobert pel workflow de keep-alive).
- **Decisió**: **cap quota mensual de moment (Nils)**. Es queda Supabase gratuït i Render gratuït. «Si el que hi ha ara és la millor opció gratuïta, seguim així.»
  - Supabase va avisar de pausa el novembre de 2026 tot i que el keep-alive s'executava cada dia amb èxit: feia **una sola consulta** diària, i Supabase demana «unes quantes peticions d'usuari a la base de dades cada dia». Ara s'executa cada 4 hores i llegeix quatre taules públiques (unes 24 consultes al dia). Si tot i així es pausa, es pot reactivar des del tauler durant 90 dies.
  - Quan es vulgui pagar: Render Starter (~7 $/mes) per a l'API i Supabase Pro (~25 $/mes) per a la DB. Alternativa gratuïta per a l'API: Cloud Run (cal compte de facturació).
- **Descartat**:
  - **Oracle Cloud Always Free**: molt generós sobre el paper, però el 2026 hi ha informes de retallada de la quota ARM i reclama instàncies que considera inactives. No és «fiable».
  - **Neon** (1 GB gratuït): només dobla l'espai, i deixar Supabase vol dir substituir també l'Auth, les polítiques RLS i l'Storage.
  - **VPS propi (Hetzner, ~4–6 €/mes, 4 GB)**: maquinari generós, però afegeix manteniment (actualitzacions, TLS, còpies de seguretat) per a un sol desenvolupador, i les gammes més barates tenen disponibilitat irregular el 2026.
- **Preus**: tots de fonts de tercers de novembre de 2026; cal confirmar-los a les pàgines oficials.

## 2026-11-16 — Avaluació del stack: què es manté, què es retira
- **Retirat**: tot el camí del model propi. `edge-classifier.ts`, les dependències `onnxruntime-node` i `@huggingface/transformers` (~430 MB a `node_modules`, instal·lats a cada build de Render i a cada job de la CI), els 19 scripts de Python d'entrenament i avaluació, l'índex antic `taxonomy.json` (793 kB, cap ús) i `ingredient-normalizer.ts`. El repositori passa a ser només TypeScript. Tot és a l'historial de git. **(deduït; Nils va dir que el model no es va pujar perquè no funcionava)**
- **Retirat**: Tailwind CSS. Les pantalles no fan servir cap classe d'utilitat; només aportava el reset (preflight) i generava classes a partir de paraules soltes del codi (`.hidden`, `.border`, `.transition`). El reset és ara a `apps/web/src/base.css`, a les mateixes capes de cascada, i `.animate-spin` és l'única utilitat que es conserva. **(deduït)**
- **Desfet**: cinc cartes reals de restaurants (PDF i text rastrejat) que eren a `apps/api/data/menu-sources/` per error, tot i estar al `.gitignore`. Es mantenen al disc local, no al repositori. **(deduït)**
- **Es manté**: React 19 + Vite 7, Fastify 5, Zod 4, Supabase, `@google/genai`, TanStack Query, Vitest. Són actuals i no hi ha cap problema que justifiqui canviar-los.
- **Pendent, al roadmap**: mapa només amb MapLibre (dos motors de mapa avui) i treure les arrencades en fred de l'API abans de la beta. No es van fer ara perquè el primer és una reescriptura visual que cal provar a mòbil i el segon depèn del compte de Render.
- **Descartat**: migrar el frontend de Render a Cloudflare Pages. El lloc estàtic de Render ja serveix des de CDN i no s'adorm; el guany no compensa la feina.

## 2026-11-16 — Cobertura del classificador: lèxic generat des d'Open Food Facts
- **Decisió**: el classificador combina el diccionari escrit a mà (32 entrades, amb explicacions i substitucions) amb un lèxic de ~4.250 termes animals en català, castellà, anglès, francès, alemany i italià, generat amb `npm run build:lexicon` des de la taxonomia d'OFF. Versió `2026.11.2`. **(Nils va triar aquesta via)**
- **Per què**: determinista, gratuït, offline i funciona també al classificador local del web. **Descartat**: delegar a Gemini els textos no reconeguts (cost, latència, xarxa) i reprendre el model ONNX.
- **Detalls que no són evidents**:
  - L'estat dietètic s'hereta pels `parents` de la taxonomia: OFF marca «fish» però no «cod». `taxonomy.json` (l'índex antic) no ho feia i per això no servia.
  - Un mot animal seguit o precedit d'un qualificador vegetal no compta («llet de coco», «rice milk», «carn de soja», «formatge vegetal»), i tampoc si es troba dins d'un terme vegà més llarg («cocoa butter»).
  - Hi ha una llista de termes exclosos per col·lisions entre idiomes («sole», «rind», «os», «coccio», «hueso»). Si apareix un fals positiu estrany, és el primer lloc on mirar: `scripts/build-animal-lexicon.mjs`.
  - Les dades en brut (`data/dataset/raw/`) no són al repositori; el JSON generat sí.
- **Porta de CI**: `golden-benchmark.test.ts` executa el classificador de producció sobre 182 etiquetes i falla si llegeix un producte animal com a vegà.
- **Límit conegut**: el conjunt daurat es va fer servir per afinar, així que ja no és una prova independent. Falta validar amb productes reals i amb sortida d'OCR.

## 2026-11-16 — «No he reconegut res» deixa de voler dir «vegà»
- **Decisió**: `classifyIngredients` retorna `probably_vegan` no definitiu quan no troba cap coincidència. Només una declaració vegana verificada o l'etiqueta `vegan` d'Open Food Facts poden donar `vegan`. Versió del classificador `2026.11.1`.
- **Per què**: el diccionari té 32 entrades i tot el que no reconeixia sortia com a `vegan` definitiu («Schweinefleisch, Speck», «bacallà», «chorizo»). Contradeia la norma de precaució d'`architecture.md` §6. Mesures a [`benchmark-results.md`](./benchmark-results.md).
- **No resolia**: la cobertura, que era la prioritat número 1 **(Nils)**. Resolta el mateix dia amb l'entrada de sobre.

## 2026-11-16 — El model ONNX no és a producció
- **Decisió**: l'Edge Classifier queda fora de producció. Retirat del repositori el mateix dia (vegeu «Avaluació del stack»).
- **Per què**: no es va pujar perquè els resultats no eren prou bons **(Nils)**. L'informe de benchmark antic i el roadmap el donaven per completat i això era incorrecte: llindar de carn a 0,02, macro F1 de 0,12–0,29, cap `.onnx` exportat.

## 2026-11-16 — L'abast ampli és deliberat
- **Decisió**: no es retallen ni es congelen superfícies del producte. **(Nils)**
- **Per què**: l'amplitud impressiona i pot retenir usuaris que busquen coses diferents. Els punts forts són el **lector de cartes** i l'**escàner** (idealment universal). El receptari encara és pobre. Recursos és una sola pàgina, no una funcionalitat.
- **Descartat**: la «regla de congelació» que proposava l'anàlisi de product owner d'aquesta mateixa data.

## 2026-11-16 — Organització lleugera, sense Scrum
- **Decisió**: res de sprints ni PIs. Roadmap en tres blocs (Ara, màxim 5 ítems / Després / Aparcat), els ítems completats s'esborren del roadmap, i aquest registre conserva el context. **(Nils)**
- **Per què**: un sol desenvolupador que treballa a ràfegues; el context es perdia entre converses separades i la documentació quedava desfasada.
- **Objectius i mètriques**: les fases i xifres del roadmap són hipòtesis inicials de l'anàlisi, pendents de revisar després de la beta.

## 2026-11-15 — No se sol·licita NLnet
- **Decisió**: no s'hi aplica; primer pas de finançament, Liberapay i GitHub Sponsors. **(deduït de `funding/funding-options.md`)**
- **Per què**: la política d'IA de NLnet exclou propostes i codi fets amb IA.

---

## Decisions anteriors (sense data exacta, recuperades del roadmap antic)

- **Filtres d'al·lèrgies exclosos.** Risc mèdic greu (anafilaxi, contaminació creuada) si algú confia en la IA o l'OCR. L'app tracta només la composició ètica. **(deduït)**
- **Destacats curats 100 % vegans per contracte**, validat per `npm run audit:pins`. Abans el catàleg barrejava locals no vegans. **(deduït)**
- **Cap menció a HappyCow** a la interfície. Era una afirmació falsa («pins HappyCow») i un risc de marca registrada. **(deduït)**
- **Filtre «Obert ara» desactivat** fins que la cobertura d'horaris superi el 90 %. Amb dades parcials, el filtre amaga locals oberts. **(deduït)**
- **«Opcions veganes» fora dels tres filtres principals**, al calaix de filtres addicionals, per no omplir la cerca inicial de locals carnis. **(deduït)**
- **Begudes fora de l'anàlisi de cartes per defecte** (`includeDrinks`), per estalviar tokens de Gemini. **(deduït)**
- **`modifiableTo` només si la carta ho diu textualment.** El model no pot inferir adaptacions pel seu compte. **(deduït)**
- **Les etiquetes d'anàlisi d'Open Food Facts no compten com a declaració fiable** (`verifiedVeganClaim: false`): són dades comunitàries. **(deduït del codi)**
- **Imatges de productes no vegetarians difuminades per defecte** a l'escàner, amb opció de destapar-les per comprovar el codi de barres (Espai Segur). **(deduït)**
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
- **Les cartes d'una marca comparteixen carta** si tenen el mateix nom i el mateix web (`brand-menu.ts`). **(deduït, 27-12)**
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
