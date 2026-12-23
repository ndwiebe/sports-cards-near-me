# Newsletter sign-up form

The form is on the home page and `/shows/`. Sign-ups are saved by the Worker in
`worker/email-signup/` to a private Cloudflare D1 database, `scnm-email-signups`. The
Worker can only write: it has no route that reads the list, and nothing in it sends email.
This repo and its Actions logs are public, so never print or export sign-ups from a workflow.

## Switching it on

1. Create the D1 database, run `worker/email-signup/schema.sql` on it, and put its id in
   `worker/email-signup/wrangler.jsonc`.
2. Merge. `deploy-email-signup` deploys the Worker; the site is unchanged because
   `PUBLIC_SIGNUP_URL` is unset in `site.yml`.
3. Send one marked test entry, check it is in the database, and delete it.
4. Set `PUBLIC_SIGNUP_URL` for the whole `build` job in `site.yml` (the same value as in
   `release-checks.yml`), update the date in `privacy.astro`, and merge. The form and the
   matching privacy wording appear together.

## Mailing address

`SIGNUP_MAILING_ADDRESS` in `src/lib/signup.ts` is empty. Canada's rules on asking for consent
([SOR/2012-36, s. 4](https://laws-lois.justice.gc.ca/eng/regulations/sor-2012-36/FullText.html))
list a mailing address among what the request itself must show, not only the later emails. The CRTC
[accepts a P.O. box](https://crtc.gc.ca/eng/archive/2012/2012-548.htm). Sign-ups collected while it
is empty may not count as consent to email those people. `consent_version` on each row shows which
wording the person saw, so change `SIGNUP_CONSENT_VERSION` when the address or wording changes.

## Taking someone off

Delete their row.
