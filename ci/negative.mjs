import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { requireSuccess } from "./release.mjs";
import { matchingPull, sameIntegration } from "./provenance.mjs";
import { verifyResults } from "./results.mjs";
import { verifyBranch } from "./rules.mjs";
import { validateLock, verifyPaths, verifyWorkflow, workflow } from "./verify.mjs";

test("only one of 78,125 combinations can release", () => {
  const values = ["success", "failure", "cancelled", "skipped", undefined];
  const jobs = ["safeguards", "linux", "browser", "accessibility", "extended"];
  let allowed = 0;
  for (let i = 0; i < values.length ** 7; i++) {
    const pick = j => values[Math.floor(i / values.length ** j) % values.length];
    const needs = Object.fromEntries(jobs.map((name, j) => [name, { result: pick(j) }]));
    needs.extended.outputs = { engines: pick(5), speech: pick(6) };
    try { requireSuccess(needs); } catch { continue; }
    allowed++;
    assert.equal(i, 0);
  }
  assert.equal(allowed, 1);
  assert.throws(() => requireSuccess({}));
});

test("a direct push, stale merge, modified tree or unrelated PR cannot count as delivery", () => {
  const base = "b".repeat(40), head = "a".repeat(40), sha = "d".repeat(40);
  const expected = { base, head, tree: "verified" };
  const actual = { parents: [base, head], tree: "verified" };
  sameIntegration(actual, expected);
  for (const change of [{ parents: [base] }, { parents: [head, base] }, { tree: "different" }]) {
    assert.throws(() => sameIntegration({ ...actual, ...change }, expected));
  }
  const repo = "owner/repo";
  const pr = { merged_at: "2026-01-01", base: { ref: "main", repo: { full_name: repo } },
    head: { sha: head }, merge_commit_sha: sha };
  assert.equal(matchingPull([pr], sha, repo, head), pr);
  for (const change of [{ merged_at: null }, { head: { sha: base } }, { merge_commit_sha: base },
    { base: { ...pr.base, ref: "feature" } }]) {
    assert.equal(matchingPull([{ ...pr, ...change }], sha, repo, head), undefined);
  }
  assert.equal(matchingPull([pr], sha, "other/repo", head), undefined);
});

const workflows = ["booking", "extended", "security"].map(workflow);
test("detects drift in live PR rules and untrusted check providers", () => {
  const checks = ["Release gate", "Linux regression", "Playwright", "Accessibility",
    "Extended / Firefox and WebKit", "Extended / Orca", "Safeguards", "Dependency review"]
    .map(name => ({ integration_id: 15368, context: "Omaha / " + name }));
  const rules = [{ type: "deletion" }, { type: "non_fast_forward" },
    { type: "pull_request", parameters: { required_review_thread_resolution: true, allowed_merge_methods: ["merge"] } },
    { type: "required_status_checks", parameters: { strict_required_status_checks_policy: true, required_status_checks: checks } }];
  verifyBranch(rules);
  for (const rule of rules) assert.throws(() => verifyBranch(rules.filter(r => r !== rule)));
  const required = rules.at(-1).parameters;
  for (const removed of checks) {
    required.required_status_checks = checks.filter(check => check !== removed);
    assert.throws(() => verifyBranch(rules));
  }
  required.required_status_checks = checks;
  checks[0].integration_id = null;
  assert.throws(() => verifyBranch(rules));
});
const mutations = {
  "path filtering": ([w]) => { w.on.pull_request = { paths: ["app/**"] }; },
  "privileged events": ([w]) => { w.on.pull_request_target = {}; },
  "unpinned action": ([w]) => { w.jobs.linux.steps[0].uses = "actions/checkout@main"; },
  "stored credentials": ([w]) => { w.jobs.browser.steps[0].with["persist-credentials"] = true; },
  "permissive job": ([w]) => { w.jobs.accessibility["continue-on-error"] = true; },
  "disabled browser tests": ([w]) => { w.jobs.browser.steps.find(s => s.run === "npm run test:booking").if = "false"; },
  "missing prerequisites": ([w]) => { w.jobs.release.needs.pop(); },
  "missing always condition": ([w]) => { delete w.jobs.release.if; },
  "forged output": ([, e]) => { e.jobs.engines.outputs.checked = "success"; },
  "replaced test": ([, e]) => { e.jobs.speech.steps.find(s => s.id === "check").run = "echo ok"; },
  "stale smoke test": ([w]) => { delete w.jobs.production.steps.at(-1).env.EXPECTED_REVISION; },
  "excessive permissions": ([, , s]) => { s.jobs.codeql.permissions.contents = "write"; },
  "disabled dependency review": ([, , s]) => { s.jobs.dependencies.if = "false"; },
  "non-blocking high advisories": ([, , s]) => { s.jobs.dependencies.steps.at(-1).with["fail-on-severity"] = "critical"; },
  "missing parent history": ([w]) => { w.jobs.safeguards.steps[0].with["fetch-depth"] = 1; },
  "wrong revision": ([w]) => { w.jobs.browser.steps[0].with.ref = "main"; },
  "wrong repository": ([, e]) => { e.jobs.speech.steps[0].with.repository = "example/other"; },
  "wrong checkout directory": ([w]) => { w.jobs.linux.steps[0].with.path = "other"; },
  "second checkout": ([w]) => { w.jobs.linux.steps.push(w.jobs.linux.steps[0]); },
  "conditional checkout": ([w]) => { w.jobs.linux.steps[0].if = false; },
  "boolean skip": ([w]) => { w.jobs.accessibility.if = false; },
  "disabled vulnerability checks": ([, , s]) => { s.jobs.dependencies.steps.at(-1).with["vulnerability-check"] = false; },
  "dependency exception": ([, , s]) => { s.jobs.dependencies.steps.at(-1).with["allow-ghsas"] = "any"; },
  "runtime-only review": ([, , s]) => { delete s.jobs.dependencies.steps.at(-1).with["fail-on-scopes"]; },
  "warning-only review": ([, , s]) => { s.jobs.dependencies.steps.at(-1).with["warn-only"] = true; },
  "removed runtime pin": ([w]) => { w.jobs.linux.steps.splice(1, 1); },
  "removed timezone checks": ([w]) => { w.jobs.safeguards.steps.pop(); },
  "removed actionlint": ([w]) => { w.jobs.safeguards.steps = w.jobs.safeguards.steps.filter(s => !s.run?.includes("actionlint")); },
};
for (const [name, change] of Object.entries(mutations)) {
  test("rejects " + name, () => {
    const copy = structuredClone(workflows);
    change(copy);
    assert.throws(() => verifyWorkflow(...copy));
  });
}

test("rejects skipped, absent, duplicated and uncounted tests", () => {
  const file = "example.test.ts";
  const entry = { name: resolve(file), assertionResults: [{ fullName: "one", status: "passed" }], status: "passed" };
  const good = { numTotalTests: 1, numPassedTests: 1, testResults: [entry], success: true,
    numPendingTests: 0, numTodoTests: 0, numFailedTests: 0, numFailedTestSuites: 0, numPendingTestSuites: 0 };
  const check = changes => verifyResults({ ...good, ...changes }, { [file]: 1 });
  check({});
  for (const change of [{ numPendingTests: 1 }, { numTodoTests: 1 }, { numTotalTests: 2 }, { testResults: [] },
    { testResults: [entry, entry] }, { testResults: [{ ...entry, assertionResults: [{ status: "pending" }] }] }]) {
    assert.throws(() => check(change));
  }
  assert.throws(() => verifyResults(good, { [file]: 2 }));
});

test("rejects private state and unexpected dependency sources", () => {
  verifyPaths(["lib/availability.ts"]);
  for (const file of [".vercel/project.json", "public/.env.production", ".agnostic-loop/log", "test.pem"]) {
    assert.throws(() => verifyPaths([file]));
  }
  const pkg = { resolved: "https://registry.npmjs.org/test/-/test-1.0.0.tgz", integrity: "sha512-" + "a".repeat(86) + "==" };
  const check = changes => validateLock({ lockfileVersion: 3, packages: { test: { ...pkg, ...changes } } });
  check({});
  assert.throws(() => check({ resolved: "https://example.invalid/test.tgz" }));
  assert.throws(() => check({ integrity: "" }));
});

test("only accept named bundled children covered by the verified parent archive", () => {
  const parent = { resolved: "https://registry.npmjs.org/example/-/example-1.0.0.tgz",
    integrity: "sha512-" + "b".repeat(86) + "==", bundleDependencies: ["@example/child"] };
  const child = { version: "1.0.0", inBundle: true };
  const verify = (upper, lower) => validateLock({ lockfileVersion: 3, packages: {
    "node_modules/example": upper, "node_modules/example/node_modules/@example/child": lower,
  } });
  verify(parent, child);
  for (const change of [{ bundleDependencies: [] }, { integrity: "" }, { inBundle: true }]) {
    assert.throws(() => verify({ ...parent, ...change }, child));
  }
  for (const change of [{ link: true }, { inBundle: false }, { resolved: "file:other" }]) {
    assert.throws(() => verify(parent, { ...child, ...change }));
  }
  assert.throws(() => validateLock({ lockfileVersion: 3, packages: { "node_modules/example": child } }));
});
