# Protecció de dades: inventari i què fer si passa alguna cosa

Document de treball del responsable (Nils Duran, support@vegantools.org). No és assessorament legal. El que es diu a la gent és a [`privacy-text.ts`](../apps/web/src/legal/privacy-text.ts): si canvia una cosa, canvia l'altra.

## Registre d'activitats (article 30 del RGPD)

| Activitat | Dades | Per què podem | Fins quan |
| :--- | :--- | :--- | :--- |
| Comptes | Correu, nom, foto, identificador de Google | Donar el servei demanat | S'esborra el compte |
| Diari de visites | Lloc, data, valoració, plats, notes | Donar el servei demanat | S'esborra el compte |
| Ressenyes i Top 4 (públics) | Nom d'usuari, foto, text, valoració | Donar el servei demanat | S'esborren, o el compte |
| Correccions i avisos de tancament | Canvi, autor | Interès legítim: dades fiables i evitar abusos | Es treu l'autor en esborrar el compte |
| Cerca de llocs | Ubicació, text | Permís de la persona | No es desa |
| Lectura de fotos i cartes | Imatge o PDF | Donar el servei demanat | Productes: no es desa. Cartes: es desen |
| Còpies de seguretat | Tot l'anterior | Interès legítim: recuperar dades | 90 dies |

La dieta triada no surt del dispositiu.

## Proveïdors que tracten dades per a nosaltres

Per a cadascun cal tenir acceptat el contracte de tractament de dades (DPA) i saber la regió.

| Proveïdor | Què hi ha | Què cal tenir |
| :--- | :--- | :--- |
| Supabase | Comptes, base de dades, fitxers | [DPA](https://supabase.com/legal/dpa), que forma part de les condicions. Regió: Irlanda (AWS eu-west-1) |
| Render | Web, API i registres | [DPA](https://render.com/dpa), que forma part de les condicions. Regió de l'API: Oregon, EUA |
| Google (Gemini) | Fotos, cartes, cerques | Servei de pagament, que inclou el DPA |
| Google (inici de sessió) | Nom, correu, foto | — |
| Porkbun | Reenviament de support@ | — |

Els mapes i cercadors (Geoapify, Photon, Nominatim, Overpass, OSRM, CARTO, OpenFreeMap) reben una posició o una cerca, i la IP si s'hi connecta el navegador, però no el compte.

## Si algú demana les seves dades

Té un mes de termini. Baixar i esborrar ja es pot fer a Configuració. Si ho demana per correu, comprova que escriu des de l'adreça del compte.

## Si denuncien una ressenya

Llegeix-la, decideix-ho i respon a qui ha avisat. Si l'esborres, escriu també a l'autor per dir-li per què.

## Si hi ha una filtració

1. **Atura-la**: canvia les claus afectades a Supabase, Render i Google.
2. **Apunta** què ha passat, quan ho has sabut, quines dades i quanta gent. Fes-ho encara que no calgui notificar-ho.
3. **Abans de 72 hores**, notifica-ho a l'[AEPD](https://sedeagpd.gob.es) si pot perjudicar algú. Si hi falten dades, s'hi poden afegir després.
4. **Avisa les persones** per correu si el risc és alt, per exemple si s'han vist correus i visites.

No ho expliquis en una issue pública fins que estigui resolt.
