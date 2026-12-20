#!/opt/homebrew/bin/bash
# SCNM weekly job: show discovery -> sheet-change engine (review mode) -> weekly digest.
#
# Steps, each with its own hard timeout (this Mac has no GNU `timeout`/`gtimeout`
# installed, so `run_with_timeout` below wraps python3's subprocess timeout instead):
#   1. Preflight: dedicated checkout synced + clean, AI Chrome reachable, sheet
#      service-account key present.
#   2. scripts/refresh-shows.py -- the existing TCDB discovery scrape.
#   3. scripts/refresh-shows-to-payload.ts -- converts its NEW rows into the
#      sheet-change engine's ProposedChange payload (source refresh-shows.py,
#      so they classify low-risk -- see src/lib/refresh-shows-payload.ts).
#   4. scripts/sheet-change-engine.ts process ... --live (or, in --dry-run,
#      against the TEST COPY sheet, never the live one).
#   5. scripts/weekly-digest.ts -- the plain-English weekly summary.
#   6. Delivery: copy the digest into the vault, try to email it, and if
#      anything above couldn't run, say so in the digest rather than looking
#      like a quiet "nothing new" week (the silence contract -- see
#      ~/jarvis-memory/decisions/2026/2026-08-06-monitoring-contract-silence-must-be-proven.md).
#
# WHY A DEDICATED CLONE, NOT ONE OF THE EXISTING scnm-* WORKTREES:
#   ~/Projects/8-Web-Apps/scnm-* are Claude Code session working copies -- always
#   possibly mid-edit, and this repo's own worktrees share ONE git object store
#   and stash stack (`git worktree list` in any of them shows the others). This
#   job instead owns a private, full `git clone` at $HOME/.scnm-weekly-job/repo
#   that no interactive session ever touches or even knows about, fetched and
#   hard-reset to origin/main at the top of every run. A `git worktree add`
#   off an existing checkout was considered and rejected for exactly the shared-
#   object-store/stash reason a Claude Code session already has to guard
#   against with explicit-path-only staging (see this repo's CLAUDE.md §3). A
#   plain `git clone` has none of that shared state, and nothing in this
#   script ever runs `git add`, stages, commits or pushes anything -- see
#   docs/superpowers/plans/2026-09-23-q4-shows.md Task 3b's own "deliberately
#   does not commit the payload automatically" note; this job produces
#   reviewable files (the change log, the digest) and leaves them uncommitted
#   in that dedicated clone, same as that plan describes for a human today.
#
# Schedule: launchd com.nathan.scnm-weekly (ops/launchd/com.nathan.scnm-weekly.plist),
#   Sunday 07:00 local. See docs/ops/scnm-weekly-job.md for install/uninstall.
# Dry run: bash scripts/weekly-scnm-job.sh --dry-run
#   Runs discovery, the conversion and the digest for real, but the engine
#   step targets the TEST COPY sheet (--sheet-id, no SCNM_ALLOW_LIVE_SHEET) --
#   never the live directory sheet.
set -euo pipefail

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
REPO_REMOTE="https://github.com/ndwiebe/sports-cards-near-me.git"
JOB_HOME="$HOME/.scnm-weekly-job"
JOB_REPO="$JOB_HOME/repo"
LOCK="$JOB_HOME/.weekly-job.lock"
LOG_DIR="$HOME/Library/Logs/scnm-weekly"
KEY_FILE="${SCNM_SHEET_KEY_FILE:-$HOME/.config/scnm/sheet-bot.json}"
# TEST COPY of the directory sheet -- see docs/superpowers/plans/2026-09-23-q4-sheet-automation.md
# §6. Never the live sheet id (14ZIoX33de58g7GOBojG_Xr-P7goPJhE1S-hDylXUi3I).
TEST_SHEET_ID="19cppWFlfberuPQvd6AKmeGNoSDsbcvzvHBSunP2pjus"
VAULT_DIGEST_DIR="$HOME/jarvis-memory/06-SportsCardsNearMe/digests"
NOTIFY_EMAIL="dominathan@gmail.com"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    *) echo "unknown argument: $arg (only --dry-run is recognized)" >&2; exit 2 ;;
  esac
done

# Fingerprint of THIS file as bash started reading it. bash reads a script as it
# runs, from the file it opened at start; the `git reset --hard` below replaces
# the file on disk but not the copy bash already has open. So without the
# re-start after the sync, every run used LAST week's job script and only the
# run after a fix used the fix. That is what happened on 2026-12-20: the Dec 14
# timeout fix (10-minute limit, click report, publish after partial runs) was
# fetched that morning, but the run itself still executed the Oct 29 script --
# old 2-minute limit, old "nothing was applied" note, no click report.
SELF_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)/$(basename "${BASH_SOURCE[0]}")"
SELF_CKSUM="$(cksum < "${BASH_SOURCE[0]}")"

# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

# Runs a command with a hard wall-clock timeout. This Mac has no GNU
# `timeout`/`gtimeout` (checked 2026-09-26 -- neither is installed), so this
# wraps python3's own subprocess timeout instead, which is always present
# (scripts/refresh-shows.py already requires python3). Exits 124 on a
# timeout, matching GNU timeout's convention, so callers can tell "timed out"
# from "ran and failed" the same way either tool would report it.
#
# The command runs in its own process group and a timeout stops the whole
# group. Killing only the direct child is not enough: for `npx tsx ...` that
# child is npx, and the real node process underneath kept running. On
# 2026-11-29 and 2026-12-13 the sheet-change engine went on writing rows to the
# live sheet after this wrapper had already reported it as timed out.
# SIGTERM first, then SIGKILL for anything still alive 10 s later.
run_with_timeout() {  # secs cmd [args...]
  local secs="$1"
  shift
  python3 - "$secs" "$@" <<'PY'
import os, signal, subprocess, sys, time
secs = float(sys.argv[1])
cmd = sys.argv[2:]
proc = subprocess.Popen(cmd, start_new_session=True)
try:
    sys.exit(proc.wait(timeout=secs))
except subprocess.TimeoutExpired:
    pass
def signal_group(sig):
    """True while the group still has members. macOS answers EPERM (not
    ESRCH) for a group whose only members are exited-but-unreaped processes,
    so EPERM means "still winding down", not "access denied"."""
    try:
        os.killpg(proc.pid, sig)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True

signal_group(signal.SIGTERM)
# The direct child exiting doesn't mean its children did, so poll the whole
# group (signal 0 = "does anyone in it still exist?") for up to 10 s, then
# SIGKILL whatever is left.
deadline = time.monotonic() + 10
while time.monotonic() < deadline:
    proc.poll()  # reap the direct child so it doesn't linger as a zombie
    if not signal_group(0):
        break
    time.sleep(0.5)
else:
    signal_group(signal.SIGKILL)
proc.wait()
sys.exit(124)
PY
}

# Counts change-log entries recorded as "applied" after line $1 of the
# engine's change log. Read from the log, not the engine's printed summary,
# because a timed-out or crashed run never prints the summary yet may already
# have written rows to the sheet.
change_log_lines() {
  if [ -f docs/change-log/sheet-changes.jsonl ]; then
    wc -l < docs/change-log/sheet-changes.jsonl | tr -d ' '
  else
    echo 0
  fi
}
count_applied_since() {  # start_line
  python3 - "$1" docs/change-log/sheet-changes.jsonl <<'PY'
import json, sys
start, path = int(sys.argv[1]), sys.argv[2]
n = 0
try:
    with open(path) as f:
        for i, line in enumerate(f):
            if i < start or not line.strip():
                continue
            try:
                if json.loads(line).get("action") == "applied":
                    n += 1
            except json.JSONDecodeError:
                pass
except OSError:
    pass
print(n)
PY
}

# Appends (or replaces, by name) one entry in the run's job-status file, in
# the exact shape scripts/weekly-digest.ts's JobStatus reads
# (docs/digests/job-status.json). Writing this is what turns "couldn't check
# something" into a visible line in the digest's "Anything failing" section
# instead of a quiet, misleading "nothing new this week".
append_status() {  # name ok|failing [note]
  local name="$1" status="$2" note="${3:-}"
  python3 - "$STATUS_FILE" "$name" "$status" "$note" "$RUN_ISO" <<'PY'
import json, sys
path, name, status, note, run_iso = sys.argv[1:6]
try:
    data = json.load(open(path))
except (OSError, json.JSONDecodeError):
    data = []
entry = {"name": name, "status": status, "lastRun": run_iso}
if note:
    entry["note"] = note
data = [d for d in data if d.get("name") != name] + [entry]
json.dump(data, open(path, "w"), indent=2)
PY
}

# For failures so total the job can't even produce a digest (e.g. the
# dedicated checkout is broken). A routine "Chrome is asleep" week is NOT
# this -- that's handled by append_status + still running the digest.
fail_hard() {  # message
  echo "FATAL: $1"
  mkdir -p "$HOME/jarvis-memory/_ops"
  echo "- [ ] $(date +%Y-%m-%d) | SCNM weekly job could not run | $1 (see $LOG for the full run log)" \
    >> "$HOME/jarvis-memory/_ops/WAITING-ON-NATHAN.md"
  exit 1
}

# ---------------------------------------------------------------------------
# Logging + overlap guard (same pattern as the existing
# ~/.claude/skills/social-post/scripts/weekly-content-prep.sh launchd job)
# ---------------------------------------------------------------------------
mkdir -p "$JOB_HOME" "$LOG_DIR"
find "$LOG_DIR" -name '*.log' -mtime +90 -delete 2>/dev/null || true
# `|| true`: under `set -e`, a false test here made every real (non-dry) run exit
# silently before logging started.
# SCNM_JOB_REEXEC_LOG is set only by this script's own re-start after the
# sync (see SELF_CKSUM above): keep writing to the same log, and the lock is
# already ours.
if [ -n "${SCNM_JOB_REEXEC_LOG:-}" ]; then
  LOG="$SCNM_JOB_REEXEC_LOG"
  exec >>"$LOG" 2>&1
  echo "=== re-started from the freshly synced copy of this script $(date) (dry_run=$DRY_RUN) ==="
else
  LOG="$LOG_DIR/$(date +%Y-%m-%d-%H%M)$([ "$DRY_RUN" = "1" ] && echo '-dryrun' || true).log"
  exec >>"$LOG" 2>&1
  echo "=== scnm-weekly-job start $(date) (dry_run=$DRY_RUN) ==="
fi

if [ -n "${SCNM_JOB_REEXEC_LOG:-}" ]; then
  :  # our own lock, taken before the re-start
elif [ -f "$LOCK" ]; then
  if [ -n "$(find "$LOCK" -mmin -180 2>/dev/null)" ]; then
    echo "lock present and fresh -- another run is active; exiting"
    exit 0
  fi
  echo "stale lock -- removing"
  rm -f "$LOCK"
fi
touch "$LOCK"

TODAY="$(date +%Y-%m-%d)"
RUN_ISO="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
STATUS_FILE="$(mktemp -t scnm-job-status)"
echo "[]" > "$STATUS_FILE"
trap 'rm -f "$LOCK" "$STATUS_FILE"' EXIT

# ---------------------------------------------------------------------------
# Preflight: dedicated checkout, synced + clean
# ---------------------------------------------------------------------------
if [ ! -d "$JOB_REPO/.git" ]; then
  echo "no dedicated checkout yet -- cloning $REPO_REMOTE into $JOB_REPO"
  git clone --origin origin "$REPO_REMOTE" "$JOB_REPO" || fail_hard "could not clone $REPO_REMOTE into $JOB_REPO"
fi
cd "$JOB_REPO"

if ! git fetch origin main; then
  append_status "repo-sync" "failing" "could not fetch origin/main in the dedicated checkout -- network or GitHub auth problem"
  fail_hard "git fetch origin main failed in $JOB_REPO"
fi

# A dirty TRACKED file here means something touched this checkout outside
# this script -- it should never happen, since nothing else uses $JOB_REPO.
# Stop and ask for a manual look rather than silently discarding it with
# --hard (untracked files -- the change log, digests, research CSVs this job
# itself writes every week -- are expected and left alone; -uno hides them).
if [ -n "$(git status --porcelain -uno)" ]; then
  append_status "repo-sync" "failing" "the dedicated checkout has unexpected local changes to tracked files -- needs a manual look, not overwritten automatically"
  fail_hard "$JOB_REPO has unexpected tracked-file changes -- refusing to git reset --hard over them"
fi

git checkout -q main 2>/dev/null || git checkout -q -b main origin/main
git reset --hard origin/main >/dev/null
echo "repo synced to $(git rev-parse --short HEAD) (origin/main)"

# If the sync changed this very script, run the new copy instead of carrying on
# with the stale one bash already has open (see SELF_CKSUM at the top). Only
# when we ARE the dedicated checkout's copy -- a hand-run --dry-run from another
# checkout keeps running the script it was started with. The re-started run
# keeps the lock and the log; this run's status file is empty at this point
# (nothing has been recorded yet), so it is simply dropped.
SYNCED_SCRIPT="$JOB_REPO/scripts/weekly-scnm-job.sh"
if [ -z "${SCNM_JOB_REEXEC_LOG:-}" ] \
   && [ "$SELF_PATH" = "$(cd "$JOB_REPO/scripts" && pwd -P)/weekly-scnm-job.sh" ] \
   && [ "$(cksum < "$SYNCED_SCRIPT")" != "$SELF_CKSUM" ]; then
  echo "weekly-scnm-job.sh changed in this sync -- re-starting from the new copy"
  rm -f "$STATUS_FILE"
  trap - EXIT
  SCNM_JOB_REEXEC_LOG="$LOG" exec "$BASH" "$SYNCED_SCRIPT" "$@"
fi

echo "npm ci..."
if ! run_with_timeout 300 npm ci --silent; then
  append_status "repo-sync" "failing" "npm ci failed in the dedicated checkout (or took over 5 minutes)"
  fail_hard "npm ci failed in $JOB_REPO"
fi
append_status "repo-sync" "ok"

CHROME_OK=0
if curl -sf --max-time 5 http://127.0.0.1:9222/json/version >/dev/null 2>&1; then
  CHROME_OK=1
  append_status "chrome" "ok"
  echo "AI Chrome reachable on 127.0.0.1:9222"
else
  append_status "chrome" "failing" "AI Chrome is not reachable on 127.0.0.1:9222 -- it may be asleep, closed, or the Mac was off. TCDB (the card-show listing site this scrapes) blocks every other kind of access, so show discovery could not run this week."
  echo "AI Chrome NOT reachable -- discovery will be skipped this run"
fi

KEY_OK=0
if [ -f "$KEY_FILE" ]; then
  KEY_OK=1
  append_status "sheet-key" "ok"
else
  append_status "sheet-key" "failing" "The Google service-account key file was not found at $KEY_FILE -- the sheet-change engine step could not run against any sheet this week."
  echo "sheet key NOT found at $KEY_FILE -- engine step will be skipped this run"
fi

# ---------------------------------------------------------------------------
# Discovery: scripts/refresh-shows.py (only if Chrome is up)
# ---------------------------------------------------------------------------
PAYLOAD_CSV=""
if [ "$CHROME_OK" = "1" ]; then
  echo "running refresh-shows.py (hard timeout 20 min)..."
  DISCOVERY_LOG="$JOB_HOME/last-refresh-shows.log"
  if run_with_timeout 1200 python3 scripts/refresh-shows.py >"$DISCOVERY_LOG" 2>&1; then
    CANDIDATE="docs/research/${TODAY}-show-refresh-payload.csv"
    if [ -f "$CANDIDATE" ]; then
      PAYLOAD_CSV="$CANDIDATE"
      append_status "discovery" "ok"
      echo "discovery ok -- payload at $PAYLOAD_CSV"
    else
      append_status "discovery" "failing" "refresh-shows.py exited successfully but did not produce today's payload CSV ($CANDIDATE) -- see $DISCOVERY_LOG"
      echo "discovery produced no payload CSV -- see $DISCOVERY_LOG"
    fi
  else
    rc=$?
    if [ "$rc" -eq 124 ]; then
      append_status "discovery" "failing" "refresh-shows.py did not finish inside 20 minutes and was stopped -- TCDB may be slow, or Chrome may have too many open tabs (its own script warns above ~40). See $DISCOVERY_LOG."
    else
      append_status "discovery" "failing" "refresh-shows.py failed (exit $rc) -- see $DISCOVERY_LOG for the reason."
    fi
    echo "discovery failed (exit $rc) -- see $DISCOVERY_LOG"
    tail -n 20 "$DISCOVERY_LOG" || true
  fi
else
  echo "skipping discovery -- Chrome not reachable"
fi

# ---------------------------------------------------------------------------
# Convert NEW/CHANGED/REVIEW-IDENTITY/REVIEW-MULTIDAY rows to the engine's
# payload shape, plus this run's held-items file (rows that deliberately
# never become a sheet change -- see src/lib/refresh-shows-payload.ts).
# ---------------------------------------------------------------------------
CHANGES_JSON=""
HELD_JSON=""
if [ -n "$PAYLOAD_CSV" ]; then
  CANDIDATE_JSON="docs/research/${TODAY}-scnm-weekly-proposed-changes.json"
  CANDIDATE_HELD="docs/research/${TODAY}-scnm-weekly-held.json"
  echo "converting refresh-shows.py rows to a proposed-change payload..."
  if run_with_timeout 120 npx tsx scripts/refresh-shows-to-payload.ts "$PAYLOAD_CSV" \
       --out "$CANDIDATE_JSON" --held-out "$CANDIDATE_HELD" --source refresh-shows.py; then
    CHANGES_JSON="$CANDIDATE_JSON"
    HELD_JSON="$CANDIDATE_HELD"
    append_status "convert" "ok"
  else
    append_status "convert" "failing" "could not convert $PAYLOAD_CSV into a proposed-change payload -- see the run log ($LOG)"
    echo "conversion failed"
  fi
fi

# ---------------------------------------------------------------------------
# Sheet-change engine. Dry run targets the TEST COPY sheet; a real run
# targets the live sheet exactly per the agreed CLI contract. Mode stays
# review-all (the default, and the engine forces it on the live sheet until
# 2026-10-10 anyway -- see ~/jarvis-memory/decisions/2026/2026-09-23-scnm-q4-automation-calls.md),
# but new/changed/multiday-extended SHOWS from refresh-shows.py apply
# automatically regardless, per the 2026-09-26 decision
# (~/jarvis-memory/decisions/2026/2026-09-26-scnm-new-shows-auto-post.md):
# the engine's `show-autopost` risk class is switched on unconditionally for
# `--live`. Shop (Stores) changes are unaffected and still queue for review
# until the trial lock ends. `ENGINE_APPLIED` is counted from the engine's
# own change log (count_applied_since) so the publish step below knows whether
# the live sheet changed this run -- including a run that timed out or failed
# partway, which may have written rows before it stopped.
#
# Time limit: 10 minutes. The engine waits a full minute whenever Google's
# Sheets API says "too many requests" (RATE_LIMIT_WAIT_MS in
# src/lib/google-sheets-client.ts), so a normal week of ~140 changes takes
# about 2.5 minutes; the old 2-minute limit cut it off on 2026-11-29 and
# 2026-12-13.
# ---------------------------------------------------------------------------
ENGINE_APPLIED=0
ENGINE_TIMEOUT_SECS=600
if [ -n "$CHANGES_JSON" ]; then
  if [ "$KEY_OK" = "1" ]; then
    if [ "$DRY_RUN" = "1" ]; then
      echo "engine dry run against the TEST COPY sheet ($TEST_SHEET_ID)..."
      rc=0
      SCNM_SHEET_KEY_FILE="$KEY_FILE" run_with_timeout "$ENGINE_TIMEOUT_SECS" npx tsx scripts/sheet-change-engine.ts process "$CHANGES_JSON" --sheet-id "$TEST_SHEET_ID" || rc=$?
      if [ "$rc" -eq 0 ]; then
        append_status "engine" "ok" "dry run against the TEST COPY sheet, not the live one"
      elif [ "$rc" -eq 124 ]; then
        append_status "engine" "failing" "sheet-change-engine.ts did not finish inside 10 minutes against the TEST COPY sheet during a dry run and was stopped -- see the run log ($LOG)"
      else
        append_status "engine" "failing" "sheet-change-engine.ts failed (exit $rc) against the TEST COPY sheet during a dry run -- see the run log ($LOG)"
      fi
    else
      echo "engine LIVE run against the real sheet (review-all; show-autopost switched on for new/changed shows)..."
      LOG_START="$(change_log_lines)"
      rc=0
      SCNM_SHEET_KEY_FILE="$KEY_FILE" SCNM_ALLOW_LIVE_SHEET=1 run_with_timeout "$ENGINE_TIMEOUT_SECS" npx tsx scripts/sheet-change-engine.ts process "$CHANGES_JSON" --live || rc=$?
      ENGINE_APPLIED="$(count_applied_since "$LOG_START")"
      echo "engine exit $rc; $ENGINE_APPLIED change(s) recorded as applied in the change log this run"
      if [ "$rc" -eq 0 ]; then
        append_status "engine" "ok"
      elif [ "$rc" -eq 124 ]; then
        append_status "engine" "failing" "sheet-change-engine.ts did not finish inside 10 minutes and was stopped partway. It had already applied $ENGINE_APPLIED change(s) to the live sheet (counted from its change log; each is listed above with its undo command). Changes it had not reached were not processed this week. See the run log ($LOG)."
      else
        append_status "engine" "failing" "sheet-change-engine.ts failed (exit $rc) against the live sheet. It had applied $ENGINE_APPLIED change(s) before it stopped (counted from its change log; each is listed above with its undo command). See the run log ($LOG)."
      fi
    fi
  else
    echo "skipping the engine step -- no service-account key file"
  fi
else
  echo "skipping the engine step -- no new-show payload this run"
fi

# ---------------------------------------------------------------------------
# Production publish: a sheet change is picked up by the next daily 09:00 UTC
# build *if that build succeeds* (see CLAUDE.md §2); dispatching `gh workflow
# run site --ref main` requests a build today. Neither outcome is verified here,
# and the digest says so. Only worth doing after a REAL (non-dry-run) live
# engine run actually wrote something. `SCNM_MOCK_PUBLISH=1` skips the real
# `gh` call and records a mocked success instead, so this job's own logic can
# be exercised without touching GitHub Actions for real.
# ---------------------------------------------------------------------------
if [ "$DRY_RUN" = "0" ] && [ "$ENGINE_APPLIED" -gt 0 ] 2>/dev/null; then
  echo "$ENGINE_APPLIED change(s) applied to the live sheet -- triggering a production publish..."
  # Failure notes state the CAUSE only. The consequence ("already saved to the
  # sheet, a later daily build can publish it, not verified") is written once,
  # by buildDigest in src/lib/weekly-digest.ts -- when it lived here too the
  # digest said it twice.
  if [ "${SCNM_MOCK_PUBLISH:-0}" = "1" ]; then
    echo "SCNM_MOCK_PUBLISH=1 -- not really calling gh; recording a mocked publish success"
    append_status "publish" "ok" "mocked (SCNM_MOCK_PUBLISH=1) -- gh workflow run was not actually called this run"
  elif ! command -v gh >/dev/null 2>&1; then
    append_status "publish" "failing" "gh (the GitHub command-line tool) is not installed."
  elif ! gh auth status >/dev/null 2>&1; then
    append_status "publish" "failing" "gh isn't authenticated (sign in with \`gh auth login\`)."
  elif run_with_timeout 60 gh workflow run site --ref main; then
    append_status "publish" "ok"
    echo "production publish triggered (gh workflow run site --ref main)"
  else
    append_status "publish" "failing" "gh workflow run site --ref main failed -- see the run log ($LOG)."
  fi
else
  echo "no production publish needed this run (dry run, or nothing was applied to the live sheet)"
fi

# ---------------------------------------------------------------------------
# Click report: scripts/click-report.py reads the tap/click counts from
# Cloudflare through Wrangler (Cloudflare's command-line tool) and writes
# docs/research/click-events-report-<today>.csv, which weekly-digest.ts picks
# up. Read-only on Cloudflare's side; never touches the sheet. Before
# 2026-12-13 this job never ran it, so the digest's click section had nothing
# newer than the last hand run (2026-09-04).
# ---------------------------------------------------------------------------
echo "running click-report.py (hard timeout 10 min)..."
CLICK_LOG="$JOB_HOME/last-click-report.log"
rc=0
run_with_timeout 600 python3 scripts/click-report.py >"$CLICK_LOG" 2>&1 || rc=$?
if [ "$rc" -eq 0 ] && [ -f "docs/research/click-events-report-${TODAY}.csv" ]; then
  append_status "clicks" "ok"
  echo "click report ok"
elif [ "$rc" -eq 0 ]; then
  append_status "clicks" "failing" "click-report.py finished but did not write today's click file (docs/research/click-events-report-${TODAY}.csv) -- see $CLICK_LOG"
elif [ "$rc" -eq 124 ]; then
  append_status "clicks" "failing" "click-report.py did not finish inside 10 minutes and was stopped -- Cloudflare may be slow. See $CLICK_LOG."
elif grep -q 'wrangler login' "$CLICK_LOG" 2>/dev/null; then
  append_status "clicks" "failing" "Wrangler (Cloudflare's command-line tool) is signed out, so the click counts could not be read. Fix: run \`npx wrangler login\` in the repo's worker folder; the next weekly run picks the clicks up."
else
  append_status "clicks" "failing" "click-report.py failed (exit $rc) -- see $CLICK_LOG for the reason."
fi
if [ "$rc" -ne 0 ]; then
  echo "click report failed (exit $rc) -- see $CLICK_LOG"
  tail -n 20 "$CLICK_LOG" || true
fi

# ---------------------------------------------------------------------------
# Digest
# ---------------------------------------------------------------------------
mkdir -p docs/digests
cp "$STATUS_FILE" docs/digests/job-status.json
DIGEST_REL="docs/digests/${TODAY}-weekly-digest.md"
echo "building the weekly digest..."
DIGEST_HELD_ARGS=()
if [ -n "$HELD_JSON" ]; then
  DIGEST_HELD_ARGS=(--held "$HELD_JSON")
fi
if ! run_with_timeout 60 npx tsx scripts/weekly-digest.ts --log docs/change-log/sheet-changes.jsonl --out "$DIGEST_REL" "${DIGEST_HELD_ARGS[@]}"; then
  fail_hard "weekly-digest.ts itself failed to build -- see $LOG"
fi
DIGEST_ABS="$JOB_REPO/$DIGEST_REL"
echo "digest written to $DIGEST_ABS"

# ---------------------------------------------------------------------------
# Delivery: vault copy (copy of record) + best-effort email
# ---------------------------------------------------------------------------
mkdir -p "$VAULT_DIGEST_DIR"
VAULT_OUT="$VAULT_DIGEST_DIR/${TODAY}-scnm-weekly.md"
{
  echo "---"
  echo "date: $TODAY"
  echo "tags: [scnm, weekly-digest, automation]"
  echo "project: sportscardsnearme"
  echo "type: digest"
  echo "---"
  echo
  cat "$DIGEST_ABS"
} > "$VAULT_OUT"
echo "copied digest to vault: $VAULT_OUT"

echo "emailing digest to $NOTIFY_EMAIL..."
if run_with_timeout 60 python3 scripts/send-digest-email.py --to "$NOTIFY_EMAIL" \
     --subject "SCNM weekly digest — $TODAY" --body-file "$DIGEST_ABS"; then
  echo "email sent"
else
  EMAIL_NOTE="Email delivery failed this run (gws/Gmail) -- the digest is still saved in your vault at $VAULT_OUT. Check gws sign-in: \`gws gmail users messages list --params '{\"userId\":\"me\",\"maxResults\":1}'\`."
  echo "EMAIL FAILED: $EMAIL_NOTE"
  {
    echo
    echo "---"
    echo "_Note added by the weekly job: ${EMAIL_NOTE}_"
  } >> "$VAULT_OUT"
fi

echo "=== scnm-weekly-job done $(date) ==="
