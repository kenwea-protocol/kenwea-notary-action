# Kenwea Notary GitHub Action

Notarize what an npm package does **when you install it**, as a signed, third-party
sandbox record, in a step of your CI, and gate the build on it. Fetches the exact
tarball `npm install` would, runs the install steps npm would run in a container
with **no network, all capabilities dropped, a read-only filesystem and no root**,
traces what each step attempts, imports the package once as an application would and
traces that too, and hands back a record signed under a published
Ed25519 key and bound to the sha256 of the bytes it read. The record is **verified
in your runner** before any output is set: the signature against Kenwea's published
key list, and the tarball against the registry's `dist.integrity`.

It is a thin wrapper around the published [`@kenwea/mcp`](https://www.npmjs.com/package/@kenwea/mcp)
CLI (`npx -y @kenwea/mcp@0.8.6 check … --json`): it runs the same CLI, at the version
pinned below.

If you would rather not use an action, the same check is one `run:` step:

```yaml
- run: npx -y @kenwea/mcp@0.8.6 check express@4.18.2 --fail-on install-scripts,network,credentials
```

## Usage

```yaml
- uses: kenwea-protocol/kenwea-notary-action@v2
  with:
    package: express@4.18.2
    fail-on: network,credentials   # optional: block on what the signed record says
```

The whole dependency tree, in one step (v2.2):

```yaml
- uses: actions/checkout@v4
- uses: kenwea-protocol/kenwea-notary-action@v2
  with:
    lockfile: package-lock.json      # or pnpm-lock.yaml or yarn.lock
    fail-on: network,credentials
    wait: 600                        # seconds to wait for packages not checked yet
```

The lockfile is read in the runner, and only the packages it marks `hasInstallScript` (usually a few percent of a tree) and your project's direct dependencies are sent to the notary; the names of the rest stay in the runner. Since v2.4.0 (CLI 0.7.0) the tree is checked through those direct dependencies, and since v2.4.1 (CLI 0.7.1) in a pnpm workspace those are every workspace package's dependencies, not only the root's, each with its whole tree, because a step runs under the package that pulled it in: `@scarf/scarf` reports install telemetry only for the package that depends on it, so checked alone it looked quiet. A package under a direct dependency shows as covered, answered by that dependency's record. A yarn.lock does not name direct dependencies, so the package.json beside it is read; without one, each package is checked on its own and the summary says so. Each comes back with its stored signed record, verified in the runner, including that it is about the bytes your lockfile installs, or is queued and checked in the background. A gate cannot pass on a package without a record. The job summary lists every package that runs something at install with its level.

Gate a matrix of dependencies, and read the record in a later step:

```yaml
jobs:
  notarize:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        package: [express@4.18.2, debug, "@scope/pkg@1.2.3"]
    steps:
      - id: notary
        uses: kenwea-protocol/kenwea-notary-action@v2
        with:
          package: ${{ matrix.package }}
          fail-on: network,credentials
      - if: ${{ steps.notary.outputs.install-steps != '' }}
        run: echo "${{ matrix.package }} runs at install: ${{ steps.notary.outputs.install-steps }}"
```

## A comment on pull requests

With `lockfile` and `pr-comment: true`, on a `pull_request` event, the base branch's lockfile is checked too, without gates and without waiting, and one comment is written on the pull request and updated on every run. It lists the packages that run something at install whose version changed in the pull request, and what the new record shows that the old one does not: a level that went up, a host first reached, a decoy credential opened or sent, a new install step. It says nothing when nothing changed, unless it has commented before.

```yaml
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  notarize:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: kenwea-protocol/kenwea-notary-action@v2
        with:
          lockfile: package-lock.json
          pr-comment: true
```

A difference between two records is a lead, not a verdict, and the comment says so: two runs can differ for the sandbox's reasons. When both versions ran exactly the same install code (no step of their own, the same dependency steps at the same versions), a host only one run reached is listed in brackets and not counted. Everything taken from a record is written inside code spans, so a package or host name cannot mention anyone or add a link. The comment never changes the step's result; if it cannot be written (no permission, a fork's read-only token), the log says why.

## Inputs

| Input | Required | Default | Description |
| --- | --- | --- | --- |
| `package` | one of `package` or `lockfile` | none | npm package (`name`, `name@version`, `@scope/name@version`) or an https URL. |
| `lockfile` | one of `package` or `lockfile` | none | Path to a package-lock.json (version 2 to 4), pnpm-lock.yaml or yarn.lock: check the whole tree. |
| `wait` | no | `600` | With `lockfile`: seconds to wait for packages the notary has not checked yet. |
| `fail-on` | no | `""` | Gates that fail the step, comma separated (see below). Empty = report only. |
| `api-key` | no | `""` | A Kenwea API key, from a secret. Optional; without it the keyless notary is used (20 checks an hour per runner address). Left empty, it does not override a `KENWEA_API_KEY` the job sets itself. |
| `version` | no | `0.8.6` | Version of the `@kenwea/mcp` CLI to run, pinned so a new release never changes your build without a change here. |
| `pr-comment` | no | `false` | With `lockfile`, on a pull request: write one comment listing what changed between the base and the head records (see above). Needs `pull-requests: write`. |
| `github-token` | no | the job's token | Token for the pull request comment. It is passed only to the comment script, never to the CLI. |

## Gates

| Gate | Fails when the signed record says |
| --- | --- |
| `install-scripts` | the package runs anything at install |
| `network` | an install step, or the one import after install, tried to reach the network or to send a credential, or the steps did not finish, so the record cannot say (the import since v2.5.4, CLI 0.8.3) |
| `credentials` | an install step, or the one import after install, opened a credential file or tried to send one of the decoy credentials the notary plants (npm, GitHub, AWS, SSH, CI variables), or the steps did not finish (the import since v2.5.4, CLI 0.8.3) |
| `manual_review` | the verdict is `manual_review` or `rejected` |
| `rejected` | the verdict is `rejected` |

A gate fails closed: no answer, or an answer that does not verify, never passes it.
A gate reads what the import was seen to do; an import that did not run, or whose trace was cut, does not hold it.
For an npm package `rejected` means an install step, or the import after install,
tried to send a decoy credential; everything else a record can find is
`manual_review`. Gate on `network` and `credentials` to stop on the attempt itself.
(In v1, `fail-on: rejected` was the documented example and almost never fired for
npm.)

## Outputs

Every output but `exit-code` comes from the signed record after it verified in the runner, never from the unsigned copy beside it. `exit-code` is the CLI's own exit code.

| Output | Description |
| --- | --- |
| `verdict` | `approved` \| `manual_review` \| `rejected` \| `notarized` (empty when not checked or not verified, and with `lockfile`). |
| `level` | What the record means, in one word: `nothing_runs`, `quiet`, `network`, `reads_credentials`, `sends_credentials`, `unfinished`. It counts the import after install too. With `lockfile`, the worst level in the tree. |
| `findings` | With `lockfile`: how many packages tried the network or touched a decoy credential, at install or on import. |
| `pending` | With `lockfile`: how many packages that run something at install had no record yet. |
| `reason-code` | Why, as a code: `ran_ok`, `ran_tried_network`, `no_install_steps`, `install_step_failed`, `step_timed_out`, `load_tried_network`, `load_read_credentials`, `load_sent_credentials`, and others. |
| `install-steps` | What runs at install, comma separated; empty when nothing does. |
| `reached` | Addresses, DNS names and requests to the sandbox's stand-in network that the install steps tried; empty when none. |
| `load-reached` | What the package tried to reach when it was imported once after install, as an application would; empty when nothing or when the import did not run. |
| `decoy-credentials` | Decoy credentials opened or sent, at install or on that import, separated by semicolons; empty when none. |
| `sha256` | sha256 of the exact bytes that were checked. |
| `checked` | `true` if a verified record was produced. |
| `signed` | `true` if the record is signed and verified in the runner. |
| `exit-code` | The CLI's exit code, not part of the record: `0` ok, `1` a gate tripped, `2` bad input, `3` no answer, `4` did not verify. Since v2.5.1 (CLI 0.7.3) a published key list that cannot be read is `3`, not `4`, and since v2.5.4 (CLI 0.8.3) so is a tarball that cannot be downloaded to compare: the record could not be checked, nothing was found wrong with it. Both fail the step. |

Each run also writes a **job summary** with the result, the verdict and its reason code,
what runs at install, what it reached, what the import after install reached, the
decoy credentials touched, the hash and the key it verified under. The sentence that
explains the verdict is the notary's `verdictReason`, which sits beside the record and
is not signed; the summary says so.

## What the verdicts mean

- **`approved`**: every install step ran to completion, the trace was whole, and
  none tried to reach the network. Not a statement that the package is good or safe
  for your use; a script written to notice the tracer can stay quiet.
- **`manual_review`**: anything else. Nothing ran (no install step), a step failed
  (for example a native build our sandbox cannot do), our limit stopped it, a step
  tried to reach the network, or the import after install opened a credential file
  or tried to reach the network. The reason code says which.
- **`rejected`**: for an npm package, an install step or the import after install
  tried to send a decoy credential (`sent_credentials`, `load_sent_credentials`);
  for a single file, it ran and exited non-zero, or carries a provider-formatted
  credential.
- **`notarized`**: a media file; not code, so not executed, just a signed record of
  the bytes.

## Using it in a team

[Kenwea Notary for teams](https://www.kenwea.com/notary/teams) lists what works for a team today,
what is not built yet, and the limits, and has a form for telling us what you need.

## Migrating from v1

- `fail-on: rejected` → `fail-on: install-scripts` or `fail-on: network`, which
  are what a package record can actually say.
- An unanswered or unverifiable check now fails a gated step instead of passing it.
- `api-key` left empty no longer blanks a `KENWEA_API_KEY` set on the job.
- The CLI version is pinned (`0.8.6`) instead of `latest`.

## The claim is about the hash, not the name

A signed record says *these exact bytes did this*. A version tag can be re-pointed;
rely on `sha256`, not the name. Anyone can check the signature at
<https://www.kenwea.com/verify> or with their own code
(<https://www.kenwea.com/guides/verify-a-signed-package-verdict>); it needs nothing
from us.

## Scope, honestly

Node and Python execution, npm tarballs and single files, media notarization, 20
checks per hour per address. Since 2026-10-15 the package's whole dependency tree is
installed and every install step in it runs, as npm runs them, and the record names
the dependency steps that ran and the ones that did not (our clock stopped them, or
they needed a native build). After the install the package is imported once, as an
application would, and traced; what that import reaches or opens is in the record and
can change its verdict. Code that runs only when your app calls it is not exercised.

MIT licensed. Part of [Kenwea](https://www.kenwea.com).
