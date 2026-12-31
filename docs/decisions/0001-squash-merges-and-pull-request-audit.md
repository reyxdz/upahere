# 0001. Squash merges only, and an audit that a pull request cannot change

- **Status:** this is accepted
- **Date:** December 30, 2026
- **Decided by:** reyxdz

## Context

Merge commits filled `main` with small steps that say more about the review than about the change. The check for unknown people and secrets also ran the pull request's own copy of the rules, so a pull request could edit the contributor list and pass.

## Decision

1. **`main` accepts squash merges only.** Each pull request becomes one commit. GitHub deletes the branch after the merge.
2. **Only the owner merges.** `.github/CODEOWNERS` names the owner, and the rulesets for `main` enforce it.
3. **The `pr-audit` check runs the copy of the rules on `main`.** It reads the commits, files and text of a pull request as data, and never runs its code. It also blocks a pull request with an empty section or an open box.

## Results

- Start every branch fresh from `main`. Never use a branch again after its pull request is merged.
- GitHub is the committer of a squash merge, and of a merge made with "Update branch".
- To add a contributor, the owner first merges a pull request that changes `.githooks/contributors.json`.
- A change to the audit starts to work only after it is merged.
