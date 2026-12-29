# Còpies de seguretat

El pla gratuït de Supabase no en fa. Aquesta còpia té totes les taules que fa servir l'app, els comptes i les fotos i PDF de cartes.

> **La còpia té dades personals** (correus, visites, notes). No la pugis a GitHub, ni a un núvol compartit, ni la passis a ningú. L'script no deixa desar-la dins d'un repositori de Git.

## Fer una còpia

Des de la carpeta del projecte:

```powershell
npm run backup
```

Si no troba `SUPABASE_SECRET_KEY` al fitxer `.env`, et demana la clau. És a Supabase → **Project Settings → API Keys → Secret keys** (`sb_secret_…`). No es veu quan l'enganxes ni es desa.

- **Ha anat bé** si diu «Còpia completa, i provada». Vol dir que l'ha restaurat sencera en una base de dades buida del teu ordinador i que totes les files coincideixen.
- **Ha fallat** si diu «LA CÒPIA NO ÉS COMPLETA». Diu què falta, i aquella carpeta no es pot fer servir per restaurar: esborra-la, que també té dades personals. Torna-ho a provar; si surt el mateix, cal arreglar el que diu.

Les còpies van a la carpeta `VeganTools-copies` del teu usuari de Windows, cada una en una carpeta amb la data i l'hora. Per desar-la en un altre lloc: `npm run backup -- D:\copies`.

### La primera vegada

1. Baixa't els canvis i instal·la les dependències: `git pull` i `npm install`.
2. A Supabase → **SQL Editor**, executa el contingut de `supabase/migrations/202612230101_backup_restore.sql`. No toca cap dada: dona a l'API permís sobre les taules i crea la funció per restaurar.
3. Executa `npm run backup`.

## Cada quan

- Un cop per setmana, perquè les correccions de restaurants són compartides.
- Sempre abans d'aplicar una migració a Supabase.
- Les còpies de més de 90 dies s'esborren soles en acabar bé una còpia nova a la mateixa carpeta, perquè qui esborra el compte encara hi surt i la política de privacitat promet tres mesos com a màxim. Si passes mesos sense fer-ne cap, o n'has desat a un altre lloc, esborra-les a mà. Les que acaben en `_abans-de-restaurar`, esborra-les quan la restauració estigui bé.

Si en vols una altra fora de l'ordinador, posa-la en un disc xifrat (per exemple, un USB amb BitLocker).

## Desfer correccions de restaurants i plats

Cada canvi que fa una persona és una fila de `community_edits`, i la fitxa es calcula amb les que no estan desfetes. No cal cap còpia: a Supabase → **SQL Editor**, primer mira qui ha canviat què:

```sql
select id, created_at, user_id, place_name, dish, product_code, changes, note from public.community_edits
where undone_at is null order by id desc limit 50;
```

Per desfer un canvi (posa-hi el seu `id`):

```sql
update public.community_edits set undone_at = now() where id = 123;
```

Per desfer tots els d'un compte (posa-hi el seu `user_id`):

```sql
update public.community_edits set undone_at = now() where undone_at is null and user_id = '00000000-0000-0000-0000-000000000000';
```

La fitxa, o el producte, torna a com era al cap d'un o dos minuts. Per refer-los, posa `undone_at = null`. Els canvis desfets continuen comptant per al límit diari del compte.

## Restaurar: algú ha fet malbé dades

Primer mira què canviaria. Això no toca res:

```powershell
node scripts/backup.mjs restaura "$HOME\VeganTools-copies\2026-12-23_10-00-00" --taules venues,venue_events,venue_external_mappings
```

Surt una taula amb les files que **falten** (es tornen a posar), les **canviades** (tornen a com eren) i les **noves** (no es toquen). Si és el que vols, repeteix l'ordre afegint-hi `--aplica`. Et farà escriure el nom del projecte, desarà una còpia de com està tot en aquell moment (`…_abans-de-restaurar`) i restaurarà.

Tria només les taules afectades: en una taula restaurada, els canvis bons fets després de la còpia també es desfan.

| Què s'ha fet malbé | `--taules` |
| :--- | :--- |
| Restaurants | `venues,venue_events,venue_external_mappings` |
| Correccions de restaurants, plats i productes | `community_edits` (abans, mira si n'hi ha prou amb desfer-les: a sota) |
| Avisos de plats | `dish_reports` |
| Ressenyes | `restaurant_reviews` |
| Diari, cors i Top 4 | `restaurant_visits,dish_hearts,user_top4` |
| Cartes | `menus,restaurant_menu_cache,fitxers` |

Si algú ha afegit files dolentes, s'han d'esborrar a mà a Supabase: restaurar no esborra mai res. Qui hagi esborrat el compte després de la còpia no torna, ni les seves dades.

## Restaurar: s'ha perdut el projecte sencer

1. Crea un projecte nou a Supabase i executa-hi totes les migracions de `supabase/migrations`, per ordre de nom, a l'SQL Editor.
2. Restaura-ho tot, també els comptes. Demana la clau secreta del projecte nou:

   ```powershell
   node scripts/backup.mjs restaura "$HOME\VeganTools-copies\2026-12-23_10-00-00" --projecte https://NOU.supabase.co --amb-comptes --aplica
   ```

3. Configura l'inici de sessió amb Google ([README](../README.md), «Authentication & Cloud Sync Setup»).
4. Posa l'adreça i les claus noves a Render (web i API) i als secrets de GitHub (`SUPABASE_URL` i la clau pública).

Les contrasenyes no es poden copiar. Qui entra amb Google ho farà com sempre; qui entra amb contrasenya n'ha de fer una de nova amb «Has oblidat la contrasenya?».

`--amb-comptes` torna a crear tots els comptes de la còpia, també els de qui l'hagi esborrat després. Si en saps algun, esborra'l.

## Què s'ha provat

`scripts/support/backup.test.ts` fa una còpia, la restaura en un projecte buit i en un de malmès, i compara totes les files, amb dades inventades i un Supabase simulat. Amb un Supabase de debò encara no s'ha restaurat mai. Per assajar-ho sense risc, segueix els passos 1 i 2 de l'apartat anterior amb un segon projecte gratuït i esborra'l en acabar.
