---
name: release
description: Ship the simulator - "push it", "push to main", "deploy the sim", "is it live", "the pages deploy failed", "ci is red", "open a pr". What a push to main triggers, how to push without deploying, and how to check what is live.
---
# release

- Every push to `main` runs `.github/workflows/ci.yml` and deploys the page to
  https://roe69.github.io/osrs-boss-simulator/ through `.github/workflows/pages.yml`. **A push to `main` is a
  release**: do it only when the owner asked for one.
- `[skip ci]` in the head commit pushes without testing or deploying: only for changes the page does not contain
  (docs, `CLAUDE.md`, `.claude/`, `tools/`).
- Before a push: `npm run typecheck`, `npm test`, and `npm run build` in a clean copy of HEAD (`develop`, "Verify").
- After it: `gh run list -R roe69/osrs-boss-simulator`, watch both runs to the end, then check that the live page's
  `sim-build` meta is the pushed short sha.
- Pull requests carry outside code: their checks run on GitHub's runners, never on a self-hosted one.
- No write access: push a branch to a fork and open a PR into `main`; the owner merges.
- Never rewrite pushed history, and push named branches only.

## Keep this current
If you had to search for something this skill should have told you, or found a line here wrong, fix it in the same
commit as your change. One line per fact: paths, steps, traps - no history.
