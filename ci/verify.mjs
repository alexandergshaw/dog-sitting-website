import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import yaml from "js-yaml";

const read = file => readFileSync(file, "utf8");
const json = file => JSON.parse(read(file));
const requiredRuns = {
  safeguards: ["npm run ci:check"],
  linux: ["npm run backlog:check-generated", "npm run lint -- --max-warnings=0",
    "npm run typecheck", "npm run build",
    "npm test -- --reporter=default --reporter=json --outputFile.json=coverage/vitest.json", "npm run ci:vitest"],
  browser: ["npm run build", "npm run test:booking"],
  accessibility: ["npm run build", "npm run test:accessibility"],
  engines: ["npm run build", "npm run test:browsers"],
  speech: ["npm run build", "npm run test:orca"],
  production: ["npm run test:smoke"],
};

export function validateLock(lock) {
  assert.equal(lock.lockfileVersion, 3);
  for (const [name, pkg] of Object.entries(lock.packages)) {
    if (!name) continue;
    // npm records bundled children without a second download. Their bytes
    // belong to the parent tarball, which must pass the registry and hash
    // checks below. A standalone package cannot exempt itself via inBundle.
    if (pkg.inBundle === true) {
      const split = name.lastIndexOf("/node_modules/");
      const parent = lock.packages[name.slice(0, split)];
      const child = name.slice(split + "/node_modules/".length);
      assert(split > 0 && parent?.inBundle !== true && Array.isArray(parent?.bundleDependencies) &&
        parent.bundleDependencies.includes(child) && !("resolved" in pkg) && !("integrity" in pkg) &&
        !pkg.link, "Unverified bundled dependency: " + name);
      continue;
    }
    assert(typeof pkg.resolved === "string" && !pkg.link, "Unresolved or linked dependency: " + name);
    const url = new URL(pkg.resolved);
    assert(url.origin === "https://registry.npmjs.org" && !url.username && !url.password &&
      !url.hash && !url.search && url.pathname.endsWith(".tgz"), "Unexpected package source: " + name);
    assert.match(pkg.integrity, /^sha512-[\w+/]{86}==$/, "Missing SHA-512 integrity: " + name);
  }
}

export function workflow(file) {
  // JSON schema keeps the Actions trigger "on" a string and rejects duplicate keys.
  return yaml.load(read(".github/workflows/" + file + ".yml"), { schema: yaml.JSON_SCHEMA });
}

export function verifyWorkflow(primary, extended, security) {
  for (const file of [primary, extended, security]) {
    assert.deepEqual(file.permissions, { contents: "read" });
    assert(!("pull_request_target" in file.on));
    for (const [id, job] of Object.entries(file.jobs)) {
      assert(!("continue-on-error" in job), id);
      if (job.uses) {
        assert.equal(job.uses, "./.github/workflows/extended.yml");
        assert(!job.secrets);
        continue;
      }
      assert.equal(job["runs-on"], "ubuntu-24.04");
      assert(job["timeout-minutes"] > 0 && job["timeout-minutes"] <= 30);
      // A green test of main, another repository, or another checkout path
      // does not verify the PR. Use the event revision in every job.
      const checkouts = job.steps.filter(step => step.uses?.startsWith("actions/checkout@"));
      assert.equal(checkouts.length, 1);
      const checkout = checkouts[0];
      assert.equal(checkout, job.steps[0]);
      assert.deepEqual(Object.keys(checkout).sort(), ["uses", "with"]);
      const expected = { "persist-credentials": false };
      if (id === "safeguards") expected["fetch-depth"] = 2;
      assert.deepEqual(checkout.with, expected, "Checkout must use the event revision: " + id);
      if (id !== "dependencies" && id !== "codeql") {
        assert(job.steps[1]?.uses?.startsWith("actions/setup-node@"), "Missing pinned setup-node: " + id);
      }
      for (const [permission, scope] of Object.entries(job.permissions ?? {})) {
        assert(scope === "read" || (file === security && id === "codeql" &&
          permission === "security-events" && scope === "write"), id + ": excessive permissions");
      }
      for (const step of job.steps) {
        assert(!("continue-on-error" in step));
        if (step.uses) {
          assert.match(step.uses, /^(actions\/(checkout|setup-node|upload-artifact|dependency-review-action)|github\/codeql-action\/(init|analyze))@[a-f0-9]{40}$/);
          if (step.uses.startsWith("actions/setup-node@")) {
            assert.equal(step.with["node-version-file"], ".node-version");
            assert(!("node-version" in step.with) && !("if" in step));
          }
        }
        if (step.run) assert.doesNotMatch(step.run, /--(update-snapshots|ignore-snapshots|passWithNoTests|pass-with-no-tests)|\$\{\{/);
      }
    }
  }
  assert.deepEqual(primary.on, { push: null, pull_request: null, workflow_dispatch: null });
  assert.equal(security.on.pull_request, null);
  const review = security.jobs.dependencies;
  assert.equal(review.if, "github.event_name == 'pull_request'");
  const dependencyCheck = review.steps.find(step => step.uses?.startsWith("actions/dependency-review-action@"));
  assert.deepEqual(Object.keys(dependencyCheck).sort(), ["uses", "with"]);
  assert.deepEqual(dependencyCheck.with, {
    "fail-on-severity": "high", "fail-on-scopes": "runtime, development, unknown", "comment-summary-in-pr": "never",
  });
  assert("workflow_call" in extended.on && extended.on.schedule.length > 0);
  assert.equal(primary.jobs.extended.uses, "./.github/workflows/extended.yml");
  assert(!("if" in primary.jobs.extended));
  for (const file of [primary, extended]) {
    assert.equal(file.env.TZ, "UTC");
    assert.equal(file.env.LC_ALL, "C.UTF-8");
  }
  for (const [id, commands] of Object.entries(requiredRuns)) {
    const job = (["engines", "speech"].includes(id) ? extended : primary).jobs[id];
    if (id !== "production") assert(!("if" in job), id + " cannot be conditional");
    const runs = job.steps.filter(step => step.run && !("if" in step)).map(step => step.run);
    let previous = -1;
    if (id === "safeguards") {
      assert.equal(runs[0], "node ci/provenance.mjs");
      assert(runs.some(run => run.includes("sha256sum --check") && run.includes('"$RUNNER_TEMP/actionlint"')));
      assert(runs.some(run => run.includes("Pacific/Kiritimati America/Los_Angeles") &&
        run.includes('TZ="$zone" npm run test:paths --') && run.includes("lib/saved-booking-details.test.ts")));
      previous = 0;
    }
    for (const cmd of ["npm ci --ignore-scripts --no-audit --no-fund", ...commands]) {
      const index = runs.indexOf(cmd);
      assert(index > previous, "Missing or out of order: " + cmd);
      previous = index;
    }
  }
  const { release, production } = primary.jobs;
  assert.deepEqual(release.needs, ["safeguards", "linux", "browser", "accessibility", "extended"]);
  assert.equal(release.if, "${{ always() }}");
  const gate = release.steps.at(-1);
  assert(!("if" in gate));
  assert.equal(gate.env.RESULTS, "${{ toJSON(needs) }}");
  assert.equal(gate.run, "node ci/release.mjs");
  for (const id of ["engines", "speech"]) {
    assert.equal(extended.on.workflow_call.outputs[id].value, "${{ jobs." + id + ".outputs.checked }}");
    assert.equal(extended.jobs[id].outputs.checked, "${{ steps.check.outcome }}");
    assert.equal(extended.jobs[id].steps.find(step => step.id === "check")?.run, requiredRuns[id].at(-1));
  }
  assert.equal(production.needs, "release");
  assert.equal(production.if, "github.event_name == 'push' && github.ref == 'refs/heads/main'");
  assert.equal(production.steps.at(-1).env.EXPECTED_REVISION, "${{ github.sha }}");
}

export function verifyPaths(files) {
  for (const name of files) {
    assert(!/(^|\/)(\.env($|\.)|\.vercel\/|\.agnostic-loop\/|\.npmrc$|id_rsa$)|\.(pem|key|pfx|p12)$/i.test(name),
      "Unexpected credential or private state path: " + name);
  }
}

if (import.meta.main) {
  assert.match(read(".node-version").trim(), /^24\.\d+\.\d+$/);
  validateLock(json("package-lock.json"));
  const { scripts } = json("package.json");
  const commands = {
    lint: "eslint", build: "next build", typecheck: "next typegen && tsc --noEmit --incremental false",
    test: "vitest run", "ci:vitest": "node ci/results.mjs",
    "ci:check": "node ci/verify.mjs && node --test ci/negative.mjs",
    "test:booking": "playwright test --project=booking --project=visual",
    "test:accessibility": "playwright test --project=accessibility",
    "test:browsers": "playwright test --project=firefox --project=webkit",
    "test:orca": "bash e2e/orca.sh", "test:smoke": "playwright test --config=e2e/live.config.ts",
  };
  for (const [key, command] of Object.entries(commands)) assert.equal(scripts[key], command, key);
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  verifyPaths(files);
  const floors = json("ci/required-tests.json");
  for (const [file, count] of Object.entries(floors)) {
    assert(files.includes(file) && Number.isInteger(count) && count > 0, "Invalid test inventory: " + file);
  }
  for (const file of files.filter(f => /\.(test|spec)\.[cm]?[tj]sx?$/.test(f))) {
    assert(Object.hasOwn(floors, file), "Register new test file in ci/required-tests.json: " + file);
  }
  for (const [suite, minimum] of Object.entries({ "admin-visual": 17, "customer-visual": 48, "email-visual": 26, visual: 7 })) {
    const images = files.filter(f => f.startsWith("e2e/" + suite + ".pw.ts-snapshots/") && f.endsWith("-visual-linux.png"));
    assert(images.length >= minimum, "Missing references for " + suite);
    for (const path of images) {
      const data = readFileSync(path);
      assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", path);
    }
  }
  assert.deepEqual(readdirSync(".github/workflows").sort(), ["booking.yml", "extended.yml", "security.yml"]);
  verifyWorkflow(workflow("booking"), workflow("extended"), workflow("security"));
  console.log("Verified workflows, lockfile, private-file exclusions, test inventory and screenshot references.");
}
