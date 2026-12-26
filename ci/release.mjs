
// Keep this gate independent of npm install and server secrets. GitHub can
// report a reusable workflow as successful even when a child was skipped.
export function requireSuccess(needs) {
  const jobs = ["safeguards", "linux", "browser", "accessibility", "extended"];
  const failed = jobs.filter(job => needs?.[job]?.result !== "success");
  for (const child of ["engines", "speech"]) {
    if (needs?.extended?.outputs?.[child] !== "success") failed.push(child);
  }
  if (failed.length) throw new Error("Missing or unsuccessful checks: " + failed.join(", "));
}

if (import.meta.main) {
  requireSuccess(JSON.parse(process.env.RESULTS));
  console.log("All required checks passed, including both extended jobs.");
}
