// Game controllers for tests. It behaves like the strictest browser: every read
// gives new, frozen snapshots, and a pad that was unplugged leaves a null in its
// place. A source that keeps the first pad object it was given fails here, as it
// would in Chrome.

import type { PadInput } from '../kit/bindings';
import type { GamepadEnvironment, PadState } from '../kit/gamepad';

/** A pad with the standard mapping has 17 buttons and 4 axes. */
const BUTTON_COUNT = 17;

/** Where each button sits in the `buttons` list of a pad with the standard mapping. */
const BUTTON_INDEX: Readonly<Partial<Record<PadInput, number>>> = {
  south: 0,
  east: 1,
  west: 2,
  north: 3,
  'left-bumper': 4,
  'right-bumper': 5,
  'left-trigger': 6,
  'right-trigger': 7,
  select: 8,
  start: 9,
  'left-stick-click': 10,
  'right-stick-click': 11,
  'dpad-up': 12,
  'dpad-down': 13,
  'dpad-left': 14,
  'dpad-right': 15,
};

/** Where the left stick rests when it is pushed all the way. The y axis is negative upward. */
const STICK_POSITION: Readonly<Partial<Record<PadInput, readonly [number, number]>>> = {
  'stick-up': [0, -1],
  'stick-down': [0, 1],
  'stick-left': [-1, 0],
  'stick-right': [1, 0],
};

interface FakePad {
  mapping: string;
  buttons: PadState['buttons'][number][];
  axes: [number, number, number, number];
}

export function createFakeGamepads() {
  /** One entry per pad ever connected, in order. An unplugged pad's entry becomes null. */
  const slots: (FakePad | null)[] = [];
  let forbidden = false;

  const snapshotOf = (pad: FakePad): PadState => {
    return Object.freeze({
      connected: true,
      mapping: pad.mapping,
      buttons: Object.freeze(pad.buttons.map((button) => Object.freeze({ ...button }))),
      axes: Object.freeze([...pad.axes]),
    });
  };

  const environment: GamepadEnvironment = {
    getGamepads() {
      if (forbidden) {
        throw new Error('The fake forbids reading the gamepads.');
      }
      return Object.freeze(slots.map((pad) => (pad === null ? null : snapshotOf(pad))));
    },
  };

  return {
    environment,
    /** A pad appears. `mapping` defaults to 'standard'. */
    connect(options: { mapping?: string } = {}) {
      const pad: FakePad = {
        mapping: options.mapping ?? 'standard',
        buttons: Array.from({ length: BUTTON_COUNT }, () => ({ pressed: false })),
        axes: [0, 0, 0, 0],
      };
      const slot = slots.length;
      slots.push(pad);

      const setStick = (x: number, y: number): void => {
        pad.axes[0] = x;
        pad.axes[1] = y;
      };

      return {
        /** Push a button down, or the stick all the way in a direction. */
        hold(input: PadInput): void {
          const index = BUTTON_INDEX[input];
          if (index !== undefined) {
            pad.buttons[index] = { pressed: true };
            return;
          }
          const position = STICK_POSITION[input];
          if (position !== undefined) {
            setStick(position[0], position[1]);
          }
        },
        /**
         * Let a button go, or let the stick back to its centre. A stick input centres the stick
         * only while the stick is pushed that way: releasing one it is not pushed toward does nothing.
         */
        release(input: PadInput): void {
          const index = BUTTON_INDEX[input];
          if (index !== undefined) {
            pad.buttons[index] = { pressed: false };
            return;
          }
          const position = STICK_POSITION[input];
          if (position !== undefined && pad.axes[0] * position[0] + pad.axes[1] * position[1] > 0) {
            setStick(0, 0);
          }
        },
        /** Put the left stick somewhere. Each value runs from -1 to 1, and y is negative upward. */
        stick: setStick,
        /** Put the right stick somewhere, the same way. */
        rightStick(x: number, y: number): void {
          pad.axes[2] = x;
          pad.axes[3] = y;
        },
        /** Set a trigger's `value` and `pressed` apart. A later `hold` or `release` on it drops the `value`. */
        pull(trigger: 'left-trigger' | 'right-trigger', value: number, pressed: boolean): void {
          pad.buttons[BUTTON_INDEX[trigger]!] = { pressed, value };
        },
        /** The pad is unplugged: its place in the list holds null from now on. */
        disconnect(): void {
          slots[slot] = null;
        },
      };
    },
    /** Make `getGamepads` throw, as a browser that forbids it does. */
    forbid(): void {
      forbidden = true;
    },
  };
}

export type FakeGamepads = ReturnType<typeof createFakeGamepads>;
