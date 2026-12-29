# Avisos de plats mal classificats

Qualsevol persona pot avisar, sense compte, que un plat d'una carta està mal classificat: al llapis del plat, «Avisa de l'error». L'avís es desa a la taula `dish_reports` i no canvia la carta. No diu qui l'ha enviat.

No arriba cap notificació: cal mirar-los de tant en tant a Supabase → **SQL Editor**.

## Veure els avisos pendents

Els falsos «vegà» possibles surten primer:

```sql
select id, created_at, place_name, section, dish, verdict, note, menu_url,
  'https://vegantools.org/restaurant/' || place_id || '/menu' as app_url
from public.dish_reports
where handled_at is null
order by verdict in ('vegan', 'probably_vegan') desc, id desc;
```

## Quan n'has revisat un

Si tenia raó, corregeix el plat a l'app amb el teu compte: el canvi el veurà tothom. Tant si en tenia com si no, marca'l com a revisat (posa-hi el seu `id`):

```sql
update public.dish_reports set handled_at = now() where id = 123;
```
