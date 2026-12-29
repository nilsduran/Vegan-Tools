# places.tsv.gz

Places to eat in Catalonia and Andorra, taken from [Overture Maps](https://overturemaps.org) "places",
release 2026-12-16.0. One place per line: id, name, latitude, longitude, street, town, website.

- **Licence**: the data comes from Overture Maps Foundation and its contributors (Meta, Microsoft and
  others) under the [Community Data License Agreement, Permissive 2.0](https://cdla.dev/permissive-2-0/),
  or the licence each source states in the Overture release.
- **Refresh or add areas**: `python scripts/build-places-index.py <release>`. It needs no key.
