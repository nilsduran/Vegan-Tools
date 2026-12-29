---
name: tancar-tasca
description: Tancar una tasca de codi o documentació a Vegan Tools - revisar el diff, comprovar-lo, actualitzar decisions i issues, i deixar la PR a punt de fusionar-se. Fes-la servir quan la feina sembla acabada, abans de dir que ho està.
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
| Dependències | `npm ci`, `npm audit` i `npm run typecheck` |

La suite sencera la passa la CI a la PR (`AGENTS.md` §4.2): no la repeteixis en local. Si alguna cosa falla o no s'ha pogut provar, es diu tal com és.

## 3. Documentació

- `docs/decisions.md`: actualitza la regla afectada (només l'estat vigent) si hi ha una decisió no òbvia, amb l'origen (**Nils** o **deduït**). La versió anterior passa a `docs/decisions-historial.md` amb la data. No marquis com a decisió d'en Nils res que no hagi dit.
- Issues: el que queda pendent va a una issue (regles a `AGENTS.md` §4.1), no només a `decisions.md`. `docs/roadmap.md` no porta estat.
- Si `docs/architecture.md` o el README ja no descriuen el codi, corregeix-los.

## 4. Commits

- Integra `main` (`git fetch` i `git merge origin/main`) i torna a comprovar el que hagi canviat.
- Afegeix els fitxers pel nom, no amb `git add -A`: hi pot haver canvis d'una altra sessió.
- Un commit per canvi lògic, **sense línies d'atribució**, encara que l'eina que fas servir les afegeixi per defecte. Comprova-ho amb `git log origin/main..HEAD --format=%B`.
- Un canvi minúscul de documentació no mereix una PR pròpia: espera la següent.

## 5. PR i fusió

Les regles són a `AGENTS.md` §4.1. La descripció de la PR porta `Closes #n` (o `Part de #n`) i diu què canvia, per què, com s'ha comprovat i què no s'ha pogut provar.

1. **Falta alguna cosa que només pot fer o decidir en Nils?** Repassa la llista d'excepcions amb el diff al davant: `git diff --name-only origin/main...HEAD -- supabase/migrations .env.example` ensenya les dues que més s'escapen.
   - **Sí**: la PR es queda en esborrany, amb l'apartat «Abans de fusionar». Digues-li què ha de fer, pas per pas.
   - **No**: `gh pr ready` i `gh pr merge --auto --merge`.
2. Digues a en Nils què ha canviat, què s'ha comprovat i què no, i si la PR es fusionarà sola o què l'atura.
3. Si la CI falla, arregla-ho a la mateixa branca; la fusió automàtica continua activada.
4. Un cop fusionada, fes la neteja. Si el canvi toca l'API, executa el workflow «Production smoke test» quan Render hagi acabat de desplegar; si no, ja corre sol dos cops al dia.
5. Si no queda res pendent, recomana arxivar el xat («Arxivar xats», `AGENTS.md` §4.1). Mentre la PR no s'hagi fusionat, encara no: digues que es podrà arxivar quan ho faci.
