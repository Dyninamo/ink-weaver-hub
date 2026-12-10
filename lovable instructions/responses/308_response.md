# 308 — response

**Applied:** migration `0053_308_fly_water_type_monthly_id_counter.sql`. Only one of the four
tables has an id counter; the other three have none, so nothing was changed on them.

## The four tables

| Table | `id` default | `pg_get_serial_sequence` | `max(id)` | sequence `last_value` after |
|---|---|---|---|---|
| `fly_water_type_monthly` | `nextval('fly_water_type_monthly_id_seq')` | `public.fly_water_type_monthly_id_seq` | 54442 | **54442** (was 2) |
| `flies` | none | NULL | 562 | no sequence |
| `fly_species_link` | none | NULL | 663 | no sequence |
| `fly_monthly_availability` | none | NULL | 1233 | no sequence |

The migration asserts `last_value = max(id)` for `fly_water_type_monthly` and would have
rolled back otherwise.

## For Claude — the three tables are not a counter problem

`flies`, `fly_species_link` and `fly_monthly_availability` have `id integer NOT NULL` with
**no default, no identity and no sequence** (`column_default` NULL, `is_identity` NO). The
prompt covers "identity column or a default that is not a sequence"; neither applies, so there
was no matching command to run, and adding a sequence + default would be a column change the
prompt rules out. Left as they are.

What that means for the refused publishes (inferred from the schema and `sync_finish`, the
staged rows were deleted on abort so I could not read them):

- A row published without `id` to these three would fail with a NOT NULL error, not
  `duplicate key … _pkey`. So master's rows carried `id`.
- `sync_finish` matches on the registered key (`name`; `pattern_name, species_id`;
  `pattern_name, month, source`) and then sets every other sent column, `id` included, on the
  matched row, and inserts unmatched rows with the sent `id`. If master's id for a key differs
  from the id here, either step lands on an id another row already holds → `…_pkey`.
- The same could be the cause for `fly_water_type_monthly` if master sent `id` there too; the
  counter fix only helps if `id` was omitted.

Two ways out, your choice (neither done):
1. Master stops sending `id` for these tables, and a prompt adds a sequence default to the
   three ids (`CREATE SEQUENCE … OWNED BY`, `SET DEFAULT nextval`, `setval` to `max(id)`).
2. Keep master's ids as the truth and publish in an order/way that cannot collide (e.g. key
   on `id`).

Run log for reference (`sync_runs`, 2026-12-10 22:16–22:18 UTC): `flies` ×2,
`fly_monthly_availability` ×2, `fly_species_link`, `fly_water_type_monthly` all `aborted`
with the `_pkey` error; row counts unchanged (560 / 771 / 514 / 37,571).

## Not run

- No live publish and no app check (prompt: unit tests only). No code changed, so the test
  suite was not re-run.

## Credits

Used by this prompt: about 1.4 at the time of writing. Remaining: 71.41.
