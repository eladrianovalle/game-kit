# game-kit

The shared kit for ORC PUNK's web games, in its own repo: a generic layer that any of them can
use. None installs it. Each game copies the kit's files in at a pinned commit and checks the copy by
hash in its own `npm run check`. Some run the `kit-bump` workflow, which moves that pin to `main`
here on its own; the others move it by hand. A game's pin file, in that game's repo, names the commit
it is on. The repo is public and the games may not be: nothing personal or confidential goes in it,
and nothing written here names a game (the rule is below). The plan is
`specs/game-kit.md`; `README.md` holds the change flows and what a kit pull request must contain.

## Rules for this repo

- **`kit/` and `testing/` are copied into every game byte for byte, and hold nothing else.** No pin
  file, no notes, no file a game should not receive. `tools/sync-kit.mjs` is copied too; its test is
  not.
- **A change to `kit/` or `testing/` is a change to every game.** Make it only as a kit pull request
  that carries the seven items in the README. Do not reformat or lint-fix a kit file in passing: if
  lint or `tsc` complains about one and the behaviour is right, change the config.
- **This repo names no game.** Nothing under `kit/`, `testing/` or `tools/` imports from outside
  this repo. Nothing written here names a game, its repository, a pull request or issue in it, or a
  path or line of its code: not code, docs, commit messages, pull request descriptions, reviews or
  comments. Write "a game" or "a game that uses the kit". What belongs to one game (its revision, its
  commands and their output, the file and call that use a change) goes in that game's own pull
  request, which links here; a link from here to there is a name too. The specs under `specs/` call
  each game by the order it took up the kit ("the first game", `second-game`); keep to that there.
  Three imported files still carry one game's paths (the test titles in `kit/host.test.ts` and `kit/boundaries.test.ts`, the fixture
  paths in `testing/imports.test.ts`); they change only when a kit pull request edits them for
  another reason, so do not fix them in passing.
- **`npm run check` must pass before any commit is offered for review**: type check, lint with zero
  warnings, tests. Dev dependencies only; `package.json` has no `dependencies` block.
- **Do not edit the game repos or the site from here.** A change they need is handed to them as an
  issue. The bot that moves a pin runs in the game that has it, from `tools/kit-bump.mjs` here; a
  game without the bot moves its pin in a pull request of its own.

## The merge rule

- This repo merges with a merge commit only. Never squash, never rebase: both make new commit hashes
  and leave the commit a game tested on no branch.
- Kit first, then game. A game's pin names only commits on `main` here. Where the `kit-bump`
  workflow runs, it moves the pin after a kit change merges, and holds the move for the owner when
  the change reached `main` without a pull request, is `BREAKING:`, or touches `kit/screens.ts` or
  `kit/page.ts` without the `additive` label. Where the pin moves by hand, whoever opens the
  pin-move pull request applies the same hold: say in its body whether any kit change since the old
  pin meets one of those three conditions, and if one does, leave the pull request for the owner to
  merge.
- Never force-push or rebase a kit branch a game may be pinned to. Answer review by adding commits;
  never reorder a branch.
- Never force-push `main`.

The tool's on-main check (`--from --check`) is evidence for the owner. It is not a gate; the merge
order is the control.
