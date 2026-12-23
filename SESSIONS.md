# Sessions — who is working on what

More than one Claude session works in this repo, and **a session cannot detect another one**.
This file is the only thing standing between that and a mess. Read it before you start;
update it when you start and when you stop.

## How to use it

1. **Before starting:** read the Active table. If your lane is claimed, either pick a
   different lane or work in a git worktree (see `CLAUDE.md` → Working in parallel).
2. **When you start:** add a row. Lane names come from the table in `CLAUDE.md`
   (data · lib · pages · perf · docs).
3. **When you stop:** delete your row and add a line to the log at the bottom. If you stop
   mid-flight, say so in the row — half-finished work someone else finds is the whole
   problem this file exists to prevent.
4. **Commit this file on its own.** Never bundle it with code, or it becomes a merge
   conflict inside real changes.

If you find uncommitted work you didn't write, check this file first. If nothing here
explains it, **leave it alone and tell Nathan** — do not commit it blind, and do not
`git add -A`.

---

## Active

| Since | Session / cwd | Lane | Touching | Notes |
|---|---|---|---|---|


## Queued — claimed but not started

| Work | Lane | Plan | Blocked on |
|---|---|---|---|
| Capital City closure + `status` field design (⚠️ census was clobbered 2026-08-28, now restored + guarded — see log) | **data** (sheet + `bake-stores`) | `docs/superpowers/plans/2026-08-27-data-fixes-and-gsc-wins.md` | ✅ unblocked — full closure scan ran 2026-08-27: **32 of 689 shops CLOSED_PERMANENTLY**, real enough to justify designing the field now. Data sits on branch `chore/ratings-refresh` (the monthly workflow's PR-creation step is blocked by a repo Actions permission, `default_workflow_permissions: read` — flagged to Nathan, not fixed unilaterally, it's repo-wide) |
| ~~Calgary Genesis Centre triple~~ | — | — | ✅ shipped 2026-08-27 — deleted via direct sheet write (`gws`), not a CSV hand-off. See log. |
| ~~Leduc rename~~ | — | — | ✅ shipped 2026-08-27, same sheet write |
| ~~Ottawa fold-in~~ | — | — | ✅ **CLOSED 2026-08-28** (`a547ddfb`) — Nathan delegated the call. Confirmed DELETE, not rename: the TCDb Sep-13 row is day 2 of `...ottawa-2026-09-12` (Sep 12→13, same curling rink/address/hours/promoter). Settled by a pattern in our own data — all 3 Curling Rink bookings are 2-day with an EndDate, all Hall A&B are 1-day. Row removed from the payload. No site data changed; the existing redirect is safe (source isn't a real show, target is, nothing shadowed). ⚠️ The earlier HOLD marker was **destroyed** by `70bedb36` regenerating the payload — annotations in generated files don't survive. Reasoning now lives in the vault decisions log. |
| ~~`noindex` the empty `/resellers/` pages~~ | — | — | ✅ shipped 2026-08-27, `ede35311` |
| ~~Titles + meta descriptions on store/city pages~~ | — | — | ✅ shipped 2026-08-25, `8bff32da` — do not redo |
| ~~Click tracking (Directions/Call)~~ | — | — | ✅ **LIVE, verified 2026-08-28.** Two sessions converged on the same diagnosis independently (this row's earlier note re: local unpushed `main` commit `22bab42f` is now superseded, not lost — same root cause, different fix commit landed first). Nathan ran `deploy-click-tracker` from the app; it failed on 3 real bugs (checkout ref, a regex that never matched wrangler's real output, a namespace-title mismatch — see the log entry below), fixed in `ea0d7e55` + synced to `main`. Re-run succeeded, Worker live at `https://scnm-click-tracker.dominathan.workers.dev` (spot-checked: OPTIONS→204, malformed POST→400). Repo var `PUBLIC_CLICK_TRACKER_URL` set. First site redeploy still shipped nothing — `main`'s `site.yml` predated the env var line (same "workflow file needs its own sync" bug as the visibility fix, one level up — see `CLAUDE.md` §2 corollary). Fixed in `de192904`, synced to `main`. **Confirmed live** by curling a real store page: both the Worker URL and the `sendBeacon` call are present in the served HTML. Nothing further needed on this item. |
| Per-city show pages as a NEW page type | — | — | ❌ **DECIDED AGAINST 2026-08-27** — see the decision record below. Enrichment (Plan 15, above) replaces this. |

⚠️ **All four data tasks are SHEET edits, not JSON edits.** See `CLAUDE.md` → the three
things that will burn you. Renaming a show changes its slug, so every rename needs a
`src/data/redirects.json` entry or a live URL 404s.

🚨 **ANSWERED 2026-08-27 — and it is a live risk, not a hypothetical.** Google's spam
policies name "pages targeted at specific regions or cities that funnel users to one page"
and "substantially similar pages that are closer to search results than a clearly defined,
browseable hierarchy" as doorway abuse. **248 cities have a shop; 146 have exactly one.**
Those one-shop pages sit close to the literal definition of "an intermediate page not as
useful as the final destination."

This **supports** the metro/"near you" work rather than blocking it — genuine nearby content
is the remedy for thin, near-identical pages. But only if: real computed distances (use
`nearestStores`/`cityCentres` in `src/lib/nearby.ts`, 75 km cap), nearby results clearly
labelled with their real town and distance, show detail pages stay canonical, and pages
still thin afterwards get **consolidated or noindexed** rather than shipped.

✅ **Decided 2026-08-27, executing now (Plan 15, Active table above):** enrich, don't build
new per-city pages. Decision record:
`~/jarvis-memory/decisions/2026/2026-08-27-scnm-thin-city-pages-enrich-not-new-pages.md`.

Full finding + Google's exact wording:
`~/jarvis-memory/06-SportsCardsNearMe/2026-08-27-doorway-page-risk-city-pages.md`

⚠️ **Notebooks are shared state too.** Do **not** run `ask --new` — it destroys the
conversation, and another session may be mid-research in the same notebook.

✅ **`RPCResponseTooLargeError` is FIXED (2026-08-27).** Cause: the package caps an RPC body
at 50 MiB and it was not adjustable; the 66-source GEO notebook returned 52,457,288 bytes —
28 KB over, 0.05%. Clearing `conversation_id` does **not** reliably help (verified). Two
routes now work:
- `notebooklm ask -s <source-id> -s <source-id> "question"` — scoping to sources stays under
  the cap unpatched, and is cheaper. Prefer it.
- `NOTEBOOKLM_MAX_RPC_RESPONSE_MB` (now in `~/.zshrc` at 256) — a local patch makes the cap
  configurable, so unscoped `ask` works too. **`pipx upgrade` silently reverts it.**
- `notebooklm source fulltext <id>` bypasses the chat endpoint entirely and always worked —
  best for reading a known document.

Full cause, verification and a reappliable patch:
`~/jarvis-memory/04-AI-Setup/2026-08-27-notebooklm-rpc-cap-patch.md`

---

## Log

### 2026-10-29 — PR #21 code-review follow-ups (two branches, not yet merged)

Claude Code cloud session reviewed PR #21 (`/code-review` at max effort: 10 finder angles, 1-vote verification, gap sweep; 15 findings survived, 2 refuted) and pushed the fixes as two branches off `main`, each typecheck/`npm test`/build green locally:

- `fix/digest-publish-copy` (head `6f6f67d1`, after a cold re-review tightened the copy) — the wrapper's publish-failure notes state the cause only and `buildDigest` writes the "already saved / later build can publish it / not verified" consequence once (real failure digests said it twice); the mocked-publish `ok` note now leads instead of being appended to a dispatch claim; `docs/ops/scnm-weekly-job.md` no longer promises next-day publication; plan/planning notes updated for the renamed artifact step and the single-branch cutover; new `tests/unit/weekly-job-notes.test.ts` reads the shell notes as text.
- `test/harden-workflow-contract` (head `ef37b41c`) — `tests/unit/ratings-workflow-output.test.ts` rewritten to split the workflow on step boundaries and find steps by `uses:` id, read `path: |` / `add-paths: |` as block entries, ignore comments, and assert all four producer outputs (plus CSV counts in Summarise). The old test passed vacuously after a step rename and accepted a PR-body mention.

Not done, deliberately (needs a mechanism, not copy): recording the dispatched `site` run and `gh run watch`-ing it so the digest reports a verified outcome (`JobStatus.verified` / `runUrl`); the artifact's `if-no-files-found: warn` masking a missing payload when the producer aborts (tracked CSVs always match); listing the four workflow paths once via a job-level env. All three are in the review report.

- **2026-09-08** — Codex isolated checkout: source-sheet calendar refresh applied (215 shows), event-identity comparison guarded (10 Python regressions), and four show redirects added. Merged Cartoon Kingdom/Cedar Creek duplicate and renamed Valleyfield to TCG and Games from confirmed primary sources, with three store redirects and logo mapping updated. 680 stores; 383 unit tests and typecheck green; 1,489-page build. All 15 noindex/404 alert examples explained by intended closures/redirects/retired categories; the other 35 tested URLs return 200 and have sitemap, canonical and internal-link coverage. Source decisions in `docs/research/2026-09-08-review-resolution.md`. Outreach remains paused. Cloudflare referral read blocked by dashboard security challenge; wider weak-evidence shop research remains open. Calendar commit `d4a670b5`, shop commit `1b736a7c`. Production run verification recorded separately when complete.

- **2026-09-05** — *(Opus 5, `scnm-plan4`, Nathan session)* **Four of five lanes shipped in
  parallel; the show refresh is blocked and the triage is half done.**
  - **City pages (`414dec77`).** The 42 pages the TCG tiering left with no ranking claim now
    name the nearest shop that IS ranked, with its town, province and distance. Measured first:
    **92 of 249 cities are crownless**, not 42 — the 42 are the tiering casualties, the other 50
    never cleared the review bar, and both need the same thing. `nearestStoresToCityWithDistance`
    carries the km; `nearestStoresToCity` is now a thin map over it so the orderings cannot drift.
    Verified on built pages (Cochrane gets the new line, Calgary keeps its crown) and
    mutation-tested — a constant distance fails the suite. 383 tests green.
  - **Logos (`a3a9a03b`).** 378 → 385. Three of eight candidates rejected: one was another
    business's share banner (Valleyfield serving `tcgandgames.com` assets), two were Shopify
    `?crop=center` slices. ⚠️ **A rejection makes the script fall through to the next candidate,
    so a single reject is not the end of it** — Overtime and West Edmonton each came back on a
    sibling URL and needed re-inspection. Took three passes. Overtime's fallback is good and is
    kept; West Edmonton's 96x96 sibling crops identically and was rejected too.
  - **Workflows (`8d101467`).** Node 20 warnings cleared from the real run logs, not guessed.
    ⚠️ **`cloudflare/wrangler-action` deliberately NOT bumped** — it hardcodes a default Wrangler
    CLI version ("3.90.0" in v3, "4" in v4), so bumping the action silently changes which Wrangler
    major runs, and `deploy-click-tracker`'s KV step hand-parses raw wrangler output and has
    broken twice on exactly that.
    **Resolved the same session (`49a0e261`)** after checking that v4's `action.yml` carries an
    input list identical to v3's and differs only in `using: node24` vs `node20`: bumped to v4
    **with `wranglerVersion: "3.90.0"` pinned**, so the CLI stays exactly what runs today and the
    bump is a runtime change only. Verified by dispatching a real run rather than reading the
    diff — the log shows `npm i wrangler@3.90.0`, and the run carries **zero annotations**.
    All three files synced to `main` (`6d68e491`, `09abd5a3`) and **published: run 33991919759
    green, `sportscardsnearme.ca` serving 200, the new city-page line confirmed on the served
    Cochrane page, and Calgary still crowned.**
  - **Show refresh — DONE on the second attempt (`bb8abca2`).** Nathan restarted Chrome, but the
    debug port still wasn't up: **"AI Chrome" is a separate app from regular Chrome** and the
    session launched it directly (`open -na "Google Chrome" --args --remote-debugging-port=9222
    --user-data-dir=$HOME/chrome-debug-profile`, sanctioned in `~/.claude/tool-constraints.md`).
    Then it ran clean: 183 detail pages, **NEW 20 · CHANGED 23 · KNOWN 137 · GONE 0**, reaching
    to 2027-02-07.
    ⚠️ **The payload must not be pasted as-is, and the reason is structural rather than a
    one-off: TCDB publishes one row per DAY, we store one row per EVENT with an EndDate, and the
    comparison matches on start date — so day 2 of a show we already list looks brand new.** Two
    VanCity rows are days 2 and 3 of a listing we already carry as 10-02 → 10-04; four more rows
    are two two-day events needing a merge, one of which TCDB titles "DAY 1" on *both* days. 20
    NEW is really ~15. Row-by-row: `docs/research/2026-09-05-show-payload-verification.md`.
    ⚠️ **GONE 0 was checked, not trusted** — six provinces returned empty, including Québec. It
    is correct: every show we carry in those provinces came from the promoter's own site, never
    from TCDB. **Standing consequence: TCDB's Canadian coverage is AB/BC/ON/SK only. Québec's 6
    upcoming shows are hand-found and this script will never see them.**
  - **How it failed the first time, kept because it will recur.** `refresh-shows.py` fails in `check_chrome`'s successor
    step: the CDP port answers 200 and the websocket connects, then `connectOverCDP` times out at
    30s against Nathan's live Chrome. ⚠️ **The script's own 40-target warning threshold does not
    catch this** — it failed at 32 targets, twice, reproducibly. The port being up is not the same
    as being attachable. `dev-browser install` (its own Chromium, which would remove the
    dependency on Nathan's browser entirely) was started and killed before finishing; the
    playwright MCP reached tcdb.com fine, so **tcdb does not block a headless browser** — the
    "no fallback exists" comment in the script is about curl/fetch/defuddle, not about Chromium.
  - **Backlog triage — HALF DONE (`f9aa519f`).** 20 of ~66 rows researched before the session hit
    its usage limit; evidence saved, no decisions applied, no recommendation written. It turned up
    three identity problems in listings we already publish: **Cartoon Kingdom and Cedar Creek
    Hobbies (Windsor) are one business** behind a 301, **Retro Boyz trades as Long Live The
    Hunt**, and Valleyfield above. All three are answerable from the web.
  - ℹ️ `timeout` does not exist on macOS — `perl -e 'alarm N; exec @ARGV'` is the substitute. A
    backgrounded job that "completed, exit 0" had actually died on `command not found`.

- **2026-08-28** — *(Opus)* **Both recurring SCNM jobs are now scripts.** `scripts/fetch-gsc.py`
  (Plan 18) pulls the Search Console export straight into the directory
  `analyze-gsc-export.py` already accepts — the monthly read is two commands and no manual CSV
  download. `scripts/refresh-shows.py` (Plan 17) re-scrapes TCDB quarterly and reports
  NEW/CHANGED/KNOWN/GONE; **first run found 8 genuinely new shows two days after a full manual
  import**, which is the case for its existence. Both emit review payloads and never write the
  sheet. Merged to `redesign`; 320 tests pass.
  **Nathan asked for "a repeatable skill" — a skill was the wrong shape.** The analysis already
  lived in `analyze-gsc-export.py` with the traps baked in, and skills are a global namespace for
  what are one repo's chores. Scripts plus a cadence instead.
  ⚠️ **dev-browser kills any script at 30 SECONDS.** A single invocation cannot loop 190 pages;
  batches of 8 with a checkpoint file after each batch. 18 per batch overran it twice.
  ⚠️ **Four classes of confidently-wrong output found while testing the refresh**, all now
  guarded: GONE computed on a `--limit` run (reported 148 of 162 missing); phantom GONE *and*
  phantom NEW from TCDB's own city misspellings ("St. Catherines", "Lloyminster") failing to
  match ours; deliberately-deleted rows returning as NEW every quarter (now flagged
  `PREVIOUSLY-REJECTED` via `redirects.json`); and the batch cap above.
  ℹ️ Codex was quota-blocked mid-run and both Sonnet subagents died on a session limit, so this
  was built directly — per the standing rule that bulk mechanical work belongs in a script, not
  a subagent.

- **2026-08-28** — *(Opus 5, `scnm-plan4`, Nathan session)* **Hours shipped end-to-end, show
  promoter fields added, Alberta gap closed by 10.**
  - **Store hours (`4e43e132`, `a26cfbe3`).** The Hours column was empty for all 689 shops — its
    59 non-empty cells held a pasted Material-icon glyph, which `sanitizeText` correctly stripped,
    so the field never reached a page. **The data already existed**: the monthly ratings refresh
    requests `regularOpeningHours` on the same Places call (same billing tier as rating, so free)
    and 632 stores' hours had been sitting unmerged on `chore/ratings-refresh` since that
    workflow's PR step got blocked on a repo Actions permission. Matched 632/632 to sheet rows
    1:1, backed the column up, wrote it. Then `parseStoreHours` -> `openingHoursSpecification`
    in the Store JSON-LD, which is the half the rendered string cannot do.
    - All-or-nothing per store: an unparsed day reads to Google as *closed*, and publishing a
      shop as shut on a day it is open is worse than publishing nothing. A test asserts every
      one of the 4,424 live day-segments parses, so a phrasing drift fails loudly.
    - ⚠️ The first version refused a close earlier than its open as a backwards range. **Ten
      stores — board-game cafes and lounges — genuinely close at 1am**, and all their hours would
      have vanished silently. schema.org reads that pair as spanning midnight; kept.
  - **Show promoter fields (`2abba6f9`).** Sheet columns M `Table Booking` / N `Organizer`, the
    mapper, a "Selling at this show?" block, and `Organization` in the Event markup. A promoter's
    problem is filling tables, not being listed; nothing on the site helped a dealer get into a
    show. **`Table Booking` is a URL, not free text, on purpose** — promoter contacts reach us as
    personal mobiles and personal emails, so `httpUrl` makes it structurally impossible to publish
    one through this field. Both columns are empty; the values are what the parked outreach collects.
  - **Alberta (`39485c47`).** 92 -> 102. Head-to-head vs localcardshopsnearme: Calgary 8 vs 31,
    Edmonton 16 vs 51, Toronto 37 vs 40 — Alberta was the outlier, in the province Nathan knows
    best. 69 real absences after same-city name filtering; 10 clear the publishing standard and
    are live, 59 are in `docs/research/2026-08-28-alberta-coverage-gap.csv` with tier + source.
    - **New Horizon Mall (Balzac) is a cluster of separate vendors at one street address.**
      Street-number matching calls them duplicates of each other. They are not. Unit addresses
      don't geocode, so they take the mall coordinates we already hold.
    - Caught one true duplicate the name diff missed: the competitor's "...- NEW HORIZON MALL"
      suffix on a shop we already list.
  - **Competitive read corrected — the show competitors are real** (vault note). The 27 Aug
    analysis called Canadian shows "uncontested" after auditing shop directories. Searching for
    shows instead: **TCDb takes 6 of the top 10** for Alberta show queries with per-province
    calendars, and `tcgshowsnearme.com` carries 5,243 shows (~150 Canadian) against our 197.
    We still lead on Canadian shows; we are not alone in them, and TCDb — our own data source —
    outranks us on them everywhere.
- **2026-08-28** — *(Opus 5, `scnm-plan4`)* **Finished the unblocked backlog: stale logos, the
  grading guide, and the three held-back closure cases.** 314 tests, 1453 pages.
  - **Stale logos (`cb4c097c`).** Workstream B's parity test found 11 `logos.json` entries pointing
    at no store. They were two different problems: **5 were city renames whose shop still exists and
    was silently missing a logo it already had on disk** — the chip was filed under the old slug, so
    `hasLogo()` never fired. Renamed those (each verified: target exists AND has no logo), deleted 6
    genuinely dead. Open shops with a logo 319 → **324**; orphans 11 → **0**. Removed the now-obsolete
    `KNOWN_STALE_LOGO_SLUGS` allowance, and turned `expect(length).toBe(332)` into a floor — an exact
    count fails on any routine add/remove/rescrape, which is not what that test is asking.
  - **Grading guide (`a95df0db`).** 45% of guide impressions, worst converter on the site. The
    2026-08-25 read called it a snippet problem (guide CTR flat at 0.74%→0.72% across five positions
    of rank gain) but nobody had looked at WHICH queries arrive. They're brand-led and **the biggest
    brand was the one word the title didn't contain**: Beckett — 49 impressions across four queries
    vs 24 for SGC and 22 for PSA — while the title said only "BGS". Two of those sit at **position
    2.0 and 2.6 with zero clicks**, which cannot be a ranking problem. Title now
    `PSA vs Beckett vs SGC vs CGC: Card Grading in Canada` (also 7 chars shorter, so it survives
    Google's cut once the layout appends the site name). Verified the page delivers on it — 11
    Beckett mentions, and it directly answers "does beckett grade in canada". **Judge on the next
    read: if Beckett queries still earn nothing at position 2, the problem is the page, not the snippet.**
  - **Three held-back shops** — outcomes written to `docs/research/2026-08-28-closure-review-outcomes.md`
    so the next monthly scan doesn't redo the investigation, because it WILL re-flag all three.
    **BFireBallDragon: resolved, flag rejected** — Google matched a different address (1490 vs 1642);
    the closure belongs to another business. **Toyz Game Emporium and Booster House: still
    unresolved, need a phone call.** Two browser attempts produced no usable evidence. Toyz has a
    separate and larger problem — empty `services` AND `sports`, and its own page calls it a video
    game supplier, so the real question is whether it belongs in a card directory at all.
  - **Still blocked:** "open now". 631/659 shops have hours; no code derives the state. The parser
    belongs to the paused Hours session and is still uncommitted — not duplicating it.

- **2026-08-28** — *(Opus 5 coordinator + 4 parallel Sonnet builds in worktrees)* **Launch-readiness
  pass: all four workstreams merged, reviewed, verified.** 310 tests, 1453 pages, typecheck clean.
  - **D — filter chips** (`28cf297c`): city-page chips now use `collectTags()` (case-insensitive)
    instead of raw `Set`s. **The load-bearing part was the client-side matcher**, which D caught
    itself: collapsing two chips into one would otherwise have left that chip silently failing to
    match any shop whose raw tag used the other casing. Both sides now compare lowercased.
  - **A — `online-only` status** (`f94faad5`): second status value. `splitStores` now keys on
    `status === undefined`, so **any future status unlists by default** rather than needing to be
    remembered — the safe direction. Store JSON-LD suppressed for both statuses (aggregateRating +
    telephone assert a walk-in location); rating stays visible for online-only, hides for closed.
  - **C — freshness on the page** (`406c3c0a`): computed freshness lines on home/about/llms.txt.
    Correctly refused to claim a ratings cadence (the monthly PR step has succeeded exactly once).
  - **B — logos** (`e70d8d8c`): the 332 chips now appear on store cards (44px) and store pages
    (64px), not just map pins. Chose a build-time parity test over a client `onerror` fallback.
    **Surfaced real pre-existing drift:** 11 of 332 `logos.json` entries point at slugs no current
    store has (city-slug renames). Harmless — `hasLogo()` can only fire for a real store — and
    documented as `KNOWN_STALE_LOGO_SLUGS` so *new* drift still fails the test. Worth cleaning up
    in the data lane; `scrape-logos.py` rewrites `logos.json` from disk, so the fix is a re-run.
  - ⚠️ **Review caught overclaiming that existed in NO single workstream** (`2359bedc`). C computed
    "N confirmed closures" from `stores-closed.json`'s **length**. A then added a second reason to
    be in that file. The instant both merged, the homepage, about page and `llms.txt` — the three
    surfaces whose entire job is not overclaiming — would have reported a live, trading business as
    a closure. Counts are now filtered by status and the about page names the online-only group in
    its own sentence. **Counting the container is not counting the thing.** Also fixed: capsule copy
    asserting "the ONE we listed has PERMANENTLY CLOSED" for no-open-shop cities (wrong on both
    count and cause), a cumulative "have been so far" on a count that can decrease, and removed my
    own dead `closedHere` binding.
  - **Capital City Sports Cards → online-only** (`855d6ae7`): sheet `M17=online-only` and
    `G17` fixed from a Facebook **group** URL to the live store (banner renders "Shop online at
    {website}", so the old value would have misdirected people). Edmonton 16 → 15. Recorded as
    Verified Reseller application #1 in `docs/research/`, not as page copy.
  - **Note for the paused Hours session:** `store/[slug]/index.astro` is FREE again. It now carries
    A's status logic and B's logo; rebase your JSON-LD wiring on top.
  - Nothing published — the 09:00 UTC cron ships all of today's work.

- **2026-08-28** — *(Opus 5, `scnm-plan4`)* **Closed-shop handling shipped, 29 shops verified and
  marked, and an 11-page regression caught before it left the machine** (`1daab366`, `16bdcd35`).
  `store/[slug]/index.astro` is now FREE — the Hours session waiting on it can proceed.
  - **Mechanism:** `bake-stores.ts` writes `stores.json` (open only) + `stores-closed.json`.
    31 files import stores.json for listings, counts, maps, guides and the sitemap; splitting at
    the bake means all of them exclude closed shops with **no code change**, instead of 31 chances
    to miss one. The store route is the only reader of both, so the page survives with a banner,
    `noindex`, no Store schema, no rating and past-tense copy. `Store.status` reads sheet column M,
    which is optional — absent reads as open, and only an explicit `"closed"` unlists anything.
  - **Due diligence on the 32** (Nathan delegated): full re-scan confirmed 32; 26 matched Google
    on street number *and* postal; all 13 known websites fetched (8 dead — 404s, DNS failures, and
    one domain now resolving to an unrelated site); social checked in a real browser.
    **3 held back, not marked:** Toyz Game Emporium (live FB page, 5.8K followers, active Call
    button), Booster House (still selling online — possibly online-only, but not confirmed shut),
    BFireBallDragon (**Google matched a different address**, 1490 vs 1642 — wrong business).
    29 written to the sheet's new `Status` column; read back and verified 29 marked, 0 unexpected,
    all 3 held-back rows still blank.
  - ⚠️ **The regression worth remembering:** 11 cities had their only shop closed, so they left
    `citiesIn()` and the build **silently deleted 11 city pages that return 200 live today**
    (Penticton, Bracebridge, Squamish, Morinville, Amos…). The only symptom was page count
    1468 → 1442. Fixed by keeping the page and answering honestly — "Nearest Open Shops" title,
    a capsule saying the listed shop closed, and the 5 nearest open shops with distances.
    Everything the page *counts or claims* still reads open shops only. **Any change that removes
    shops from stores.json can delete city pages; check the page count.**
  - Verified on built output: 1453 pages, 0 closed shops linked from any non-store page, 710 store
    dirs fully accounted (660 open + 29 closed + 21 redirect stubs), 50 noindexed = 29 closed + 21
    stubs with no open shop wrongly hidden. 294 tests, typecheck clean.
  - Left alone: untracked `store-hours.ts` + its test from the Hours session (SESSIONS explained
    them, so not committed blind).

- **2026-08-28** — *(Opus 5, `scnm-plan4`)* **The closure census had silently lost 27 of its 32
  findings. Recovered and guarded (`6d9533bf`).** Went to build the `status` field and checked the
  premise first: SESSIONS said 32 closures, the branch held 5, and nothing had failed.
  - **Cause:** `refresh-ratings.py` defaults to scanning only *unrated* stores. Yesterday's run
    passed `--all` (689 stores, 4m07s, 32 closures). Today's ran the default (52 stores, 43s, 5)
    and wrote `closure-review.csv` with `'w'`. A 52-store slice overwrote a 689-store census. The
    workflow's PR step **force-pushes** its branch (`+ 5665caa...9998a2e (forced update)`), so git
    preserved nothing either. Green-looking run, smaller file, 27 real candidates gone.
  - **Recovered** from commit `158b544`, which GitHub still had post-force-push. Confirmed the 5
    are a strict subset of the 32 — today didn't contradict yesterday, it just saw less.
  - **Fixed** by making the file merge rather than overwrite: a row survives until a scan that
    actually re-checked that store says otherwise; this run's verdict wins for stores it checked
    (so a reopening is still dropped correctly); unchecked stores carry over. Verified both
    directions against the real recovered data — partial run over the census yields 32 (27
    carried + 5 re-confirmed), and 31 when one store reopens.
  - Output now states its own scope. `"5 CLOSED_PERMANENTLY"` printed without `"out of 52 of 689"`
    is precisely what made a partial answer look complete. `closure-review.csv` now lives on
    `redesign` too — the merge needs a base to merge into, and the workflow checks out `redesign`.
  - **Did NOT build the `status` field.** The 32 are candidates for Nathan's review; the script's
    own comment is right that unlisting a live business on Google's flag alone is the worst error
    this directory can make. Design work is unblocked but the review is the gate.
  - ⚠️ **Still open, repo-wide, needs Nathan:** the workflow's PR step fails with *"GitHub Actions
    is not permitted to create or approve pull requests"* (`default_workflow_permissions: read`).
    Every ratings-refresh run has failed at this step since 2026-08-01. The CSVs now survive as an
    artifact (`d2f6bdd5`), but no PR ever opens, so results only reach anyone if someone goes
    looking.

- **2026-08-28** — *(Opus 5, `scnm-plan4`)* **Ottawa Sep-13 duplicate closed (`a547ddfb`), and
  outreach is now formally gated on product readiness.** Nathan delegated the Ottawa call; it was
  a DELETE, not a rename. The TCDb row is day 2 of a show already listed — decided on a pattern in
  our own data (all 3 Curling Rink bookings are 2-day with an `EndDate`; all Hall A&B are 1-day)
  rather than on argument. Chose delete over rename specifically because it needs no slug change,
  hence no redirect — this repo removed three redirects that were *shadowing live show pages* on
  2026-08-27 (`0615115f`). Verified the pre-existing TCDb-slug redirect is safe. No site data
  changed; `shows.json` was already correct.
  - ⚠️ **Process finding worth more than the fix:** the original `HOLD` marker (`3c09f41a`) was
    silently destroyed when `70bedb36` regenerated the payload from TCDb. The row returned looking
    like any other ready-to-paste row. A re-run would have created the duplicate and thrown away
    the earlier session's work. **An annotation inside a generated file is not a durable decision.**
    Row is now deleted rather than re-marked, and the reasoning lives outside the repo.
  - **Outreach: parked, not cancelled.** Nathan's call — hold the 4 drafts and 8 promoter
    candidates until SCNM is "ready to show off as a legit directory and useful tool". This
    overrides the monetization analysis's "start now, no traffic bar", which will keep saying
    otherwise every time it's re-read. Decision note:
    `~/jarvis-memory/decisions/2026/2026-08-28-scnm-outreach-gated-on-product-readiness.md`.
    Does **not** block directory-quality work — the 32 closed-but-listed shops are now the most
    valuable thing on the board, since that's what closes the gate.

- **2026-08-28** — *(Opus 5, `scnm-plan4`)* **Analyzer now reports position by device
  (`44ec7309`).** Follow-through on today's diagnosis: the monthly read was steering by blended
  average position, which is a quarter desktop — a segment at ~position 24 driving a fifth of
  clicks that no work moves. Blended 10.77 vs mobile 8.34 against a ≤7.5 target, so the November
  goal looked nearly twice as far away as it is. The new `DEVICES` section prints the per-device
  split, names the dominant row as the one to steer by, and shows the drag the blend carries.
  Also warns when a device shows a plausible CTR at a deep average position (desktop: 0.97% at
  17.9, where page two earns ~0.2%) — that average is the midpoint of two populations and is not
  a rank to chase. Devices stays optional; verified both ways against the real 2026-08-25 export
  — reproduces 8.34/17.90/10.77 exactly, and runs clean with the sheet deleted. Does **not**
  attempt to fix desktop: five hypotheses eliminated, no fixable cause found, recorded as such.

- **2026-08-28** — *(Opus)* **First closure scan run — 5 candidates, results rescued.** The scan
  works; its output nearly didn't survive. Two independent failures: the new untracked
  `closure-review.csv` never made it into the PR commit, and the PR step fails outright on
  *"GitHub Actions is not permitted to create or approve pull requests"* — a **repo setting**
  (Settings → Actions → General → Workflow permissions), not a code bug. Added an
  `upload-artifact` step with `if: always()` so the CSVs survive both; results now downloadable
  with `gh run download <id> -n ratings-refresh-csvs`. Committed as
  `docs/research/2026-08-28-closure-review.csv`.
  ⚠️ **`gh workflow run <wf>` defaults to the DEFAULT BRANCH (`main`), not your branch.** My
  first re-run silently used main's old workflow, so the artifact step "didn't run" — it wasn't
  there. Use `--ref redesign`. Same family as the site.yml deploy trap already documented above.
  ⚠️ The summary line says **6** CLOSED_PERMANENTLY; the CSV holds **5** data rows. The count
  appears to include the header line — off by one, worth fixing in `refresh-ratings.py`.
  🚨 **Search Console is NOT reachable from this machine.** `dominathan@gmail.com` — the only
  account signed into AI Chrome — has **zero** Search Console properties (it lands on the
  "Welcome/Add a website" screen). SCNM's property lives under a different Google account, so
  the generative-AI eligibility check cannot be done from here by anyone until that account is
  signed in or `dominathan@` is added as a property owner.

- **2026-08-28** — *(Opus 5, `scnm-plan4`)* **Diagnosed the desktop/mobile ranking gap the 25 Aug
  read flagged as never-investigated — and found my own click-tracker fix was inert in
  production.** Full diagnosis:
  `~/jarvis-memory/06-SportsCardsNearMe/2026-08-28-desktop-mobile-ranking-gap-diagnosis.md`.
  - **The gap is real and site-wide**, median **+23.8 positions** worse on desktop across every
    page type. Ruled out, each with evidence rather than argument: query composition (the
    bad-position pool is 8× too small, and the withheld long tail derives to position 10.44 —
    *better* than visible queries); the 2026-08-12 spike (strip the day, desktop is still 17.35);
    local intent (`/guides/card-grading-companies-canada/` has zero local intent and is among the
    worst hit, 35.5 vs 11.7); content differences (static site, byte-identical HTML per device);
    and Core Web Vitals (Search Console has "not enough usage data" for **both** devices).
  - **No mechanism established, and no fixable defect found.** Recording that as the answer rather
    than dressing up a guess. Loose end: desktop CTR of 0.97% at position 17.9 is internally
    inconsistent — desktop is near-certainly bimodal, so 17.9 describes no real query.
  - **The actionable finding is a measurement one.** The plan tracks *blended* position against
    ≤7.5 by 5 Nov. Mobile — 74% of impressions, 76% of clicks — is already at **8.34**, so the site
    is 0.84 short, not the 1.7 the blend implies. Desktop drags the blend ~4.5 weighted points that
    cannot be won back. Recommend reporting mobile position as the headline.
  - **Method note for the next pull:** the staged export can never answer device questions —
    Search Console exports each dimension separately, so `Devices.csv` is three rows of totals.
    Device × query and device × page were pulled live via `dev-browser`. The property is a
    **URL-prefix** property (`https://sportscardsnearme.ca/`); `sc-domain:` returns "no access".
  - **Left for Nathan:** `22bab42f` on local `main`, unpushed — see the click-tracking row above.

- **2026-08-28** — *(Fable, SST cwd)* **`deploy-click-tracker` visibility bug found + fixed —
  and then a real run revealed 3 more bugs the visibility fix alone couldn't have caught.**
  New `workflow_dispatch` workflows are invisible in the Actions UI (web + mobile) until they
  exist on the default branch, confirmed against GitHub's own docs — same shape as a fix
  already sitting in this repo's history for `ratings-refresh.yml`. Pushed just the workflow
  file to `main` via an isolated `git worktree` (confirmed first: `site.yml` only triggers on
  push to `redesign`, so this couldn't fire a production deploy; confirmed after: nothing did).
  Nathan then actually ran it from the app — and it failed, for three real reasons only a live
  run surfaces: (1) `actions/checkout` had no `ref`, so a run dispatched against `main`'s copy
  checked out `main`, where `worker/` doesn't exist — pinned to `ref: redesign`; (2) the KV-id
  regex (`id = "..."`) never matched wrangler's real output (`"id": "..."`, JSON-shaped) — it
  had **created a namespace successfully on every possible run and then reported failure
  regardless**, confirmed by testing the fixed pattern against the actual failing run's log
  line; (3) the "find existing namespace" check looked for a title ending in
  `scnm-click-tracker-CLICKS`; a bare `wrangler kv namespace create CLICKS` with no project
  config actually titles it exactly `CLICKS` — the old check would never have found it on a
  second run and would have tried to create a duplicate every time. A real namespace already
  exists from Nathan's run (`67ed7ea5b1f44afaae3d9797d1c0b2a0`, titled `CLICKS`) — the fixed
  lookup will find and reuse it. Fixed on `redesign` (`ea0d7e55`), re-synced to `main` the same way (isolated worktree again).
  **Not yet re-run** — waiting on Nathan to retry from the app.

- **2026-08-28** — *(Opus, `scnm-plan4`)* **Plan 14 verified — no work needed, it was already
  done correctly by the parallel session.** I claimed lib+data to run Plan 14 through Codex;
  Codex could not execute (see below) and by the time I fell back to doing it myself, the
  other session had already implemented it *and* fixed two things past what my plan said.
  Credit where due: **my Plan 14 was wrong about Ottawa.** It said "fold the TCDb row into the
  Capital Trade Shows series by renaming it". The surviving series row runs **2026-09-12 →
  09-13** — a two-day event at the same curling rink — so the TCDb single-day 09-13 row is a
  *duplicate of day two*, not a differently-named show. Renaming it would have published the
  same weekend twice. The right action was delete + redirect to the surviving row, which is
  what shipped. My verification had asked only "does a row exist with startDate 09-13", which
  a multi-day event answers "no" to.
  Verified at HEAD: 204 shows, **0 broken show redirects** (all 5 resolve to real pages),
  Ottawa duplicate gone, Leduc renamed, 274 tests, 1468 pages. Nothing left to commit.
  ⚠️ **`codex exec` is currently unusable on this machine (2026-08-28).** Turns write a
  `task_started` event to `~/.codex/sessions/` and then sit at 0% CPU indefinitely — three
  runs killed after 20+ minutes each. Auth is fine (`codex login status` responds instantly),
  and disabling MCP servers (`-c 'mcp_servers={}'`) does not help. A recurring
  `codex_models_manager: failed to renew cache TTL: missing field 'base_instructions'` error
  accompanies it. It worked on 2026-08-27 (Plan 13). Treat Codex as unavailable until a run
  proves otherwise, and check for a session file before assuming a run has begun.

- **2026-08-28** — *(Opus 5, `scnm-plan4`)* **Reviewed the 2026-08-27 monetization report and
  found a live trap in the click-tracker handoff.** Most of the report checked out against its
  sources — GSC figures, 689/146/0 counts, competitor listing counts, and the core "free outreach
  now, paid outreach much later" judgment. Four things did not:
  - **`PUBLIC_CLICK_TRACKER_URL` was never added to `site.yml`.** This file recorded the remaining
    step as one Nathan-only command; that command was necessary and *not sufficient*. The site
    builds on GitHub Actions, so a variable never passed into that build step doesn't exist at
    build time and the listener was omitted from every page. Deploying the Worker alone would have
    produced a running, correctly-configured counter receiving nothing, indefinitely, with green
    checkmarks on both workflows. Fixed in `0a5e9f8f`; verified both directions against a real
    build (unset → 0 `sendBeacon`; set → URL present, 4 `data-track-click` hooks).
  - **The report's section 3 went stale two hours after it was written** — it recommended PostHog
    or GA4, both already considered and rejected by `9159e9e0` (Cloudflare has no event model;
    GA4 is a cookie-consent decision that is Nathan's). Report patched with a visible correction
    banner rather than silently rewritten, so the staleness stays legible.
  - **Ecosystem callout added to store + city pages** (`0a5e9f8f`, 937 pages = 689 + 248, confirmed
    in built output). The report's premise was half wrong: `EcosystemFooter` is in `Base.astro` and
    has always been sitewide, so only the in-content callout was missing. Labelled as Nathan's own
    per about.astro's Independence section and PLAN.md G3. **`sell/index.astro`'s older callout does
    not carry that label and arguably should — flagged, deliberately not changed here.**
  - **Did not redo the titles/meta pass** — this file says shipped `8bff32da`, do-not-redo. Confirmed
    live on the real URL rather than trusted: `Outpost… — 4.7★, 365 Reviews · Edmonton`, and city
    descriptions now read "ranks first on our review-weighted score". Also note `8bff32da`'s
    "Actions minutes exhausted until 2026-09-01" is **stale** — runs have succeeded since, including
    two `site --ref main` publishes on 2026-08-27.

  Nothing published: `0a5e9f8f` changes copy on 937 live pages, so production is Nathan's call.
  274 unit tests, typecheck clean, 1468 pages built.

- **2026-08-27** — *(Fable plans → Codex executes, read-only)* **Plan 16 done — 8 verified
  candidates across 4 promoter relationships, 4 drafts, nothing sent.** Checked all 204
  show records (86 distinct names). Every candidate was actually loaded, not inferred —
  and it shows: 14 shows with plausible-looking vendor pages were correctly rejected as
  application forms or table-count marketing copy with no named roster (Vancity's "600+
  tables" claim, West Van's three venue pages, Greater Toronto's "80+ table" page, etc.).
  Report: `~/jarvis-memory/06-SportsCardsNearMe/2026-08-27-show-vendor-list-outreach-candidates.md`.
  Spot-checked 2 of the 8 candidates independently (not just re-read the report): the
  Saskatchewan vendors page really does name ~50 individual businesses matching the report
  exactly (Uncle Jays Collector, Living Sky Collectibles, GP Sports Cards Trading among
  them), and the Sport Card Expo Toronto dealer PDF link resolves exactly as cited. A
  personal promoter contact on the Collections Montréal page was correctly kept out of
  everything except the private vault note, per the plan's rule. Repo confirmed untouched
  (`git status` clean) — Codex deliberately skipped writing a SESSIONS.md marker under its
  read-only instruction; releasing the lane here instead.

- **2026-08-27** — *(Opus review of `b85986fa`, then Fable fix)* **Plan 15 reviewed, one
  real defect found and fixed, shipped to production.** Opus independently re-derived every
  Definition-of-Done number (146/136/10, page count, gating on both directions) rather than
  trusting the commit message — all held. It also measured the "does this create its own
  thin-content problem" question rather than eyeballing it: 136 nearby-shop sets across 9,180
  page-pairs, only 2 near-identical, 365 distinct shops surfaced — genuine local relevance,
  not templated filler, no cap needed. **Real defect: 25 city pages (MB/NL/NS/NT/PE) rendered
  an empty "Upcoming card shows in {province}" heading** when a province had none scheduled —
  contradicting the plan's own no-empty-scaffolding rule and the pattern the two sibling
  sections in the same file already use. 6 of those pages were net-negative (isolated + no
  Nearby-shops content + this empty heading). Fixed by gating the section the same way its
  neighbours already are (`c28fbe54`); confirmed on Sydney NS (the worst case) that the empty
  section is gone and the "Card shows in Nova Scotia" link-out is untouched. Re-verified
  site-wide: 0 pages now show the empty message. `npm run typecheck && npm test && npm run
  build` clean throughout. Pushed and deployed to production (`gh workflow run site --ref
  main`) — verified live.

- **2026-08-27** — *(Fable plans → Codex executes → Opus reviews)* **Plan 15 implemented,
  verified, awaiting commits because the managed Codex sandbox cannot write this linked
  worktree's Git metadata.** All 248 city pages now surface their province's upcoming shows;
  136 of 146 one-shop cities also render up to 5 real nearby `StoreCard`s using the shared
  city-centre distance logic. The 10 isolated one-shop cities render no empty nearby header,
  and all 102 multi-shop cities remain without the thin-page-only block. Page count stayed
  **1468 → 1468**. Verified with `npm run typecheck && npm test && npm run build`: TypeScript
  clean, 274/274 tests, 1468 pages. Browser launch and localhost preview were both blocked by
  the managed macOS sandbox, so the 375px rendered check could not run; exhaustive generated-
  HTML checks covered all 248 city pages instead. No push.

- **2026-08-27** — *(Opus plans → Codex gpt-5.6-sol executes → Opus reviews)* **Plan 13 done,
  live.** Street addresses on shows **39 → 200 of 207**; websites 45 → 127; show pages emitting
  Event markup with a full `streetAddress` 39 → 200 (`70bedb36`). The unlock: the address and
  web address were already on TCDB's **detail** pages — the list view scraped that morning just
  omits them — so it was a bounded scrape of 162 known URLs, not research.
  **Review found one thing worth keeping:** Codex excluded 5 rows as city conflicts; all 5 were
  the *St. Catherines* / *Lloyminster* misspellings we had corrected in our own data hours
  earlier. It compared city strings pairwise so it could not see that 4 of them scraped the
  identical address 5 sibling rows at the same venue had already validated. Overridden with
  corroboration required. Admission is still 0 of 207 — six Notes blocks mention a price and
  the plan (rightly) forbade deriving it from prose.
  **Codex traps that each cost a dead run — see
  `~/jarvis-memory/04-AI-Setup/2026-08-27-codex-exec-sandbox-and-stdin-traps.md`:**
  backgrounded `codex exec` hangs forever on stdin (`< /dev/null` fixes it, and no session file
  under `~/.codex/sessions/` means it never started), and `-s workspace-write` blocks the
  network **including localhost** — add `-c sandbox_workspace_write.network_access=true` rather
  than falling back to `danger-full-access`.

- **2026-08-27** — *(Opus, `scnm-plan4`)* **Task 4 done** — `/resellers/` and
  `/resellers/join/` now carry `noindex` and drop out of the sitemap while
  `resellers.json` is empty, conditional on `MIN_RESELLERS_TO_INDEX = 5` so it reverses
  itself once seeded (`ede35311`). Did not touch `Base.astro` — it is the **perf** lane and
  was in use today; a bare `noindex` already implies `follow`. Verified on built output:
  1468 sitemap URLs, 0 reseller URLs, both pages still reachable.
  **Board correction:** the queued row *"Titles + meta descriptions on store/city pages"*
  and the plan's follow-up of the same name were **already shipped 2026-08-25** as
  `8bff32da` — store titles now carry the review count and the word "Reviews", and that
  commit also removed a false `Top rated:` claim from 351 pages. Do not redo it.
  **Read before more GEO work:** Google's official May-2026 generative-AI guidance
  contradicts four things we had planned — `llms.txt` is inert *for Google*, structured
  data is explicitly *not* a generative-AI lever, "chunking"/quotable-passage rewriting is
  not required, and per-query-variation page generation is named as scaled content abuse
  (which lands on the queued per-city show pages). Two new Nathan-only Search Console
  actions found: a generative-AI **eligibility** setting, and a Generative AI performance
  **report**. Full note:
  `~/jarvis-memory/06-SportsCardsNearMe/2026-08-27-google-ai-optimization-guidance-vs-our-plan.md`
  **Tooling:** `notebooklm ask` still fails with `RPCResponseTooLargeError` even after
  clearing `conversation_id`, but **`notebooklm source fulltext <id>` works** and bypasses
  the chat endpoint entirely — use that to read notebook sources.

- **2026-08-27** — *(Fable, SST cwd)* Consolidated a two-session collision. Found
  `src/lib/shows.ts` modified and `tests/unit/show-event-ld.test.ts` untracked from a
  parallel Lighthouse/structured-data session: Event JSON-LD extracted and tested, but
  **never wired to the page**, so the fix it contained had not reached the site. Wired it
  via the existing `absoluteUrl`/`ldJson` helpers and committed as `49179cb9` — every show
  now emits `location.address` (168 of 207 have no street address and were shipping Event
  markup ineligible for the rich result). Landed six untracked planning docs separately as
  `206fe2f4`. Added `CLAUDE.md` and this file. Verified: tsc clean, 266 tests, 1471 pages.
- **2026-08-27** — *(parallel session)* Mapbox deferral / Lighthouse perf work; commits
  `9c17594f`, `53239b57`, `69919ce3`.
- **2026-08-27** — *(earlier)* TCDB show import 165→162 after fixing three data defects
  (`7af64570`).
- **2026-08-27** — *(Sonnet build, took over a stale Plan 14 claim — the prior
  Codex-via-Opus attempt only committed the plan doc itself, no process was running)*
  **Plan 14 done** (`09a42c54`) — closure-detection groundwork + the two show corrections. Part A:
  `places.businessStatus` added to `refresh-ratings.py`'s field mask, `CLOSED_PERMANENTLY`
  now routes to a new `docs/research/closure-review.csv` for human review; no `status`
  field anywhere, scan not run (key is a CI secret). Part B: emitted
  `docs/research/2026-08-27-plan14-sheet-payload.csv` (3 rows — Leduc rename ×2, Ottawa
  fold-in ×1) for Opus to write to the sheet; added 3 `redirects.json` entries for the
  changed slugs (derived via the repo's own `slugify`, not hand-written).

- **2026-08-27** — *(Opus review of `09a42c54`)* **Caught a real defect before push: the 3
  redirects shadowed live show pages.** They keyed on the shows' *current* slugs, which are
  still live (the sheet hasn't been written), and Astro's redirects config wins over the
  generated page — so the build silently swapped all three real show pages for redirect
  stubs. One was Leduc's Aug 29 show, which was **that coming weekend**. Page count
  1471 → 1468, all three dropped from the sitemap, the Event markup shipped earlier that
  same day went with them. `redirects.test.ts` stayed green because its shadow-check only
  matches `/store/...` paths. Also confirmed the "3 rows not 4" merge was correct (verified
  `capitaltradeshows.com` appears exactly once in `shows.json`, on the same row as the
  fold-in) and flagged a second, smaller gap: `closure-review.csv` was written every run but
  never reached the monthly PR. **Full review, including a likely-duplicate finding on the
  Ottawa row (see below), in the task transcript — not filed as a separate note.**

- **2026-08-27** — *(Fable, fix + verify)* Removed the 3 shadowing redirects (`0615115f`) and
  proved it with a build: page count 1471 → 1468 → 1471, all three URLs confirmed serving
  real content again and back in the sitemap — not just re-counted. Added
  `closure-review.csv` to `ratings-refresh.yml`'s summary and `add-paths` (same commit).
  **Independently re-verified the Ottawa duplicate finding** by reading both show records
  directly: `...ottawa-2026-09-12` (Sep 12–13, "Nepean Sportsplex (Curling Rink)") and the
  TCDb row being folded in (Sep 13, "Nepean Sportsplex CURLING RINK") are almost certainly
  one real event from two scrapes. Marked that row `HOLD` in the payload CSV with the
  reasoning inline (`3c09f41a`) rather than deciding it — delete-and-redirect vs.
  rename-in-place changes what gets pasted, and that's Nathan's call. Leduc rows marked
  ready. `npm run typecheck && npm test` (270/270) and `npm run build` (1471 pages) all pass
  on both fix commits. **Nothing sheet-side has been written — the CSV is guidance, not an
  action taken.**

- **2026-09-23** — *(Claude subagent, `scnm-q4-growth`, pages lane)* Shipped Phase 1a
  (`docs/superpowers/plans/2026-09-23-q4-phase1a-card-actions.md`) task by task with TDD,
  three commits: `2346a0e6` credits a tap made on a city page to that city
  (`sourceCityForClick` in `worker/event-schema.js` + `Base.astro`); `8e32c510` extracts
  shared `directionsUrl`/`telHref` helpers into `src/lib/store-actions.ts` and switches the
  store page to use them; `bc3cf0b5` adds a Directions/Call/Website action row to every
  `StoreCard.astro` (outside the shop link, ≥44px tap targets) and updates the privacy page
  and `docs/click-tracking.md` copy to match. `npm run typecheck && npm test` (403/403) and
  `npm run build` (1548 pages, unchanged) green throughout; e2e
  (`store-card-actions.spec.ts` + `pokemon`/`sell`/`smoke`) all pass. 375×812 screenshots of
  `/alberta/edmonton/` and `/pokemon/toronto/` confirmed the row fits on one line and stays
  readable even with a 3-line shop name. Nothing outside the plan's file list touched. Next:
  Opus/strongest-model `/code-review`, then Nathan-gated merge + production publish per
  `CLAUDE.md` §2.
- **2026-09-23** — *(Opus 5.5 controller, 4 Sonnet builders in parallel worktrees)* **Q4 growth plan: Phase 1a, 1b, 2a, 2b/2c and 4 published.** PRD `docs/PRD-q4-2026-growth.md`. Live and verified: Directions, Call and Website buttons on every shop card, with city-page taps credited to that city; 42 `/shows/series/` pages; past shows keep their page but no longer carry Event data, and link to the series' next date; round-2 titles on 15 low-CTR pages (measurement in `docs/research/2026-09-23-title-round1-ctr.md`); 110 one-shop `/pokemon/` cities noindexed and dropped from the sitemap; Beckett and SGC/CGC grading guides. **Built but OFF:** `src/lib/featured.ts` (flag `PUBLIC_FEATURED_PLACEMENTS_ENABLED`) and the sheet-change engine plus weekly digest (`scripts/sheet-change-engine.ts`, fixtures only, no live sheet client yet). Row-count guards are now on bake-shows and bake-resellers. **Nathan decisions 2026-09-23** (vault `decisions/2026/2026-09-23-scnm-q4-automation-calls.md`): show discovery runs weekly on his Mac, because TCDB blocks CI; Google CLOSED_PERMANENTLY now **auto-applies with undo, overriding the 2026-08-27 rule**, and the comments in `types.ts` and `refresh-ratings.py` must change when that is wired up; a sheet-copy service-account trial is approved; Featured pricing is deferred. G3 (disclosure) was confirmed already done on 2026-07-31. Checks: 519 unit tests, 121 e2e (11 skipped), 1592 pages.
- **2026-09-26/27** — *(Opus 5.5 controller + Sonnet builders)* **Sheet automation LIVE.** The service account `scnm-sheet-bot` is an Editor on the live sheet. The live Google Sheets client (`c0058b28` adds 429 retry), `--live` mode with a trial lock until 2026-10-10 for shop changes, closures proposed from refresh-ratings, and rejected changes shown in the digest. **Shows auto-post** (Nathan 2026-09-26): NEW/CHANGED shows apply automatically and possible duplicates are held. The weekly Mac job `com.nathan.scnm-weekly` is installed (Sunday 07:00, private clone `~/.scnm-weekly-job/repo`); fixed `012b39e2` (real runs died silently under set -e). First live post: 81 applied, 3 blocked, 60 held; site published. **Pending Nathan:** the `ratings-refresh.yml` payload upload needs a push to main. Handoff: vault `00-Inbox/handoff-2026-09-27-scnm-q4-build-and-automation-live.md`.

- **2026-09-30** — *(Codex, isolated local checkout in Documents/Codex/2026-09-30/task/sports-cards-near-me)* Fixed the open-now test fixture after reproducing the failure with CI Node 22.23.3 and time-zone database 2026c. Alberta’s permanent UTC-6 made the future December comparison invalid; historical 2025 comparison retains the closed/open expectations. Added three system-clock independence cases. 606 unit tests, typecheck, 1,592-page build and 121 browser tests (11 conditional skips) pass. Local only; no commit, push, PR, merge or deployment. Details: `.planning/2026-09-30-open-now-local-fix.md`.

- **2026-10-03** — *(Codex, isolated urgent checkout)* Approved temporary schedule hold for exact Uxbridge October 3 edition. Original source record and date preserved; warning page remains reachable; recommendations, urgency copy and EventScheduled markup withheld pending organizer verification. No cancellation or replacement date claimed. Regression tests added. Release evidence in `.planning/2026-10-03-uxbridge-schedule-hold.md`.

### 2026-10-23 — Discovery preservation and show directions release

PR #20 combines the isolated discovery and visit-planning changes; user authorized publication after passing checks. Final independent review cleared strict per-province output completeness and existing-output preservation. Typecheck, 615 unit tests, 72 Python tests and 1668-page refreshed-data build passed locally and in PR CI. Full browser suite: 131 passed; 11 conditional map/hours/viewport skips, no missing-show fixture skips. All eight new Directions checks pass. Generated data and private outreach evidence are excluded. Release owner: Codex in `scnm-release-oct23`; terminal deployment evidence is saved separately in `../scnm-release-evidence/`. No outreach or schedule changes.

### 2026-10-25 — local upkeep/reporting patch

Codex isolated `scnm-upkeep-oct25` / `fix/ratings-proposal-reporting-oct25`: retain monthly proposal JSON in artifact/review PR and remove unverified live-publication claims from digest/fallback notes. 616 unit, 72 Python, typecheck/build/shell checks passed; independent review clear. Publication approved October 25 14:41:54 UTC; no live wrapper execution. Details and workflow main-sync gate: `.planning/2026-10-25-upkeep-reporting.md`. Original worktrees preserved.

### 2026-10-29 — single-branch cutover prep (`redesign` → `main`)

Claude (cloud session, branch `claude/vigilant-lovelace-cm6qvf`): workflows and docs rewritten for one branch named `main` — `ref: redesign` checkout pins removed, push/PR triggers and the ratings-refresh PR base point at `main`, the weekly Mac job syncs `origin/main`, CLAUDE.md §2 rewritten. Merge only AFTER `redesign` is renamed to `main` in GitHub settings and the old `main` (hand-synced workflow copies only) is deleted. Then the Mac's `~/.scnm-weekly-job/repo` needs a one-time `git fetch origin main && git checkout -B main origin/main` so its stale script copy stops looking for `redesign`.

### 2026-11-11 — owner corrections and optional event markup

Codex isolated `scnm-event-markup` / `codex/event-markup-20261111`: owner-confirmed store corrections, conservative numeric admission prices, and production deployment serialization. See `.planning/2026-11-11-site-corrections.md`. Not merged or deployed.

### 2026-11-28 — three new guides (weekend shows, two French)

Claude Code in `scnm-guides-nov28` / `guides/weekend-shows-and-french-nov28` (pages lane): adds `/guides/card-shows-this-weekend-canada/` plus two French guides, `/guides/ou-vendre-cartes-de-hockey-montreal-quebec/` and `/guides/combien-valent-mes-cartes-de-hockey/`. `Base.astro` gains an optional `lang` prop (default `en`) so the French pages render `<html lang="fr-CA">`; no other page changes. All counts in the copy are computed at build time. Typecheck, 644 unit tests and a 1,593-page build pass; no horizontal overflow at 375px. French pages are a test: re-read Search Console around 2027-01-09 for French queries. Merge is Nathan-gated.

### 2026-12-21 — subscribable show calendars

Claude (cloud session, branch `feat/show-calendar-subscribe-2026-12-21`, lib + pages lanes): adds `/shows/<province>/calendar.ics`, `/shows/calendar.ics` and a subscribe box on those pages. `src/lib/shows.ts` is not touched. Merge is Nathan-gated.

### 2026-12-23 — newsletter sign-up form (switched off)

Claude (cloud session, branch `feat/email-signup-2026-12-23`, pages + lib lanes): sign-up form on `/` and `/shows/`, write-only Worker in `worker/email-signup/`, privacy wording tied to the same switch. Launch steps and the mailing-address question are in `docs/email-signup.md`. Merge is Nathan-gated.
