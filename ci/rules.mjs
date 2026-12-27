import assert from "node:assert/strict";

// Operational monitor. Rules are live GitHub configuration, separate from
// the reproducible tests of a specific commit. No admin token is needed.
export function verifyBranch(rules) {
  const rule = type => rules.find(r => r.type === type);
  assert(rule("deletion") && rule("non_fast_forward"), "Deletion or force push protection missing");
  const pull = rule("pull_request")?.parameters;
  assert(pull?.required_review_thread_resolution, "Require PRs and resolved conversations");
  assert.deepEqual(pull.allowed_merge_methods, ["merge"]);
  const statuses = rule("required_status_checks")?.parameters;
  assert(statuses?.strict_required_status_checks_policy, "Require up-to-date pull requests");
  for (const name of ["Release gate", "Linux regression", "Playwright", "Accessibility",
    "Extended / Firefox and WebKit", "Extended / Orca", "Safeguards", "Dependency review"]) {
    assert(statuses.required_status_checks.some(check =>
      check.integration_id === 15368 && check.context === "Omaha / " + name),
    "Missing required GitHub Actions check: " + name);
  }
}

if (import.meta.main) {
  const repo = process.env.GITHUB_REPOSITORY ?? "alexandergshaw/dog-sitting-website";
  assert.match(repo, /^[\w.-]+\/[\w.-]+$/);
  const headers = { Accept: "application/vnd.github+json" };
  if (process.env.GH_TOKEN) headers.Authorization = "Bearer " + process.env.GH_TOKEN;
  const result = await fetch("https://api.github.com/repos/" + repo + "/rules/branches/main", {
    headers, signal: AbortSignal.timeout(15000), redirect: "error",
  });
  assert(result.ok, "Rules lookup failed: " + result.status);
  verifyBranch(await result.json());
  console.log("Verified required PR, merge method, update policy and Actions checks on main.");
}
