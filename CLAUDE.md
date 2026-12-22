# OSRS Boss Simulator

A browser boss fight simulator: TypeScript + WebGL2, one self-contained page that decodes a game cache from
OpenRS2 at runtime. This repo is public and standalone: it depends on no other checkout.

Read `CONTRIBUTING.md` first. Its clean-room rule is hard: no code from another simulator, no game assets in the
repo, every number has a source. Depth is in `docs/README.md` (index).

## Playbooks (`.claude/skills/`)
| Request | Skill |
|---|---|
| Fights, engine, items, boss select, setup screen, HUD, settings, camera, cache, sounds; a new boss | `develop` |
| The embeddable stage and music (`?embed=...`), its scenes, crowds and arenas | `stage-embed` |
| Push, deploy to GitHub Pages, check what is live | `release` |

If you had to search for something a playbook should have told you, or found a line in one wrong, fix it in the
same commit: one line per fact, no history.

## Public repo rules
- Code, comments, UI text, docs, test names and commit messages describe the game and this simulator only. Never
  name other projects, clients, servers, people or a decompiled client's names; say "the game client does X".
- Private notes go in `CLAUDE.local.md` (gitignored) or Claude memory on the PC, never in a tracked file.
- This repo ships no add-on and no code or text of one (`docs/addons.md` is the seam).
- The only pictures are the README's in `docs/screenshots/` and the logo.

## Rules
- Smallest change that satisfies the request. A new mechanic comes with a test that pins its timing or number.
- A guessed value is marked `UNVERIFIED`; never state a guess as a fact.
- Never claim "fixed" without evidence; say what was tested and what was not.
- UI and render changes: look at them in a real browser on the GPU (`develop`, "Verify").
- Say "clicks", not "taps".

## Commits
- `Area: what changed`, one plain sentence (areas in `CONTRIBUTING.md`).
- Commit finished work before the turn ends, by explicit path; never `git add -A`, never `--no-verify`.
- No AI credit lines. 7-bit ASCII everywhere; `.githooks/` checks both.
- Never rewrite pushed history: the repo has forks. Push only `main` or a named branch, never `--all` or `--mirror`.
- A push to `main` deploys the public page: read the `release` skill first.
