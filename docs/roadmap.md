# Vegan Tools — Full de Ruta

Aquí hi ha la direcció: objectius i fases. **Les tasques són a les [issues de GitHub](https://github.com/nilsduran/Vegan-Tools/issues)**, amb el context i el criteri d'acabat de cadascuna. Si una està oberta, tancada o en curs, ho diu GitHub i no aquest document.

[**Ara**](https://github.com/nilsduran/Vegan-Tools/issues?q=is%3Aopen+label%3Aara) (màxim 5) · [**Després**](https://github.com/nilsduran/Vegan-Tools/issues?q=is%3Aopen+label%3Adespr%C3%A9s) · [**Aparcat**](https://github.com/nilsduran/Vegan-Tools/issues?q=is%3Aopen+label%3Aaparcat) · [**En curs**](https://github.com/nilsduran/Vegan-Tools/issues?q=is%3Aopen+label%3A%22en+curs%22)

## 🎯 Rumb

- **Proposta de valor**: saber què pots demanar a qualsevol restaurant, amb la font a la vista.
- **Públic inicial**: vegans ètics a Barcelona i Catalunya, en català.
- **Mètrica nord**: cartes analitzades consultades per setmana (comptador agregat, sense dades d'usuari).
- **Mètrica de guarda**: zero falsos «vegà» al benchmark daurat.
- **Abast**: ampli a propòsit. Els punts forts són el lector de cartes i l'escàner. El receptari està desactivat fins que tingui la mateixa qualitat (22-11-2026).

| Fase | Quan | Criteri de sortida |
|---|---|---|
| 0. Llançable | fins a finals de 2026 | Complerta el 24-11-2026. |
| 1. Beta Barcelona | T1 2027 | 100 cartes de Barcelona analitzades, 20 persones provant-ho, 5 converses de feedback. |
| 2. Catalunya | T2–T3 2027 | 500 cartes, 1.000 visites mensuals, 50 diaris actius. |
| 3. Sostenibilitat | T4 2027 | Costos coberts per donacions o subvencions. |

*Les xifres són hipòtesis inicials; es revisen en acabar la fase 1.*

**Fase 1**
- Cartes: [pre-analitzar Barcelona](https://github.com/nilsduran/Vegan-Tools/issues/42), [errors de lectura](https://github.com/nilsduran/Vegan-Tools/issues/142), [cartes que caduquen](https://github.com/nilsduran/Vegan-Tools/issues/147), [casos que fallen](https://github.com/nilsduran/Vegan-Tools/issues/53), [locals 100 % vegans fora del catàleg](https://github.com/nilsduran/Vegan-Tools/issues/54), [de l'escaneig a la fitxa](https://github.com/nilsduran/Vegan-Tools/issues/51)
- Confiança: [què diem quan falta informació](https://github.com/nilsduran/Vegan-Tools/issues/44), [un fals «vegà» per revisar](https://github.com/nilsduran/Vegan-Tools/issues/145), [avisar d'un plat mal classificat](https://github.com/nilsduran/Vegan-Tools/issues/146), [escenaris exploratoris](./exploratory.md)
- Dades de la comunitat: [correccions per a tothom](https://github.com/nilsduran/Vegan-Tools/issues/41), [corregir productes](https://github.com/nilsduran/Vegan-Tools/issues/90), [còpies i privacitat](https://github.com/nilsduran/Vegan-Tools/issues/57)
- Accessibilitat i disseny: [llista amb teclat](https://github.com/nilsduran/Vegan-Tools/issues/40), [contrast, mapa i tema fosc](https://github.com/nilsduran/Vegan-Tools/issues/49), [disseny nou a la resta de pantalles](https://github.com/nilsduran/Vegan-Tools/issues/102)
- Persones: [la valoració que es perd en entrar amb Google](https://github.com/nilsduran/Vegan-Tools/issues/101), [20 persones de prova](https://github.com/nilsduran/Vegan-Tools/issues/69), [comptar les cartes consultades](https://github.com/nilsduran/Vegan-Tools/issues/148)

**Fase 2**
- Restaurants i mapa: [ampliar el catàleg](https://github.com/nilsduran/Vegan-Tools/issues/45), [posicions i horaris](https://github.com/nilsduran/Vegan-Tools/issues/46), [etiquetes de cuina](https://github.com/nilsduran/Vegan-Tools/issues/60), [un cor als plats](https://github.com/nilsduran/Vegan-Tools/issues/122)
- Escàner: [base de dades pròpia](https://github.com/nilsduran/Vegan-Tools/issues/52)
- Que ens trobin: [pàgines de ciutat](https://github.com/nilsduran/Vegan-Tools/issues/63)
- Velocitat: [mapa i portada al mòbil](https://github.com/nilsduran/Vegan-Tools/issues/65), [arrencades en fred](https://github.com/nilsduran/Vegan-Tools/issues/70)

**Fase 3**
- Donacions i subvencions: encara són idees, més avall.

**Prioritat fins a la beta: el producte** (Nils, 28-11-2026). Per això buscar persones de prova, les donacions i les arrencades en fred estan aparcades.

**Quan la base estigui feta, que el que hi ha funcioni bé** (Nils, 27-12-2026):
1. **Cobertura**: més cartes, locals i productes que es poden llegir.
2. **Encert, robustesa i confiança**: que la resposta sigui bona, que no falli i que se'n vegi la font.
3. **Velocitat general.**

---

## 💭 Idees sense issue

Llunyanes o sense decidir. Quan una es vulgui fer, se n'obre la issue (o es reobre la que s'enllaça) i s'esborra d'aquí.

- **Escàner**: [resultat sense informació repetida](https://github.com/nilsduran/Vegan-Tools/issues/73); [glossari d'additius i ingredients](https://github.com/nilsduran/Vegan-Tools/issues/64); historial sincronitzat; llegir els codis en un Web Worker, si en un iPhone real la previsualització va a batzegades; pel·lícules, sèries i videojocs; [valoracions de productes vegans](https://github.com/nilsduran/Vegan-Tools/issues/74); [alternatives veganes](https://github.com/nilsduran/Vegan-Tools/issues/75) quan un producte no ho és; [llegir l'etiqueta de la roba](https://github.com/nilsduran/Vegan-Tools/issues/76).
- **Mapa**: [veure els locals desats](https://github.com/nilsduran/Vegan-Tools/issues/61); horaris en segon pla per reactivar «Obert ara» (cobertura > 90 %); sincronització amb OpenStreetMap; rajoles de Barcelona en local. Hubs fora de Catalunya, només a petició d'en Nils. [Menys proveïdors de cerca](https://github.com/nilsduran/Vegan-Tools/issues/62); [filtre de plats adaptables](https://github.com/nilsduran/Vegan-Tools/issues/77).
- **Perfil i comunitat**: estadístiques gastronòmiques i d'impacte, llistes públiques, gamificació, ambaixadors locals, moderador automàtic d'imatges.
- **Receptari** (desactivat a `apps/web/src/features.ts`): [ampliar-lo a 30–40 receptes](https://github.com/nilsduran/Vegan-Tools/issues/78) per tornar-lo a activar; fotografies pas a pas al Mode Cuina.
- **Donar-se a conèixer i sostenir-ho**: [Instagram](https://github.com/nilsduran/Vegan-Tools/issues/67); [adhesius QR per a locals vegans](https://github.com/nilsduran/Vegan-Tools/issues/68); [Liberapay i GitHub Sponsors](https://github.com/nilsduran/Vegan-Tools/issues/71); [subvencions](https://github.com/nilsduran/Vegan-Tools/issues/72).
- **Plataforma**: aplicacions natives, subdominis o prefixos d'idioma, enllaços d'afiliat d'Amazon segons el país.

---

## ⛔ Decisions fermes

- **Filtres d'al·lèrgies i anafilaxi: exclosos per seguretat mèdica.** L'app tracta la composició ètica vegana/vegetariana; no dona garanties d'al·lèrgens ni de contaminació creuada.
- **Destacats curats: 100 % vegans per contracte** (`isVegan: true`), validat per `npm run audit:pins`.

---

## 🛡️ Documents de Referència
- 🏛️ [`docs/architecture.md`](./architecture.md) — arquitectura, descoberta de cartes i jerarquia d'evidències.
- 💚 [`docs/values.md`](./values.md) — manifest ètic i carta de valors.
- 🧠 [`docs/decisions.md`](./decisions.md) — què es va decidir i per què.
