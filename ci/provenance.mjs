import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

export function sameIntegration(actual, { base, head, tree }) {
  assert.match(head, /^[a-f0-9]{40}$/);
  assert.match(base, /^[a-f0-9]{40}$/);
  assert.deepEqual(actual.parents, [base, head], "Expected a merge of the current base and reviewed PR head");
  assert.equal(actual.tree, tree, "Merge contains changes outside the tested head. Update the PR first.");
}

export function matchingPull(pulls, sha, repo, head) {
  return pulls.find(pr => pr.merged_at && pr.merge_commit_sha === sha && pr.base.ref === "main" &&
    pr.base.repo.full_name === repo && pr.head.sha === head);
}

async function checkMain({ sha, repo, head }) {
  // A just-created merge may take a moment to appear in GitHub's index.
  // Only retry the read, never a failed test. Never trust the commit subject.
  for (const delay of [0, 2000, 5000, 10000]) {
    if (delay) await wait(delay);
    const response = await fetch("https://api.github.com/repos/" + repo + "/commits/" + sha + "/pulls", {
      headers: { Authorization: "Bearer " + process.env.GH_TOKEN, Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(12000), redirect: "error",
    });
    if (response.ok) {
      const pull = matchingPull(await response.json(), sha, repo, head);
      if (pull) return console.log("Verified merged pull request #" + pull.number);
    } else if (response.status < 500) throw new Error("GitHub PR verification failed: " + response.status);
  }
  throw new Error("No merged pull request matches this revision on main");
}

if (import.meta.main) {
  const { GITHUB_EVENT_PATH, GITHUB_REF, GITHUB_EVENT_NAME, GITHUB_REPOSITORY: repo, GITHUB_SHA: sha } = process.env;
  const event = JSON.parse(readFileSync(GITHUB_EVENT_PATH, "utf8"));
  assert.equal(git("rev-parse", "HEAD"), sha);
  const main = GITHUB_REF === "refs/heads/main";
  const pull = GITHUB_EVENT_NAME === "pull_request" ? event.pull_request : undefined;
  const parents = git("log", "-1", "--format=%P").split(" ").filter(Boolean);
  if (pull || main) {
    const head = pull ? pull.head.sha : parents[1];
    assert.ok(head, "Direct commits to main are not eligible for release");
    const base = pull ? pull.base.sha : GITHUB_EVENT_NAME === "push" ? event.before : parents[0];
    sameIntegration({ parents, tree: git("rev-parse", "HEAD^{tree}") },
      { base, head, tree: git("rev-parse", head + "^{tree}") });
    if (main) await checkMain({ sha, repo, head });
  }
  if (parents[0]) git("diff", "--check", parents[0], sha);
  console.log("Verified revision " + sha);
}
