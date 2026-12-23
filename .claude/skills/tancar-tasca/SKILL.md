---
name: tancar-tasca
description: Tancar una tasca de codi o documentació a Vegan Tools - revisar el diff, comprovar-lo, actualitzar decisions i roadmap, i preparar commits i PR. Fes-la servir quan la feina sembla acabada, abans de dir que ho està.
---

# Tancar una tasca

Les regles de git, tests i documentació són a `AGENTS.md` §4. Això és l'ordre per aplicar-les.

## 1. Revisar el diff amb context net

- `git fetch`, `git status` i `git diff origin/main...HEAD`, més els canvis sense commit.
- Demana la revisió a algú que no hagi escrit el canvi: un subagent (o una sessió nova) que rebi només el diff, l'encàrrec i `AGENTS.md`, sense el teu raonament. Si no en pots obrir cap, rellegeix el diff sencer de dalt a baix.
- Què ha de buscar: errors, coses fora de l'encàrrec, codi mort, claus o rutes personals, cadenes sense traduir, i qualsevol camí que pugui donar un fals «vegà».
- Comprova cada troballa al codi abans d'arreglar-la.

## 2. Comprovacions segons el canvi

| Canvi | Mínim mentre treballes |
|---|---|
| Només documentació | Enllaços i ordres citades: que existeixin |
| Tipus o esquemes | `npm run typecheck` |
| Un component o mòdul | El seu test |
| Interfície | El seu test i mirar-ho en mòbil i escriptori |
| Prompt, model o classificador | Skill `eval-ia` |
| Locals curats | Skill `local-curat` |
| Dependències | `npm ci`, `npm audit` i la suite sencera |

En acabar, `npm run check` sencer si s'ha tocat res més que documentació. Si alguna cosa falla o no s'ha pogut provar, es diu tal com és.

## 3. Documentació

- `docs/decisions.md`: entrada curta a dalt de tot si hi ha una decisió no òbvia, amb l'origen (**Nils** o **deduït**). No marquis com a decisió d'en Nils res que no hagi dit.
- `docs/roadmap.md`: esborra el que s'ha completat i afegeix-hi el que queda pendent.
- Si `docs/architecture.md` o el README ja no descriuen el codi, corregeix-los.

## 4. Commits i branca

- La branca surt d'`origin/main` actualitzat. Si `main` ha avançat, integra-la i torna a comprovar.
- Afegeix els fitxers pel nom, no amb `git add -A`: hi pot haver canvis d'una altra sessió.
- Un commit per canvi lògic, **sense línies d'atribució**, encara que l'eina que fas servir les afegeixi per defecte. Comprova-ho amb `git log origin/main..HEAD --format=%B`.
- Un canvi minúscul de documentació no mereix una PR pròpia: espera la següent.

## 5. Vistiplau d'en Nils

Atura't aquí. Explica què ha canviat, què s'ha comprovat i què no, i **pregunta** abans de cada cosa:

1. pujar la branca i obrir la PR;
2. fusionar-la, també si és amb `--auto`.

El permís per a una cosa no val per a l'altra, ni per a la tasca següent. La descripció de la PR diu què canvia, per què i com s'ha comprovat, també sense atribució.

Quan la PR estigui fusionada, o si abandones la feina, allibera la tasca del tauler: `npm run feina -- deixa`.

Després de fusionar: Render desplega `main` sol. Executa el workflow «Production smoke test» (o `npm run smoke:api` amb `API_URL`) quan hagi acabat el desplegament, i treu el worktree si era només per a aquesta tasca i no hi queda res sense desar.
