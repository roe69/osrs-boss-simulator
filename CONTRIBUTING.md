# Contributing

## Clean room (hard rule)

This code is written from scratch. Do not copy, port or paraphrase code from any other simulator, open or
closed source, whatever its licence. A pull request that carries such code is closed. Contributions are
accepted under the project's licence (MIT with attribution, see LICENSE).

Allowed sources:
- The OSRS wiki (cite the page, ideally with its oldid, beside the number).
- The game cache, read through `src/cache/`.
- Recordings of real game sessions (cite the file and tick).
- RuneLite (BSD 2-Clause): cache decoders, model and animation maths, GPU shaders. Every ported file gets an entry
  with its copyright line in `THIRD-PARTY-NOTICES.md`.

No game assets in the repository: models, sprites, sounds and the like are fetched from OpenRS2 at runtime.
The only pictures are the README's four screenshots in `docs/screenshots/`.

## Before a pull request

```
npm run typecheck
npm test
```

- New mechanics come with a test that pins the timing or the number (see `src/content/_example/example.test.ts`).
- Values that are guessed rather than measured are marked `UNVERIFIED` in a comment.
- Keep the built page under 2.5 MB (`npm run build` fails above it).

## Commits

Enable the hooks once per clone: `git config core.hooksPath .githooks`. They block non-ASCII text in added
lines, file names and commit messages (`-` not dashes, straight quotes, `...`).

Write commit messages as `Area: what changed`, one plain sentence, for example
  `Engine: draw models with the game's flat shading`. Areas in use: Engine, Render, UI, App, Combat, Bosses,
  Content, Lobby, Camera, Items, Docs, plus a boss name for boss-only changes.

## Adding a boss

A boss is one folder under `src/content/<id>/` plus one line in `src/content/index.ts`. See
[docs/adding-a-boss.md](docs/adding-a-boss.md); `src/content/_example/` is the template.
