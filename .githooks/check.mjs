import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import {
  fileProblems,
  isContributor,
  isGitHub,
  messageProblems,
  pullRequestProblems,
} from "./rules.mjs";

const problems = [];

function report(where, found) {
  for (const problem of found) problems.push(`${where}: ${problem}`);
}

function git(args, input) {
  const result = spawnSync("git", args, {
    input,
    maxBuffer: 512 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`git ${args[0]} failed: ${result.stderr}`);
  return result.stdout;
}

function paths(args) {
  const found = git([
    ...args,
    "--name-only",
    "--diff-filter=d",
    "--no-renames",
    "-z",
  ]);
  return [...new Set(found.toString("utf8").split("\0").filter(Boolean))];
}

// Reads every file with one Git process, because starting one for each file is slow on Windows.
function readAll(names) {
  const output = git(["cat-file", "--batch"], `${names.join("\n")}\n`);
  const contents = [];
  let position = 0;
  for (const name of names) {
    const end = output.indexOf("\n", position);
    const [, type, size] = output.toString("utf8", position, end).split(" ");
    if (type !== "blob") throw new Error(`Git could not read ${name}`);
    const start = end + 1;
    contents.push(output.toString("utf8", start, start + Number(size)));
    position = start + Number(size) + 1;
  }
  return contents;
}

function checkPerson(role, name, email, where) {
  if (!isContributor(name, email)) {
    report(where, [
      `the ${role} "${name}", with this email address, is not in .githooks/contributors.json.`,
    ]);
  }
}

function checkFiles(files, revision, where) {
  if (files.length === 0) return;
  const contents = readAll(files.map((path) => `${revision}:${path}`));
  for (const [index, path] of files.entries())
    report(where, fileProblems(path, contents[index]));

  // Exits with 1 when no file is ignored, so it cannot use git() above.
  const ignored = spawnSync(
    "git",
    ["check-ignore", "--no-index", "-z", "--stdin"],
    {
      input: files.join("\0"),
    },
  );
  if (ignored.status !== 0 && ignored.status !== 1)
    throw new Error("git check-ignore failed");
  for (const path of ignored.stdout
    .toString("utf8")
    .split("\0")
    .filter(Boolean)) {
    report(where, [`a file that Git ignores was added by force: ${path}`]);
  }
}

function checkFormat() {
  const biome = "node_modules/@biomejs/biome/bin/biome";
  if (!existsSync(biome)) {
    report("This commit", [
      "Biome is missing. Run `pnpm install`, then try again.",
    ]);
    return;
  }
  const options = [
    "--staged",
    "--error-on-warnings",
    "--no-errors-on-unmatched",
  ];
  const result = spawnSync(process.execPath, [biome, "check", ...options], {
    stdio: "inherit",
  });
  if (result.status !== 0) {
    report("This commit", [
      "Biome found problems. Run `pnpm fix`, then add the files again.",
    ]);
  }
}

function beforeCommit() {
  for (const role of ["author", "committer"]) {
    const identity = git(["var", `GIT_${role.toUpperCase()}_IDENT`]).toString(
      "utf8",
    );
    const [, name, email] = identity.match(/^(.*?) ?<(.*)> \d+ [+-]\d+\s*$/);
    checkPerson(role, name, email, "This commit");
  }
  checkFiles(paths(["diff", "--cached"]), "", "This commit");
  checkFormat();
}

function checkCommit(id, onGitHub = false) {
  const where = `Commit ${id.slice(0, 7)}`;
  const format = "--format=%an%x00%ae%x00%cn%x00%ce%x00%P%x00%B";
  const details = git(["show", "--no-patch", format, id])
    .toString("utf8")
    .split("\0");
  const [
    authorName,
    authorEmail,
    committerName,
    committerEmail,
    parents,
    message,
  ] = details;
  checkPerson("author", authorName, authorEmail, where);
  // GitHub may be the committer only of a merge made on its website.
  const isMerge = parents.includes(" ");
  if (!(onGitHub && isMerge && isGitHub(committerName, committerEmail))) {
    checkPerson("committer", committerName, committerEmail, where);
  }
  report(where, messageProblems(message));
  checkFiles(
    paths(["diff-tree", "-r", "-m", "--root", "--no-commit-id", id]),
    id,
    where,
  );
}

function beforePush() {
  const pushed = readFileSync(0, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(" ")[1])
    .filter((id) => !/^0+$/.test(id)); // All zeros means the push deletes a branch.
  if (pushed.length === 0) return;
  const commits = git(["rev-list", ...pushed, "--not", "--remotes"]).toString(
    "utf8",
  );
  for (const id of commits.split("\n").filter(Boolean)) checkCommit(id);
}

function beforeCommitMessage(file) {
  // With `git commit -v`, everything below this line is a diff that Git removes.
  const [message] = readFileSync(file, "utf8").split(/^# -+ >8 -+$/m);
  report("This commit", messageProblems(message));
}

// Runs on GitHub with main checked out, so HEAD is main and these rules are main's.
function pullRequest() {
  const { HEAD_SHA, PR_TITLE = "", PR_BODY = "" } = process.env;
  if (!HEAD_SHA) throw new Error("HEAD_SHA is needed.");
  const commits = git(["rev-list", HEAD_SHA, "^HEAD"]).toString("utf8");
  for (const id of commits.split("\n").filter(Boolean)) checkCommit(id, true);
  const template = readFileSync(".github/pull_request_template.md", "utf8");
  const files = paths(["diff", `HEAD...${HEAD_SHA}`]);
  report("The pull request", messageProblems(`${PR_TITLE}\n${PR_BODY}`));
  report("The pull request", pullRequestProblems(PR_BODY, files, template));
}

const [hook, file] = process.argv.slice(2);

if (hook === "pre-commit") beforeCommit();
else if (hook === "commit-msg") beforeCommitMessage(file);
else if (hook === "pre-push") beforePush();
else if (hook === "pull-request") pullRequest();
else throw new Error(`Unknown hook: ${hook}`);

if (problems.length > 0) {
  console.error(
    `\nStopped by the ${hook} ${hook === "pull-request" ? "check" : "hook"}:\n`,
  );
  for (const problem of problems) console.error(`- ${problem}`);
  console.error("\nFix this, then try again. Never skip the hooks.\n");
  process.exitCode = 1;
}
