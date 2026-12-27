// node --test emit.test.js
// emit.js reads the result object that `@kenwea/mcp check --json` and
// `check-tree --json` print on stdout. The fixtures are real @kenwea/mcp 0.8.2
// output from 2026-11-22: left-pad@1.3.0 (nothing runs, cached record),
// core-js@3.37.1 (a postinstall; with --fail-on install-scripts the CLI exits 1)
// and check-tree on a lockfile holding both. 0.8.2 added oddFields, oddRule and
// cachedRun beside the fields emit.js reads; these tests fail if a CLI release
// moves or renames one of those.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");

function emit(stdin, exitCode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kenwea-emit-"));
  const out = path.join(dir, "output");
  const sum = path.join(dir, "summary");
  const r = spawnSync(process.execPath, [path.join(__dirname, "emit.js")], {
    input: stdin,
    env: { ...process.env, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum, KENWEA_EXIT_CODE: String(exitCode) },
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  const outputs = {};
  for (const line of (fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "").split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) outputs[line.slice(0, i)] = line.slice(i + 1);
  }
  const summary = fs.existsSync(sum) ? fs.readFileSync(sum, "utf8") : "";
  fs.rmSync(dir, { recursive: true, force: true });
  return { outputs, summary };
}

test("0.8.2 check: a package that runs nothing gives every output from the signed payload", () => {
  const { outputs, summary } = emit(fixture("0.8.2-check-left-pad.json"), 0);
  assert.deepEqual(outputs, {
    verdict: "manual_review",
    level: "nothing_runs",
    "reason-code": "no_install_steps",
    "install-steps": "",
    reached: "",
    "load-reached": "",
    "decoy-credentials": "",
    sha256: "870c0fe1096223a58d4f8832d08a7e651ea2fcadb8e6877b2fdc26b662d481dd",
    checked: "true",
    signed: "true",
    "exit-code": "0",
  });
  assert.match(summary, /\*\*result:\*\* checked and verified; no gate tripped/);
  assert.match(summary, /\*\*verdict:\*\* `manual_review` \(`no_install_steps`\)/);
  assert.match(summary, /- at install: nothing runs/);
  assert.match(summary, /key `322a2536e0d5ec8e`/);
  assert.match(summary, /- on load \(imported once after install\): reached nothing/);
  assert.match(summary, /- decoy credentials: none opened or sent/);
  assert.match(summary, /not signed\)_/);
  assert.doesNotMatch(summary, /—/, "no em dash in the summary");
});

test("0.8.2 check: a tripped gate still reports the install step and what it reached", () => {
  const { outputs, summary } = emit(fixture("0.8.2-check-core-js.json"), 1);
  assert.equal(outputs.verdict, "approved");
  assert.equal(outputs.level, "quiet");
  assert.equal(outputs["reason-code"], "ran_ok");
  assert.equal(outputs["install-steps"], "postinstall");
  assert.equal(outputs.reached, "");
  assert.equal(outputs.sha256, "45e9158b49e8f0e7848394898c88ded1c999ac252563042a21465e45668038f6");
  assert.equal(outputs.signed, "true");
  assert.equal(outputs["exit-code"], "1");
  assert.match(summary, /a fail-on gate tripped/);
  assert.match(summary, /- at install: postinstall/);
});

test("0.8.2 check: a record that did not verify (exit 4) offers nothing from it", () => {
  const { outputs } = emit(fixture("0.8.2-check-left-pad.json"), 4);
  assert.equal(outputs.verdict, "");
  assert.equal(outputs["install-steps"], "");
  assert.equal(outputs.sha256, "");
  assert.equal(outputs.checked, "false");
  assert.equal(outputs.signed, "false");
  assert.equal(outputs["exit-code"], "4");
});

test("no result object (run.sh sends nothing with exit 3) gives empty outputs, not a crash", () => {
  const { outputs, summary } = emit("", 3);
  assert.equal(outputs.verdict, "");
  assert.equal(outputs.checked, "false");
  assert.equal(outputs["exit-code"], "3");
  assert.match(summary, /no answer/);
});

test("0.8.2 check-tree: the worst level, findings and pending come from the verified rows", () => {
  const { outputs, summary } = emit(fixture("0.8.2-check-tree.json"), 0);
  assert.deepEqual(outputs, { level: "quiet", findings: "0", pending: "0", checked: "true", signed: "true", "exit-code": "0" });
  assert.match(summary, /2 packages; 1 run nothing of their own at install/);
  assert.match(summary, /Checked through your direct dependencies/);
  assert.match(summary, /\| `core-js@3\.37\.1` \| `quiet` \| answered \|/);
});

// v2.5.4: the load. whose@0.0.1's import sent a decoy npm token (real 0.8.2
// output, 2026-11-23, load_sent_credentials, rejected) and npm-name@8.1.1's
// opened ~/.npmrc. With CLI 0.8.3 --fail-on network,credentials exits 1 on both.
test("a record whose load sent a decoy credential says so in the outputs and the summary", () => {
  const { outputs, summary } = emit(fixture("0.8.2-check-whose.json"), 1);
  assert.equal(outputs.verdict, "rejected");
  assert.equal(outputs.level, "sends_credentials");
  assert.equal(outputs["reason-code"], "load_sent_credentials");
  assert.equal(outputs["install-steps"], "");
  assert.equal(outputs.reached, "", "the install steps reached nothing");
  assert.match(outputs["load-reached"], /^registry\.npmjs\.org,PUT https:\/\/registry\.npmjs\.org\/about/);
  assert.equal(outputs["decoy-credentials"], "sent npm token in a request to registry.npmjs.org on load");
  assert.match(summary, /- on load \(imported once after install\): reached registry\.npmjs\.org, PUT/);
  assert.match(summary, /- decoy credentials: sent npm token in a request to registry\.npmjs\.org on load/);
  const read = emit(fixture("0.8.2-check-npm-name.json"), 0).outputs;
  assert.equal(read["load-reached"], "");
  assert.equal(read["decoy-credentials"], "read ~/.npmrc (npm token) on load");
});

// v2.5.4: requests a step sent to the stand-in network count as reached, and a
// cut load trace is said in the summary.
test("an install step's requests are in reached, and a cut load trace is said", () => {
  const j = JSON.parse(fixture("0.8.2-check-core-js.json"));
  const facts = JSON.parse(j.signedAttestation.payload);
  facts.observed = { ...facts.observed, requests: ["GET http://198.51.100.7/x (120 bytes sent)"] };
  facts.load = { ...facts.load, observed: { ...facts.load.observed, truncated: true } };
  j.signedAttestation.payload = JSON.stringify(facts);
  const { outputs, summary } = emit(JSON.stringify(j), 0);
  assert.equal(outputs.reached, "GET http://198.51.100.7/x (120 bytes sent)");
  assert.match(summary, /- on load \(imported once after install\): reached nothing \(trace cut, may be incomplete\)/);
  const plain = emit(fixture("0.8.2-check-core-js.json"), 0);
  assert.equal(plain.outputs.reached, "");
  assert.doesNotMatch(plain.summary, /trace cut/);
});

test("a tree's summary does not count an unclassified package as running nothing, and says what was left out", () => {
  const tree = { ...JSON.parse(fixture("0.8.2-check-tree.json")), packages: 5, runSomething: 1, unknown: 2, leftOut: [{ name: "inner", reason: "git" }, { name: "node", reason: "tool" }] };
  const { summary } = emit(JSON.stringify(tree), 3);
  assert.match(summary, /5 packages; 2 run nothing of their own at install/);
  assert.match(summary, /2 could not be classified/);
  assert.match(summary, /2 left out and not checked: 1 from git, 1 a tool such as Node\.js\./);
  assert.doesNotMatch(emit(fixture("0.8.2-check-tree.json"), 0).summary, /left out|classified/);
});
