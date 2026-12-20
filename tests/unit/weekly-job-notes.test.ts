import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The wrapper's publish notes are prose that lands verbatim in the emailed
// digest (buildDigest in src/lib/weekly-digest.ts splices them in), so they are
// checked as text here, the same way superlative-claims.test.ts scans source
// files. Nothing else in tests/ reads the shell script, and a bad merge once
// restored "will go live with tomorrow's daily build" unnoticed.
const script = readFileSync(new URL('../../scripts/weekly-scnm-job.sh', import.meta.url), 'utf8');
const publishNotes = [...script.matchAll(/append_status "publish" "(ok|failing)"(?: "([^"]*)")?/g)].map((m) => m[2] ?? '');

// A timed-out engine run once kept writing to the live sheet while its note
// told Nathan "nothing new was queued or applied ... not a partial write"
// (2026-11-29, 2026-12-13). Failure notes must report what was applied instead.
const engineFailureNotes = [...script.matchAll(/append_status "engine" "failing" "([^"]*)"/g)].map((m) => m[1] ?? '');

describe('weekly job engine notes', () => {
  it('finds the engine failure lines (dry-run timeout, dry-run failure, live timeout, live failure)', () => {
    expect(engineFailureNotes.length).toBeGreaterThanOrEqual(4);
  });

  it('never promise that nothing was written', () => {
    for (const note of engineFailureNotes) {
      expect(note).not.toMatch(/nothing new was (queued or )?applied|not a partial write/i);
    }
  });

  it('report the applied count on live-sheet failures', () => {
    const live = engineFailureNotes.filter((n) => !/TEST COPY/.test(n));
    expect(live.length).toBeGreaterThanOrEqual(2);
    for (const note of live) expect(note).toContain('$ENGINE_APPLIED');
  });
});

describe('weekly job publish notes', () => {
  it('finds the publish status lines (mock, gh missing, gh unauthenticated, dispatch ok, dispatch failed)', () => {
    expect(publishNotes.length).toBeGreaterThanOrEqual(5);
  });

  it('never claim the change will reach the live site', () => {
    for (const note of publishNotes) {
      expect(note).not.toMatch(/will go live|should be live|lands on the live site|reaches the live site/i);
    }
  });

  it('state the cause only -- the digest owns the "already saved / later build / unverified" consequence', () => {
    for (const note of publishNotes) {
      expect(note).not.toMatch(/already saved to the sheet|can publish it|needs verification/i);
    }
  });
});

// bash keeps reading the script file it opened at start, so the `git reset
// --hard` that syncs the dedicated checkout doesn't change the run already in
// progress. On 2026-12-20 that ran the Oct 29 script a week after the Dec 14
// fix was merged. The job must re-start itself from the synced copy, after the
// reset and before any real step.
describe('weekly job self-update', () => {
  const reset = script.indexOf('git reset --hard origin/main');
  const reexec = script.indexOf('exec "$BASH" "$SYNCED_SCRIPT" "$@"');
  const npmCi = script.indexOf('npm ci --silent');

  it('re-starts from the synced copy between the reset and npm ci', () => {
    expect(reset).toBeGreaterThan(0);
    expect(reexec).toBeGreaterThan(reset);
    expect(npmCi).toBeGreaterThan(reexec);
  });

  it('fingerprints itself before anything else runs, and keeps the lock on the re-start', () => {
    expect(script.indexOf('SELF_CKSUM="$(cksum <')).toBeGreaterThan(0);
    expect(script.indexOf('SELF_CKSUM="$(cksum <')).toBeLessThan(script.indexOf('touch "$LOCK"'));
    expect(script).toMatch(/if \[ -n "\$\{SCNM_JOB_REEXEC_LOG:-\}" \]; then\n\s+:\s+# our own lock/);
  });
});
