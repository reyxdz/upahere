# UpaHere

Every room, every tenant, all here.

A rental management app for landlords in the Philippines. It is in early development and not ready for use.

## Setup

You need Node.js 24 and pnpm 12.

```text
pnpm install
```

This also turns on the Git hooks in `.githooks`. They stop a commit or push that holds a secret, an environment file, or a person who is not in `.githooks/contributors.json`.

## Checks

Run these before you open a pull request:

```text
pnpm run check
pnpm typecheck
pnpm test
pnpm build
```

`pnpm fix` repairs formatting for you. GitHub runs the same checks on every pull request, and also checks its commits and text.

- [ARCHITECTURE.md](ARCHITECTURE.md): the structure and rules of the project
