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
- Cartes: [pre-analitzar Barcelona](https://github.com/nilsduran/Vegan-Tools/issues/42), [casos que fallen](https://github.com/nilsduran/Vegan-Tools/issues/53), [locals 100 % vegans fora del catàleg](https://github.com/nilsduran/Vegan-Tools/issues/54), [de l'escaneig a la fitxa](https://github.com/nilsduran/Vegan-Tools/issues/51)
- Confiança: [etiquetes fotografiades](https://github.com/nilsduran/Vegan-Tools/issues/43), [què diem quan falta informació](https://github.com/nilsduran/Vegan-Tools/issues/44), [escenaris exploratoris](https://github.com/nilsduran/Vegan-Tools/issues/55)
- Dades de la comunitat: [correccions per a tothom](https://github.com/nilsduran/Vegan-Tools/issues/41), [corregir productes](https://github.com/nilsduran/Vegan-Tools/issues/90), [fotos i etiquetes](https://github.com/nilsduran/Vegan-Tools/issues/56), [còpies i privacitat](https://github.com/nilsduran/Vegan-Tools/issues/57), [avís sense compte](https://github.com/nilsduran/Vegan-Tools/issues/58)
- Accessibilitat i disseny: [llista amb teclat](https://github.com/nilsduran/Vegan-Tools/issues/40), [contrast i botons](https://github.com/nilsduran/Vegan-Tools/issues/49), [mapa accessible](https://github.com/nilsduran/Vegan-Tools/issues/50), [tema fosc](https://github.com/nilsduran/Vegan-Tools/issues/48), [disseny nou](https://github.com/nilsduran/Vegan-Tools/issues/47)
- Persones: [20 persones de prova](https://github.com/nilsduran/Vegan-Tools/issues/69)

**Fase 2**
- Restaurants i mapa: [ampliar el catàleg](https://github.com/nilsduran/Vegan-Tools/issues/45), [posicions i horaris](https://github.com/nilsduran/Vegan-Tools/issues/46), [un sol formulari](https://github.com/nilsduran/Vegan-Tools/issues/59), [etiquetes de cuina](https://github.com/nilsduran/Vegan-Tools/issues/60), [locals desats](https://github.com/nilsduran/Vegan-Tools/issues/61), [proveïdors de cerca](https://github.com/nilsduran/Vegan-Tools/issues/62), [plats adaptables](https://github.com/nilsduran/Vegan-Tools/issues/77)
- Escàner: [base de dades pròpia](https://github.com/nilsduran/Vegan-Tools/issues/52), [resultat sense repeticions](https://github.com/nilsduran/Vegan-Tools/issues/73), [valoracions de productes](https://github.com/nilsduran/Vegan-Tools/issues/74), [alternatives veganes](https://github.com/nilsduran/Vegan-Tools/issues/75), [etiqueta de la roba](https://github.com/nilsduran/Vegan-Tools/issues/76)
- Que ens trobin: [pàgines de ciutat](https://github.com/nilsduran/Vegan-Tools/issues/63), [glossari](https://github.com/nilsduran/Vegan-Tools/issues/64), [Instagram](https://github.com/nilsduran/Vegan-Tools/issues/67), [adhesius QR](https://github.com/nilsduran/Vegan-Tools/issues/68), [receptari](https://github.com/nilsduran/Vegan-Tools/issues/78)
- Velocitat: [mapa al mòbil](https://github.com/nilsduran/Vegan-Tools/issues/65), [portada](https://github.com/nilsduran/Vegan-Tools/issues/66), [arrencades en fred](https://github.com/nilsduran/Vegan-Tools/issues/70)

**Fase 3**
- [Liberapay i GitHub Sponsors](https://github.com/nilsduran/Vegan-Tools/issues/71), [subvencions](https://github.com/nilsduran/Vegan-Tools/issues/72)

**Prioritat fins a la beta: el producte** (Nils, 28-11-2026). Per això buscar persones de prova, les donacions i les arrencades en fred estan aparcades.

---

## 💭 Idees sense issue

Llunyanes o sense decidir. Quan una es vulgui fer, se n'obre la issue i s'esborra d'aquí.

- **Escàner**: historial sincronitzat; llegir els codis en un Web Worker, si en un iPhone real la previsualització va a batzegades; pel·lícules, sèries i videojocs.
- **Mapa**: horaris en segon pla per reactivar «Obert ara» (cobertura > 90 %); sincronització amb OpenStreetMap; rajoles de Barcelona en local. Hubs fora de Catalunya, només a petició d'en Nils.
- **Perfil i comunitat**: estadístiques gastronòmiques i d'impacte, llistes públiques, gamificació, ambaixadors locals, moderador automàtic d'imatges.
- **Receptari** (desactivat a `apps/web/src/features.ts`): fotografies pas a pas al Mode Cuina.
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
