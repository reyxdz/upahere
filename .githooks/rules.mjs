import { readFileSync } from "node:fs";

export const contributors = JSON.parse(
  readFileSync(new URL("./contributors.json", import.meta.url), "utf8"),
);

const secretPatterns = [
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    "a GitHub token",
    /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60})/,
  ],
  ["a Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{20}/],
  [
    "a signed token",
    /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20}/,
  ],
  [
    "a database address with a password",
    /\bpostgres(?:ql)?:\/\/[^\s:/@]+:[^\s@[\]<>$]+@/,
  ],
  ["an npm token", /\bnpm_[A-Za-z0-9]{36}/],
  ["a Sentry token", /\bsntry[su]_[A-Za-z0-9_=+/-]{30}/],
  ["a Google key", /\bAIza[A-Za-z0-9_-]{35}/],
  ["an AWS key", /\bAKIA[A-Z0-9]{16}\b/],
  ["a secret key", /\bsk[-_][A-Za-z0-9_-]{24}/],
];

export function isContributor(name, email) {
  return contributors.some(
    (person) =>
      person.names.includes(name.trim()) &&
      person.email.toLowerCase() === email.trim().toLowerCase(),
  );
}

// GitHub itself is the committer when a button on its website makes the commit.
export function isGitHub(name, email) {
  return name === "GitHub" && email === "noreply@github.com";
}

export function messageProblems(message) {
  const problems = [];
  for (const line of message.split(/\r?\n/)) {
    const credit = line.match(/^\s*([a-z-]+-by)\s*:\s*(.*)$/i);
    if (credit) {
      const person = credit[2].match(/^(.*?)\s*<([^<>]*)>\s*$/);
      if (!person || !isContributor(person[1], person[2])) {
        problems.push(
          `"${credit[1]}" names someone who is not in .githooks/contributors.json.`,
        );
      }
    } else if (/^\W*generated\s+(?:with|by|using)\b/i.test(line)) {
      problems.push("remove the line that credits a tool.");
    }
  }
  return problems;
}

export function fileProblems(path, content) {
  const problems = [];
  const name = path.split("/").at(-1).toLowerCase();
  if (/^\.env(?:\..+)?$/.test(name) && name !== ".env.example") {
    problems.push(`never commit an environment file: ${path}`);
  }
  if (/\.(?:pem|key|p12|pfx|jks|keystore)$/.test(name)) {
    problems.push(`never commit a key file: ${path}`);
  }
  for (const [index, line] of content.split("\n").entries()) {
    for (const [kind, pattern] of secretPatterns) {
      // Never include the line itself, because it holds the secret.
      if (pattern.test(line))
        problems.push(`${path}, line ${index + 1} looks like ${kind}.`);
    }
  }
  return problems;
}

// Checks that a pull request is complete. Whether it is good is for the review.
export function pullRequestProblems(body, files, template) {
  const problems = [];
  const text = body.replaceAll("\r", "").replace(/<!--[\s\S]*?-->/g, "");
  const sections = new Map();
  for (const part of text.split(/^## +/m).slice(1)) {
    const [title, ...lines] = part.split("\n");
    sections.set(title.trim(), lines.join("\n").trim());
  }
  for (const title of ["What and why", "How to verify", "Checklist"]) {
    if (!sections.get(title))
      problems.push(`the "${title}" section is missing or empty.`);
  }

  const boxes = (sections.get("Checklist") ?? "").split("\n");
  const ticked = boxes.map((line) => line.trim().replace("- [X]", "- [x]"));
  for (const [, item] of template.matchAll(/^- \[ \] (.*\S)/gm)) {
    if (!ticked.includes(`- [x] ${item}`))
      problems.push(`this box is missing or not ticked: ${item}`);
  }

  const changes = (pattern) => files.some((path) => pattern.test(path));
  const explains = (label) =>
    new RegExp(`^${label}: *\\S.{9,}`, "m").test(text);
  const test = /\.test\.tsx?$|^apps\/web\/e2e\//;
  const code = /^(?:apps|packages)\/[^/]+\/src\/.+\.tsx?$/;
  if (
    files.some((path) => code.test(path) && !test.test(path)) &&
    !changes(test) &&
    !explains("No tests")
  ) {
    problems.push(
      'code changed, but no test did. Add a test, or a line "No tests: <reason>".',
    );
  }
  if (
    changes(/^pnpm-lock\.yaml$/) &&
    !changes(/(?:^|\/)package\.json$|^pnpm-workspace\.yaml$/) &&
    !explains("Lockfile only")
  ) {
    problems.push(
      'pnpm-lock.yaml changed alone. Undo it, or add a line "Lockfile only: <reason>".',
    );
  }
  if (
    changes(/^\.git(?:hub|hooks)\/|^biome\.json$/) &&
    changes(/^(?:apps|packages)\//) &&
    !explains("Tooling change")
  ) {
    problems.push(
      'the checks and the app changed together. Split them, or add a line "Tooling change: <reason>".',
    );
  }
  return problems;
}
