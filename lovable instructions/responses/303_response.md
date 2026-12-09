# 303 — response (applied 2026-12-09, about 18:05 UTC)

**Status:** applied in the preview. **Publish → Update is needed** for the button to reach
`app.itscatching.uk` and `ink-weaver-hub.lovable.app`. No database, function or setting change.

## Report

1. **Profile row.** Trigger `on_auth_user_created` on `auth.users` runs `handle_new_user()`: inserts
   `user_profiles (id, display_name)` with `display_name` = metadata `display_name`, else `full_name`,
   else `name`, else the part of the email before `@`; `ON CONFLICT (id) DO NOTHING`. It fires on every
   new `auth.users` row, so the same for Google. Not confirmed: whether Google's name is in the
   metadata at the moment of the insert on the managed sign-in (if not, the name is the email prefix,
   and `DisplayNameGate` still asks where the app requires a name).
2. **Same email → linked, per the platform's documented behaviour; not observed here.** Supabase
   Auth's documentation ("How Auth links identities"): a new OAuth sign-in whose email matches an
   existing user is linked to that user (same `auth.users.id`). Lovable's own docs do not state it
   either way. In this project: 8 users, all with an `email` identity only, none with two identities,
   no email on two users, so there is no local example. Two caveats from the same documentation:
   - when linking, Auth **removes any unconfirmed identity** on that user. 2 of the 8 accounts are
     unconfirmed: if one of them signs in with Google, the account is kept but its unconfirmed
     password sign-in goes;
   - linking is by the email Google reports, so a different Google address is a new account.
3. **Admins are recognised by email**, not user id: `is_admin()` compares `app_admins.email` with the
   JWT's email, and `_shared/admin_auth.ts` does the same. So admin rights follow the email whatever
   the answer to 2. The diary, rod tree and saved rigs are keyed by user id and do depend on 2.
   `admin-view-diary` also needs `aal2` (the authenticator step), unchanged.
4. **Custom domain: yes, nothing more to configure** (Lovable docs, Google authentication: the managed
   option works with a custom domain; redirect set-up applies only to own credentials). Google is on
   with the managed credentials (302 D2).

2 is "linked", so I went on.

## Task — what changed
- `src/pages/Auth.tsx`: "Continue with Google" (Google's four-colour G, white button, grey border, as
  Google's branding rules ask) above the form on sign-in and sign-up, then "or use your email". Not
  shown on the reset-password view. Disabled and reading "Opening Google…" while it runs; on error a
  toast and `console.error`, and the button comes back; on `redirected` nothing more.
- `redirect_uri` is `origin + "/auth?redirect=" + encodeURIComponent(redirect)` as asked. **Added:**
  the destination is also kept in `sessionStorage` (`auth:redirect`) and read back when the page has
  no `redirect` parameter, in case the hand-off returns without the query string; removed on arrival.
- **Added:** `src/lib/authRedirect.ts` `safeRedirect`: `redirect` is used only when it is a path
  inside the app (`/…`, not `//…`). Before, any string was passed to the router. Two tests.
- **Added:** `public/sw.js` no longer handles `/~oauth…` requests (the Google hand-off pages must
  come from the network, never the offline cache); cache name bumped to `fishing-intel-v3`.
- `src/integrations/lovable/index.ts` untouched.

## Verify
1. Above.
2. **Preview only, not the published site** (not published yet). Signed out: button shows on sign-in
   and sign-up, not on reset. Clicking it disables it and sends the browser to `/~oauth/initiate`,
   the platform's hand-off address. In my test browser that address does not exist (it is served only
   on the hosted domains), so **I did not reach Google's screen and could not complete a sign-in**.
3. Email and password as the Lovable test login (not `fishtest_ci`): `/auth` → `/dashboard`;
   `/auth?redirect=/diary` → `/diary`. No session made, nothing to purge.
4. Vitest 181 / 181. Build OK.
5. Publish → Update needed.

## Rollback
Revert `src/pages/Auth.tsx`, `public/sw.js`, delete `src/lib/authRedirect.ts` and its test.

## For Claude / Nick
After publishing, do the master-side check exactly as written (usual email, then diary, rigs, admin
pages). That is the first real test of answer 2 in this project.
