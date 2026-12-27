# Changelog

## v2.5.5

The Action now runs `@kenwea/mcp` 0.8.6 by default instead of 0.8.3. A step with `fail-on: network` or `fail-on: credentials` can fail where it passed before: both gates now fail on every check that did not finish.

Two exit codes that came with 0.8.5 are new here as well. An answer whose unsigned facts contradict the signed ones exits 4, and so does a version that a PyPI specifier does not allow. A check that fails in an unexpected way exits 3 instead of 1, so 1 means only that a gate tripped.

With `lockfile`:

- The lockfile is read completely or refused. A refusal gives the reason in the log and exits 3 here, because the CLI prints no result.
- pnpm-lock.yaml in lockfileVersion 13.0 is read.
- With `fail-on`, the step also fails when the notary's answer has no row for a package it was asked about, or when an entry that is not from the npm registry runs something at install.
- The summary says how many entries of the lockfile were left out and why, and counts the packages the npm registry could not classify.

With `package` and an https address of a Python wheel, `network` and `credentials` fail when the import did not finish under a whole trace, and `install-scripts` passes when every dependency came as a wheel.

The outputs keep their names and meaning. To keep 0.8.3, set `version: "0.8.3"`.

## v2.5.4 (2026-12-02)

The `network` and `credentials` gates now also cover what a package does when it is imported once after its install. Since 2026-10-15 the notary imports every package once, as an application would, and what that import reaches or opens is in the signed record and can set its verdict (`load_sent_credentials`, which is `rejected`, `load_read_credentials` and `load_tried_network`). The CLI's gates read only the install steps, so a package whose import tried to send a decoy credential passed `fail-on: network,credentials` when a quiet install step ran. This comes from `@kenwea/mcp` 0.8.3, which the Action now runs by default instead of 0.7.3.

Two new outputs say what the import did: `load-reached` (what it tried to reach) and `decoy-credentials` (decoy credentials opened or sent, at install or on import). The job summary has a line for each, says when the import's trace was cut, and marks the sentence that explains the verdict as the notary's, beside the record and not signed. `level` and, with `lockfile`, `findings` already counted the import, since the record's level does.

`reached` and the `network` gate also count what an install step sent to the stand-in network inside the sandbox, as the notary does when it decides that a step reached out.

With 0.8.3 a tarball that cannot be downloaded to compare with the record is exit code 3 (no answer) instead of 4 (did not verify). Both fail a gated step. A tarball that was read and does not match is still 4, and so is one larger than the 32 MiB the notary reads.

Other changes between 0.7.3 and 0.8.3 do not affect the Action: the CLI's own `look at`, `record` and `cached` lines are not read here, and the `--json` fields the outputs come from are unchanged. `emit.test.js` runs `emit.js` on real `--json` output in `fixtures/`, so a CLI release that moves one of those fields fails a test.

The README is corrected where it was wrong: a package can be `rejected`; `lockfile` accepts pnpm-lock.yaml and yarn.lock too; the outputs table lists `level`, `findings` and `pending`; `exit-code` is the CLI's, not the record's; and the scope section says the package is imported once after install, while code that runs only when your app calls it is not exercised.

To keep 0.7.3, set `version: "0.7.3"`.

## v2.5.3 (2026-10-31)

Text only, for the Marketplace page. The description has no apostrophes, which the Marketplace showed as spaces. The README no longer says dependencies are not installed: since 2026-10-15 the whole tree is installed and every install step in it runs. It also drops a note meant for the development copy. Nothing about what the Action does changes.

## v2.5.2 (2026-10-31)

The Action's description is shorter, so it fits the GitHub Marketplace's 125 character limit. Nothing about what the Action does changes.

## v2.5.1 (2026-10-31)

The Action now runs `@kenwea/mcp` 0.7.3 by default instead of 0.7.2.

When the notary accepts a connection and never answers, the check now gives up within about 15 seconds instead of about two and a half minutes, and the step fails with exit code 3 as before.

When the notary answers but Kenwea's published key list cannot be read, the step now exits 3 ("no answer") instead of 4 ("did not verify"), and the summary says the key list could not be read. Nothing was found wrong with the record in that case; it could not be checked. Both codes fail the step, and a gate still cannot pass on either. A record that does not verify against a key list that was read is still exit 4.

Nothing else changes. To keep 0.7.2, set `version: "0.7.2"`.

## Earlier versions

v1.0.0 to v2.5.0 are described in the commit message of each tag.
