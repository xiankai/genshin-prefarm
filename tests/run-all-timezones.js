// Runs the whole suite under several browser timezones. The game maths
// must not depend on where the player is sitting.

import { spawnSync } from "node:child_process";

const ZONES = [
  "UTC",
  "Asia/Tokyo",
  "Asia/Kolkata",
  "Europe/London",
  "America/Los_Angeles",
  "Pacific/Auckland",
];

let failed = false;
for (const tz of ZONES) {
  const run = spawnSync(
    process.execPath,
    ["--test", "--test-reporter=dot", "tests/*.test.js"],
    { env: { ...process.env, TZ: tz }, encoding: "utf8" },
  );
  const ok = run.status === 0;
  failed ||= !ok;
  console.log(`${ok ? "pass" : "FAIL"}  ${tz}`);
  if (!ok) console.log(run.stdout, run.stderr);
}
process.exit(failed ? 1 : 0);
