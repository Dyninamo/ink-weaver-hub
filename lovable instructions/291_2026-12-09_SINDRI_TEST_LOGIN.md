# 291 — a test login for Sindri (a third test owner)

**Date:** 2026-12-09
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it, it is
**published (Update)**, and the checks under "Verify" pass.
**Origin:** owner, 2026-12-09: Sindri, an Icelandic guide, gets a test account so he can try the
app the way Claude Code and Lovable test it (273): nothing he logs counts as real fishing, and his
test data can be deleted on request. He will name one Icelandic lake and one river; master adds
them as venues and marks them as his test venues until the Iceland pilot launches.

**Builds on 271** (`test_fixtures`, test sessions left out of every shared figure) and **273**
(`test_fixtures.agent`, each agent sees only its own test venues, `admin-purge-test-data`). No change
to advice logic, uploads or any real user's data.

> **Owner: this prompt needs "Execute backward incompatible database migrations" set to
> "Ask each time"** before you send it (Task 1 replaces a CHECK constraint, which Lovable counts as a
> drop). Set it back to "Never allow" afterwards.

## Task 1 — `sindri` is a third agent

```sql
-- 291: a third test owner. The constraint name is whatever 0021 created; look it up, do not guess.
ALTER TABLE public.test_fixtures DROP CONSTRAINT <the agent CHECK from 0021>;
ALTER TABLE public.test_fixtures ADD CONSTRAINT test_fixtures_agent_check
  CHECK (agent IN ('claude', 'lovable', 'sindri'));
```

Also add `'sindri'` to `AGENTS` in `supabase/functions/admin-purge-test-data/body.ts` and to
`FixtureAgent` in `src/lib/testFixtures.ts`. Nothing else in the venue-hiding rule changes: a fixture
venue is shown only to fixture users of the same agent, so Sindri sees his own test venues and
nobody else's, and nobody else sees his.

## Task 2 — Sindri's login is a fixture

The auth user already exists (created by master through the normal sign-up on 2026-12-09):
`d7a2e562-fa4b-4f5a-b3d5-dab4f5098cc1`. **Do not create, confirm or change this user, and do not
reset or read its password.** He confirms his own email.

```sql
INSERT INTO public.test_fixtures (kind, id, note, agent)
VALUES ('user', 'd7a2e562-fa4b-4f5a-b3d5-dab4f5098cc1', 'Sindri test login', 'sindri');
```

Make sure a `user_profiles` row exists for that id with display name **"Sindri (test)"**, not an
admin. If the sign-up trigger already made one, only set the display name.

## Task 3 — master can mark (and unmark) test venues

Add `"test_fixtures"` to `ALLOWED_TABLES` in `admin-upsert` (already `requireAdmin`), with two
extra guards in that function for this table only:

- an upserted row must have `kind = 'venue'`; anything else is 400 (test **logins** stay a prompt
  decision, never a script's);
- `delete_ids` may delete only rows with `kind = 'venue'`.

Why: when Sindri names his lake and river, master adds them to `venues_new` (weekly publish) and
marks each as `('venue', <venue_id>, <note>, 'sindri')`. When the Iceland pilot launches, master
deletes those two rows and the venues become public, with their weather history in place.

## Verify

1. `test_fixtures` has 8 rows: claude 2 users + 2 venues, lovable 1 user + 2 venues, sindri 1 user.
   `INSERT … agent = 'owner'` still fails the CHECK.
2. `admin-purge-test-data` with `{"agent": "sindri"}` (no `dry_run`): 200, a dry run, nothing
   deleted. `{"agent": "owner"}`: 400. No secret and a wrong secret: both 401.
3. `admin-upsert` on `test_fixtures`: a `kind 'venue'` row for agent `sindri` with a made-up id
   `SINDRI-PROBE` is accepted, then removed with `delete_ids`; a `kind 'user'` row is 400; a
   `delete_ids` naming a `user` fixture id is 400 and deletes nothing. No secret: 401.
4. `user_profiles` for `d7a2e562-…`: display name "Sindri (test)", not admin.
5. Venue search as the owner, as `fishtest_ci` and as the Lovable login: unchanged from 273.
6. The owner's sessions and figures are unchanged.

Do **not** sign in as Sindri for any check: it is his account.

## Rollback

Delete the `sindri` fixture rows; restore the 0021 CHECK (`'claude','lovable'`); remove `'sindri'`
from `AGENTS` and `FixtureAgent`; remove `test_fixtures` and its guards from `admin-upsert`. The auth
user and profile stay (they are Sindri's).

## Master side (not for Lovable; done by Claude Code after this is live)

`Database/test_fixtures.py --agent sindri [--purge]` (added 2026-12-09) deletes his test data on
request. `pull_diary.py` already skips every fixture, whatever its agent. Sindri's guide:
`scripts/docs/build_sindri_guide.py` -> `docs/SINDRI_TEST_ACCOUNT_GUIDE_2026-12.pdf`; send it only
after the checks above pass.
