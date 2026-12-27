import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";

export function verifyResults(report, floors) {
  assert.equal(report.success, true);
  const files = new Map();
  let total = 0;
  for (const entry of report.testResults) {
    const file = relative(process.cwd(), entry.name).split(sep).join("/");
    assert.equal(entry.status, "passed", file);
    assert(!files.has(file), "Repeated test file " + file);
    const names = new Set();
    for (const test of entry.assertionResults) {
      assert.equal(test.status, "passed", file + " has a non-passing or skipped case");
      assert(test.fullName && !names.has(test.fullName), "Missing or repeated test name in " + file);
      names.add(test.fullName);
    }
    files.set(file, names.size);
    total += names.size;
  }
  for (const [file, minimum] of Object.entries(floors)) {
    assert((files.get(file) ?? 0) >= minimum, file + " must run at least " + minimum + " tests");
  }
  assert(total > 0);
  assert.equal(total, report.numPassedTests);
  assert.equal(total, report.numTotalTests);
  for (const field of ["numFailedTests", "numPendingTests", "numTodoTests", "numFailedTestSuites", "numPendingTestSuites"]) {
    assert.equal(report[field], 0, field);
  }
  return { total, files: files.size };
}

if (import.meta.main) {
  const json = file => JSON.parse(readFileSync(file, "utf8"));
  console.log("Verified test inventory", verifyResults(json("coverage/vitest.json"), json("ci/required-tests.json")));
}
