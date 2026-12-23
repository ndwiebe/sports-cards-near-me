# Newsletter sign-up form

The form is on the home page and `/shows/`. Sign-ups are saved by the Worker in
`worker/email-signup/` to a private Cloudflare D1 database, `scnm-email-signups`. The
Worker can only write: it has no route that reads the list, and nothing in it sends email.
This repo and its Actions logs are public, so never print or export sign-ups from a workflow.

## Switching it off and on

`PUBLIC_SIGNUP_URL` on the `build` job in `site.yml` is the switch. The form and the matching
privacy wording appear and disappear together. Switched on 2026-12-23.

## Mailing address

`SIGNUP_MAILING_ADDRESS` in `src/lib/signup.ts` is empty, by Nathan's choice on 2026-12-23.
Canada's rules on asking for consent
([SOR/2012-36, s. 4](https://laws-lois.justice.gc.ca/eng/regulations/sor-2012-36/FullText.html))
list a mailing address among what the request itself must show, not only the later emails. The CRTC
[accepts a P.O. box](https://crtc.gc.ca/eng/archive/2012/2012-548.htm). Sign-ups collected while it
is empty may not count as consent to email those people. `consent_version` on each row shows which
wording the person saw, so change `SIGNUP_CONSENT_VERSION` when the address or wording changes.

No newsletter, welcome or confirmation email goes out until there is a mailing address.

## Taking someone off

Delete their row.
