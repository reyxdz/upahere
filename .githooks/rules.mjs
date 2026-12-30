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
