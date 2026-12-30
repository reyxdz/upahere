import { spawnSync } from "node:child_process";

// Runs after every `pnpm install`. A copy without Git, such as a download, needs no hooks.
const insideGit = spawnSync("git", ["rev-parse", "--git-dir"]).status === 0;

if (insideGit) {
  const result = spawnSync("git", ["config", "core.hooksPath", ".githooks"], {
    stdio: "inherit",
  });
  process.exitCode = result.status ?? 1;
}
