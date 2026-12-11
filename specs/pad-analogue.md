---
feature: The rest of the pad - triggers, stick clicks, select, and raw stick and trigger values
slug: pad-analogue
ticket: https://github.com/eladrianovalle/game-kit/issues/17
# status: draft → approved (a human approved it) → shipped (built AND verified)
status: approved
# studio_run: the debate this spec came from. It ran in this repo, in a worktree of branch spec/pad-analogue.
studio_run: .studio/output/tech/run_tech_20261130_155655
# verification_due: the date the evidence is due (YYYY-MM-DD). Required once this spec is
# `approved`, and only if it carries a `## Verification` section — no section, no deadline.
verification_due:
# Leave the two below EMPTY until this spec flips to `shipped`, and keep their notes on
# comment lines like these. An inline `# ...` after the colon is read as the VALUE, and
# `shipped_changed` has no vocabulary check to catch it — so a spec could otherwise
# satisfy the gate having edited nothing.
# shipped_impact: one of none | minor | major — how much it changed downstream
# shipped_changed: one line, in plain words, on what this actually changed
shipped_impact:
shipped_changed:
---

# The rest of the pad — Architecture Spec

> **Games are not named here.** This repo names no game, so each is called by the order it took up
> the kit: the first game, the second game, and so on. A repository name or path that carried a
> game's name is written the same way (`first-game`, `specs/second-game.md`), so those are labels, not
> the real names.

## In Plain Language

The kit already lets a game controller press a game's actions: the face buttons, the bumpers,
Start, the d-pad, and the left stick read as four directions. Each of those is on or off. That is
enough for a game played on a grid or in menus. It is not enough for a first-person game, where the
left stick walks at whatever speed the thumb asks for, the right stick turns the view, and a
trigger can be pulled part of the way.

This spec adds two things. First, five more buttons become ordinary on/off inputs a game can bind:
the two triggers, the select button, and a click of either stick. Second, a game can ask the pad
for its raw numbers: where each stick is, and how far each trigger is pulled. The kit hands over
the numbers as the browser gave them. How big a dead zone to use, how the stick's push maps to speed,
how fast the view turns, and what "half a pull" means are each game's own choices.

A third, smaller addition answers "was the pad just used?", so a game's on-screen hints can name a
pad button rather than a key once the player picks up the pad.

Nothing here changes what an existing call does. A game that moves to this kit version and edits
nothing behaves exactly as it did.

## Architecture at a Glance

```mermaid
flowchart TD
    BROWSER["navigator.getGamepads()"] -->|"read fresh on every poll"| POLL["bindGamepad: poll()"]

    POLL -->|"buttons 0-15, now including 6, 7, 8, 10, 11: press / release"| ACT["kit actions (unchanged)"]
    POLL -->|"axes 0-3, button 6 and 7 values: kept as one frozen snapshot"| ANALOG["analog() (new)"]
    POLL -->|"did a button go down on the active pad?"| TOUCHED["touchedInLastPoll() (new)"]

    TABLE["A game's bindings table (five more pad inputs, five more labels)"] -->|"padBindingsFrom"| POLL
    TABLE -->|"controlsRows"| PAGE["The game's Controls page"]

    ACT -->|"take(): held and pressed"| GAME["The game's frame"]
    ANALOG -->|"raw stick and trigger numbers"| GAME
    TOUCHED -->|"true / false"| GAME
    GAME --> FEEL["The game's own dead zones, curves, look speed, trigger depths, hints"]
```

The game still calls `poll()` once before it reads its actions. That one call now does three
things: it presses and releases actions as before (with five more buttons it can bind), it keeps a
snapshot of the active pad's sticks and triggers, and it notes whether a button went down. The two
new reads, `analog()` and `touchedInLastPoll()`, only return what the last poll kept; they never
touch the actions. Everything that gives the numbers a feel stays in the game.

## How It Works (Technical)

Three existing files change: `kit/bindings.ts`, `kit/gamepad.ts`, `testing/fake-gamepads.ts`, with
their tests. `kit/actions.ts` does not change. No file is added.

### Where the code was read

| Repo | Commit | What was read there |
|---|---|---|
| `game-kit` | `366d0ef` (`main`) | `kit/gamepad.ts`, `kit/bindings.ts`, their tests, `testing/fake-gamepads.ts`. |
| `first-game` | `dev` `1f22c72`, `main` `94e7299` | No file outside the copied kit names `bindGamepad`, `padBindingsFrom` or the kit's `PadInput`. |
| `third-game` | `master` `1d6bff19` (the branch its `kit-bump` workflow targets) | It pins the kit at `web/kit/KIT_SOURCE.json`. No file outside the copied kit names `bindGamepad`, `padBindingsFrom`, `PadInput` or `PadState`. |
| `second-game` | `main` `c0eb1c0` | The same. Its `game/bindings.ts` has its own copy of `PadInput`, with a full `Record<PadInput, string>` of labels; it imports nothing of the kit's pad types. |
| `fourth-game` | `main` `41b6993` | Its input, player and frame code. It does not use the kit. |

### `kit/bindings.ts`: five more inputs, five more labels

```ts
export type PadInput =
  | 'south' | 'east' | 'west' | 'north' | 'left-bumper' | 'right-bumper' | 'start'
  | 'left-trigger' | 'right-trigger' | 'select' | 'left-stick-click' | 'right-stick-click'
  | 'dpad-up' | 'dpad-down' | 'dpad-left' | 'dpad-right'
  | 'stick-up' | 'stick-down' | 'stick-left' | 'stick-right';
```

| Input | Standard button | `padLabel` |
|---|---|---|
| `left-trigger` | 6 | Left trigger |
| `right-trigger` | 7 | Right trigger |
| `select` | 8 | Select |
| `left-stick-click` | 10 | Left stick click |
| `right-stick-click` | 11 | Right stick click |

`stick-*` keeps meaning the left stick, and its labels stay `Stick up` and so on: changing a label
would change what `padLabel` returns for an input a game may already show. A game that shows both
sticks passes its own label. The home button (16) stays out.

### `kit/gamepad.ts`: the five buttons

`BUTTON_INDEXES` gains the five rows above. They go through the same edge compare as every other
button: `isCapturing` is asked on a press, a release always arrives, and a press refused while the
button went down is still noted as down. A trigger is held exactly when the browser says `pressed`,
as any button is; the kit sets no threshold on its `value`.

### `kit/gamepad.ts`: `analog()`

```ts
/** What is read of a browser's `Gamepad`. `value` is new and optional; a real `Gamepad` always has it. */
export interface PadState {
  readonly connected: boolean;
  readonly mapping: string;
  readonly buttons: readonly { readonly pressed: boolean; readonly value?: number }[];
  readonly axes: readonly number[];
}

/** What the active pad's sticks and triggers read at the last `poll`, as the browser gave them. */
export interface PadAnalog {
  /** Axes 0 and 1. Each runs from -1 to 1; y is negative upward. */
  readonly leftStick: { readonly x: number; readonly y: number };
  /** Axes 2 and 3, the same way. */
  readonly rightStick: { readonly x: number; readonly y: number };
  /** Button 6's `value`: 0 let go, 1 pulled all the way. */
  readonly leftTrigger: number;
  /** Button 7's `value`, the same way. */
  readonly rightTrigger: number;
}

export interface BoundGamepad {
  poll(): void;                                  // unchanged: still returns nothing
  status(): 'none' | 'ready' | 'unsupported';    // unchanged
  dispose(): void;                               // unchanged
  /** The active pad's sticks and triggers as of the last `poll`. All zero when no pad is active. */
  analog(): PadAnalog;
  /** True when, in the last `poll`, a button went down on the active pad. */
  touchedInLastPoll(): boolean;
}
```

How it behaves:

- **One poll, one pad.** The presses, `analog()` and `touchedInLastPoll()` all describe the pad
  that is active when `poll` finishes, after any disconnect and any take-over in that poll. If the
  active pad disappears in the same poll that a button goes down on another, that poll first
  releases what the old pad held (as today), then the presses, the numbers and the touched check
  all come from the new pad.
- **Taken in `poll`, read by `analog()`.** `poll` copies the six numbers into a `PadAnalog` frozen
  all the way down (the two stick objects too) and keeps it; `analog()` returns it. A sample a game
  kept never changes, even when the browser hands out one live `Gamepad` object and changes it in
  place. The source may hand back the same object when the numbers did not change.
- **Raw.** No dead zone, no clamping, no rounding. A missing axis, or a missing button 6 or 7,
  reads 0. A button with no `value` reads 1 when `pressed`, else 0 (hand-built `PadState`s in tests
  have none).
- **All zero when no pad is active:** before the first poll, before any button has been pressed,
  when only pads without the standard mapping are connected, when `getGamepads` throws, from the
  `poll` in which the active pad disconnects (unless another takes over in that poll), and from
  `dispose` on. A pad whose stick moves before any button is pressed is not active, so its stick
  does not show (a stick alone never wakes a pad, as today).
- **Only the active pad.** With two pads, the numbers are the active pad's. A button on the other
  pad makes it active, and from that `poll` on the numbers are its.
- **Not gated by `isCapturing`.** The numbers are not actions. The game decides when the right
  stick turns the view, for example only in play and not in its editor.

**Pads whose triggers have no pressure.** Some pads have on/off triggers (Nintendo's Pro Controller
is one). The Gamepad API has no field that says whether a button has pressure, so the kit cannot
know. On such a pad the browser reports the trigger's `value` as exactly 0 when let go and exactly
1 when pulled, and `analog()` passes that through. A trigger with pressure gives the browser's
value, which also reaches 0 and 1 at its ends.

So a game can prove a trigger has pressure (it has read a value strictly between 0 and 1), but it
cannot prove the opposite: a trigger with pressure squeezed all the way between two polls reads
0 then 1, exactly as an on/off one does. A game that uses trigger depths must therefore keep its
fallback usable from the first pull that reads only 0 and 1, without first deciding what kind of
pad it is, and must not lock a pad into the on/off layout because of one fast squeeze. The kit adds
no flag for this.

### `kit/gamepad.ts`: `touchedInLastPoll()`

`findPadTakingOver` already works out, for every standard pad, whether one of its buttons went down
since the last poll, and which pad takes over. Those two facts are enough: the source keeps whether
a button went down on the pad that is active at the end of the poll. Reading it twice gives the same
answer; it is not used up. So:

- the press that makes a pad active counts;
- a press whose action `isCapturing` refused counts, and so does a button no binding names: this
  is about the player's hand, not the actions;
- a stick, or a trigger whose `value` moves without `pressed` changing, does not count, for the
  same reason a stick alone does not wake a pad: a stick drifts;
- a button held across several polls counts once, on the poll it went down;
- it is false with no active pad and after `dispose`.

Counting a press once, rather than every poll it is held, keeps a game's "last device" flag steady:
a game that sets "pad" when this is true and "keyboard" on a key event does not flick between them
while a pad button is held.

This is not the whole hint rule, and is not meant to be. A player can press a key and then go back
to the pad using only a stick the pad already had active; the camera turns, but no button went
down. The game covers that itself, from numbers it already reads: it also switches hints to the
pad when a stick moves out of the game's own dead zone from rest, or a trigger crosses the game's
own "ready" depth. Those are edges too, so a stick held across a key press does not take the hints
back every frame. The thresholds are the game's, which is why this half stays out of the kit.

### `testing/fake-gamepads.ts`

- `BUTTON_INDEX` gains the five inputs, so `hold('right-trigger')` works.
- `rightStick(x, y)` sets axes 2 and 3. `stick(x, y)` still sets the left stick.
- `pull(trigger: 'left-trigger' | 'right-trigger', value: number, pressed: boolean)` sets a
  trigger's `value` and `pressed` separately, so a test can show that the action follows `pressed`
  and `analog()` follows `value` (for example `0.4` and not pressed). The fake picks no threshold of
  its own.

Button snapshots keep today's shape, `{ pressed }`, so a test that compares a whole fake snapshot
sees no change. Only a trigger set by `pull` carries a `value`; a later `hold` or `release` on it
drops the value again. A trigger held with `hold` therefore has no `value`, the reader gives it 1
or 0 from `pressed`, and that is how a pad with on/off triggers looks to a test. Every read still
gives new, frozen snapshots. Short arrays and live objects need no new fake method: a test builds a
small `GamepadEnvironment` by hand, as the existing tests do.

### Data flow, one frame

Every adopting game already follows one rule: `pad.poll()` directly before every `actions.take()`.
A game that reads the numbers adds: read `analog()` and `touchedInLastPoll()` after that same
`poll`, never before it, or it gets the previous frame's values.

A first-person game, for example:

```ts
pad.poll();
const { held, pressed } = actions.take();
const { leftStick, rightStick, rightTrigger } = pad.analog();

// All of this is the game's, not the kit's: its dead zone, its speeds, its depths.
const walk = applyDeadZone(leftStick, 0.15);          // keeps the push's strength, 0 to 1
const look = applyDeadZone(rightStick, 0.1);
if (pad.touchedInLastPoll() || stickLeftRest(walk, look) || crossedUp(rightTrigger, READY)) {
  lastDevice = 'pad';                                 // a key or mouse listener sets 'keyboard'
}
moveBy(walk, held.sprint ? SPRINT_SPEED : WALK_SPEED, dt);
if (inPlay) turnBy(look, LOOK_SPEED, dt);
// The trigger's depths feed the game's own ready and use rules, alongside its keys and mouse.
```

### What changes for each game

**Nothing, for a game that edits nothing.** No game calls `bindGamepad` today (see "Where the code
was read"). For one that did, every input it binds behaves as before: the five new inputs are
unbound unless named, and an unbound input never reaches the actions. The work `poll` does grows
by a few array reads per call, which is not a behaviour change. The pin brings the edited files and
tests; the kit runs those tests here, and the three games that already pin the kit run them in
their own checks.

Three type changes a game could notice, none of which any game hits today:

- `PadInput` has five more members. A game with a full `Record<PadInput, …>` built on the kit's type
  would need five more entries. None has one (the second game's is built on its own copy).
- `BoundGamepad` has two more methods. A hand-written stand-in for it would need them. None exists.
- `PadState` buttons gain an optional `value`. Existing `{ pressed }` buttons, including every fake and hand-built pad in the kit's tests, still type-check, and no audited game builds a `PadState` of its own.

Under the README's definition this is **not breaking**. The default that keeps the old behaviour is
not binding the five new inputs and not calling the two new reads. `CONTRACT.md` does not change.
`kit/screens.ts` and `kit/page.ts` are not touched, so the `additive` label is not needed.

**The asking game, the fourth to use the kit** (fourth-game#94), does not use the kit yet. Its draft pull
request adopts it as the README's "How a game adopts the kit" describes, pinned to the kit branch.
Its own work, none of it in the kit: stick look that does not wait for pointer lock, movement that
keeps the stick's strength instead of scaling every input to full speed, the trigger depths and
what a full pull does while the camera is still rising, the fallback for on/off triggers, the hints,
what happens to a held trigger when the window loses focus or the editor opens, and an
`npm run check` script, which it does not have today, that type-checks the game and runs the sync
tool's `--check`.

### Failure modes

| Case | What happens |
|---|---|
| No pad, or none pressed yet | `analog()` all zero; `touchedInLastPoll()` false; no actions (as today). |
| Stick moved before any button | Nothing: the pad is not active (as today). |
| Active pad disconnects, and no other pad takes over in that poll | Its holds are released (as today); `analog()` is all zero from that `poll`. |
| Active pad disconnects as another pad's button goes down, in one poll | The old pad's holds are released first (as today); the other pad is then active, and the presses, `analog()` and `touchedInLastPoll()` all come from it. |
| A button goes down on a second pad | It becomes active (as today); that press counts as touched; `analog()` reads it from that `poll`. |
| Trigger with no pressure | `value` reads 0 or 1; as an on/off input it works like any button. |
| A button with no `value` | Read as 1 when pressed, else 0. |
| Browser changes one live `Gamepad` in place | A sample already returned by `analog()` keeps its numbers. |
| Game reads `analog()` before `poll()` | It gets the previous frame's numbers. The rule is `poll` first. |
| Window loses focus, tab hidden, or the game's editor opens mid-squeeze | The kit keeps the last numbers until the next `poll`, which reads the pad afresh. Clearing a pending trigger gesture, and asking for the trigger to be let go before it arms again, is the game's job, as letting go of its own held keys is. |

### Dependencies

- The browser Gamepad API with the `standard` mapping: axes 0 to 3 for the two sticks, buttons 6 and
  7 for the triggers with a `value` from 0 to 1.
- `specs/gamepad-and-bindings.md`, built (`gk_bindings_table`, `gk_gamepad_source`), whose design
  this extends.
- The asking game's draft pull request, for the evidence the kit pull request needs (Build Plan).

## Key Decisions

The three marked *recommended answer taken* were blocking questions the pre-flight raised. The
recommended answer was taken for each; **the owner can override any of them in this spec's pull
request.** The rest were assumed and are open to the same override.

- **Real-pad evidence before the kit merges.** *(Recommended answer taken.)* The fourth game adopts the kit in
  a draft pull request pinned to the kit branch, and the owner plays it on a real pad, before the kit
  pull request merges. Rejected: merging on Node tests and a pin-only check in another game, and
  feeling it later. Node tests cannot tell whether a stick feels right or whether a trigger reports
  pressure.
- **A read-only "was the pad touched in the last poll" check.** *(Recommended answer taken.)* It
  lets a game's hints name the right device. `poll()` keeps returning nothing. Rejected: having
  `poll()` return the flag (it would change what an existing call returns), and a kit device tracker
  (the game already has its own key and mouse listeners; it needs one bit from the pad, not a new
  module).
- **"A game that changes nothing" means the same calls behave as before.** *(Recommended answer
  taken.)* No opt-in setting at bind time. The first critique asked for one, so that an
  old caller's `poll` would do no new work; it was weighed and dropped: no game calls `bindGamepad`
  today, the extra work is a few array reads, and a flag would split the pad reader into two modes
  to test.
- **Raw numbers; the game owns the feel.** Dead zones, curves, look speed and trigger depths change
  with every playtest. In the kit, each tweak would be a kit pull request, and changing a kit
  constant changes an existing function's result, which the README counts as breaking. A kit
  dead-zone helper was proposed and cut: one game would use it.
- **Numbers beside the actions, not inside them.** `kit/actions.ts` stays on/off. A recorded run and
  every reader of `take()` are untouched.
- **A trigger is held when the browser says `pressed`.** No kit threshold on `value`, so a trigger
  behaves as every other button does. A game that wants depths reads `analog()`.
- **No "this trigger has pressure" flag.** The Gamepad API cannot say, and readings can prove
  pressure but never its absence, so any flag would be a guess. A game keeps a fallback that works
  from the first 0-and-1 pull instead.
- **`touchedInLastPoll()` counts buttons, not sticks or trigger depth.** It follows the rule that
  already decides which pad is active: a stick drifts, and the kit has no dead zone of its own to
  tell drift from a push. The game adds stick and trigger edges with its own thresholds. Rejected:
  a kit threshold for "the stick moved on purpose", which would put a feel number back in the kit.
- **One snapshot rule for one poll.** Presses, numbers and the touched check all describe the pad
  active when `poll` ends; only the releases of an old pad's holds come before it. The first depth
  draft zeroed the numbers whenever the active pad disconnected, which would have disagreed with
  the actions for a frame when another pad took over in the same poll.
- **The fake keeps its snapshot shape.** Only a trigger set by `pull` carries a `value`. Adding
  `value` to every fake button was proposed and cut: it would change what an existing fake call
  returns, for no test that needs it.
- **One trigger with two depths is not a binding.** One pad input gives one action, and
  `padBindingsFrom` throws otherwise. A game whose trigger readies at half pull and uses at full
  pull leaves that trigger off the pad side of its table, derives the depths from `analog()`, and writes that Controls row with its own label.
- **The check that no two bindings claim one key in the same context stays in the game.** The kit
  already throws when one table gives one key to two actions. Which tables are live together (play,
  an editor, a debug overlay) is the game's idea; a game's own test merges each context's tables and
  calls `keyBindingsFrom`.
- **The numbers are not gated by `isCapturing`.** They are not actions; the game decides when the
  stick turns the view.
- **Names.** Button 8 is `select`, the word the earlier spec used. `stick-*` keeps meaning the left
  stick. No `right-stick-*` directions: no game binds them, and the right stick's job is analogue.

## Non-Goals / Cut Scope

Dead zones, response curves and look speed in the kit. A kit dead-zone helper. A kit threshold for
trigger depth, or "half pull" and "full pull" inputs. Right-stick directions as on/off inputs. The
home button. Mouse buttons in the bindings table. A clash check across contexts in the kit. A
last-used-device tracker in the kit. An opt-in setting for the new reads. Rumble. Pads without the
standard mapping. Renaming `stick-*` or its labels.

Cut or corrected by the debate:

- **`poll()` returning "the pad was touched".** It would change an existing call's result. Replaced
  by a separate read.
- **The kit `deadZone` helper.** Only one game would use it.
- **An opt-in flag at bind time.** See Key Decisions.
- **The claim that the asking game only needs to read `analog()`.** Its look code returns early
  without pointer lock, and its movement scales every input to full speed. Both are its own adoption
  work, and both are on the evidence list.
- **The claim that a game can tell an on/off trigger by its readings.** It cannot; see "Pads whose
  triggers have no pressure".
- **"Every existing test passes unedited."** `kit/bindings.test.ts` lists every `PadInput` in a full
  record on purpose, so a new input fails the type check until it is listed. That list, and the two
  tests that check each button's place (in `kit/gamepad.test.ts` and `testing/fake-gamepads.test.ts`),
  grow by the five. Nothing else is edited.
- **A per-pad record of which pads had a button go down.** The scan already knows enough.
- **A new `PadAnalog` object on every poll.** Not needed; a kept sample must never change, which a
  test checks directly.
- **Evidence from the sync tool's hash check alone.** It proves the copy is exact, not that the game
  compiles against it. The asking game's draft must pass a real `npm run check`.

## Risks & Open Questions

**To confirm on a real pad, in the asking game's draft pull request.** Node tests cannot show these.

1. **How each browser reports trigger pressure.** The design depends on the standard mapping giving
   buttons 6 and 7 a `value` between 0 and 1 on a pad that has pressure. If a browser reports only 0
   and 1 for a pad that does have pressure, the game's fallback runs where it need not.
2. **How light a pull makes `pressed` true.** The browser decides. A game that binds a trigger as an
   on/off action gets it at whatever pull the browser picks; a game that wants a firm pull reads
   `analog()`.
3. **A pad is inactive until a button is pressed.** A player who picks up the pad and
   pushes a stick first sees nothing until a button. Unchanged from today.
4. **A full pull while the camera is still rising.** In the asking game the photo is refused while
   the phone is too low, and a held full pull gives no second chance. What a quick squeeze from rest
   should do (take one photo once the phone is up, or ask for another squeeze) is the game's design,
   not the kit's; the owner decides it in the asking game's draft. The kit gives the numbers either
   way.
5. **The on/off-trigger fallback layout.** Also the game's design: for example the trigger held to
   raise and another button to take the photo. The owner names it in the asking game's draft.
6. **There is a fourth game.** `CLAUDE.md` and the README say three games use the kit. Once the fourth game's
   pin merges, those lines need a follow-up, outside this spec.

## Build Plan

Both units are built in `game-kit`, gated by its `npm run check`, and go in **one** kit pull request,
because one evidence pull request covers both. The kit pull request carries the README's seven
items. Item 2 links fourth-game#94. Item 4 links the fourth game's draft pull request, which
records the exact kit commit it pins, its own commit, a passing `npm run check` there (type check
plus the sync tool's `--check`), and the owner's notes from playing it, naming the browser and the
pad:

1. Walking with the left stick half pushed is slower than fully pushed; holding the left stick click
   while moving sprints; keyboard movement is as before.
2. The right stick turns the view without pointer lock; locked mouse look is as before; the editor
   still owns the camera.
3. On a pad with trigger pressure: a half pull raises the camera without a photo; a full pull takes
   one photo; a quick full squeeze from rest does what the owner chose (Risks 4); holding through
   the flash's recharge takes no extra photo; letting go lowers the camera unless a key or mouse
   button still holds it up.
4. On a pad with on/off triggers, the fallback the owner chose (Risks 5) raises the camera and takes
   one photo, from the first pull.
5. The hints follow the device: a pad button names the pad; a key names the keyboard; moving an
   already active stick names the pad again; a stick held across the key press does not.
6. Losing focus, or opening the editor, mid-squeeze and coming back while still holding the trigger
   takes no photo until the trigger is let go and pulled again.

The note says which of these were seen on a real pad and which were only run with the fake. The kit
pull request merges only after those notes are in it.

### 1. `gk_pad_more_buttons` — a game can bind the triggers, select and both stick clicks as on/off actions

What gets built: the five `PadInput` members and labels in `kit/bindings.ts`, their rows in
`BUTTON_INDEXES` in `kit/gamepad.ts`, the same five in the fake's `BUTTON_INDEX`, and tests.

**Acceptance criteria:**

- [ ] For each of the five inputs, a fake pad holding that button (and no other) presses the action bound to it once, with source `pad:<input>`, and letting go releases it.
- [ ] The two tests that check each button's place independently of the reader (the hand-built pad in `kit/gamepad.test.ts` and the fake's own test in `testing/fake-gamepads.test.ts`) put the five at buttons 6, 7, 8, 10 and 11, so a reader and a fake that swapped two of them would both fail.
- [ ] `padLabel` gives `Left trigger`, `Right trigger`, `Select`, `Left stick click` and `Right stick click`, and the full-record list in `kit/bindings.test.ts` names all twenty inputs, so every input still has a label of its own.
- [ ] On a single fake pad with no other bound input down, a table that binds none of the five logs no press and no release when those five buttons are held and let go.
- [ ] Apart from the three lists above growing by the five, no existing test is edited; `kit/actions.ts` is unchanged; and a fake snapshot's buttons still have exactly the shape `{ pressed }`.

**Out of scope:** raw values and `pull` (unit 2); anything the asking game does.

### 2. `gk_pad_analog_read` — a game can read both sticks and both triggers as numbers, and tell whether the pad was just used

What gets built: optional `value` on `PadState` buttons, `PadAnalog`, `analog()` and
`touchedInLastPoll()` in `kit/gamepad.ts`; `rightStick` and `pull` in the fake; and tests.

**Acceptance criteria:**

- [ ] After a `poll`, `analog()` equals the active fake pad's axes 0 to 3 and button 6 and 7 values exactly, including values a dead zone would remove and a trigger `pull`ed to `0.4` while not pressed; a sample kept from one poll, with the pad then changed (including a hand-built live object changed in place) and polled again, still holds its first numbers and is frozen, stick objects included.
- [ ] The fake's own test in `testing/fake-gamepads.test.ts` checks its snapshots directly, independently of the reader: `rightStick(x, y)` puts x and y at axes 2 and 3 and leaves axes 0 and 1 as they were; `pull` on `left-trigger` and `right-trigger` puts the given `value` and `pressed` on buttons 6 and 7 and changes no other button; and a later `hold` or `release` on a pulled trigger leaves that button with exactly the shape `{ pressed }` again. So a reader and a fake that agreed on a wrong axis or button would both fail.
- [ ] `analog()` is all zero before the first poll, before any button is pressed (including while the stick of a not-yet-active pad is pushed), with only a non-standard pad, when `getGamepads` throws, from the `poll` in which the active pad disconnects when no other pad takes over, and after `dispose`; with two pads it follows whichever is active.
- [ ] When the active pad, holding a bound button, disappears in the same poll that a button goes down on a second pad with its sticks and trigger moved, that poll releases what the first pad held, then presses what is newly down on the second pad; `analog()` gives the second pad's numbers and `touchedInLastPoll()` is true.
- [ ] A trigger held with `hold`, and any hand-built button with no `value`, reads 1 when pressed and 0 when not; a missing axis or a missing button 6 or 7 reads 0; a bound trigger `pull`ed to 0.9 while not pressed presses nothing, and one `pull`ed to 0.2 while pressed presses its action.
- [ ] `touchedInLastPoll()` is true on the poll a button goes down on the active pad (including the press that makes it active, a press `isCapturing` refused, and an unbound button), gives the same answer when read twice, is false on the next poll while that button stays down, false when only a stick or a trigger's `value` moves, and false with no pad and after `dispose`.
- [ ] Calling `analog()` and `touchedInLastPoll()` presses and releases nothing: a scripted run logs the same presses and releases with and without the calls, and `poll()` still returns `undefined`.

**Out of scope:** dead zones, curves, trigger depths, a pressure flag, hints; anything the asking
game does.
