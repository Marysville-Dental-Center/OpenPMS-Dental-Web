// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page says at each word of the helper (docs/helper.md, "What the person sees"). Each failure after which an exposure may have been begins
// with "Do not expose", as the first thing that people do is to repeat it. "Ready" stands here once, for the sensor that says so itself.
import type { Failure, ImageLine, StateLine } from "../../../api/helper";
import type { Told } from "./told";

export type Way = "SameImage" | "GoOn" | "EndPart";

export interface Said {
  kind: "calm" | "danger";
  /** What is read first: "Do not expose." */
  first?: string;
  words: string;
  /** What stands out before the words, as a sign. */
  mark?: string;
  /** What one should know or do, a sentence each. */
  more: readonly string[];
  /** Buttons, the first of them first. At most one is filled. */
  ways: readonly { does: Way; words: string; kind?: "primary" | "danger" }[];
  /** What else helps: the images that wait, or to bring a file into the slot. */
  links: readonly ("waiting" | "import")[];
  /** Another text, or the same for another reason: then it is read out. */
  key: string;
  /** Nobody knows when somebody will look: it is read out again and again. */
  isUrgent?: boolean;
}

const say = (key: string, words: string, more: Partial<Said> = {}): Said => ({
  kind: more.first ? "danger" : "calm",
  words,
  more: [],
  ways: [],
  links: [],
  key,
  ...more,
});

const again = "Do not expose again";
const never = "Do not expose.";
const goOn = { does: "GoOn", words: "Go on without it" } as const;
const ask = { does: "SameImage", words: "Ask for the image again", kind: "primary" } as const;

/** As a part of a sentence. */
const reasons: Record<string, string> = {
  NoSensor: "the sensor isn't there",
  InUse: "another program uses the sensor",
  NoDriver: "this computer has no software for this sensor",
  NotOpened: "it couldn't be made ready",
  SettingsRefused: "it didn't take its settings",
  NoImage: "no image came",
  Closed: "its window was closed",
  Broken: "the image was on its way and didn't arrive",
  Unreadable: "the image couldn't be read for certain. The next ones are taken with 8 bits",
  Crashed: "it stopped by itself",
  NothingToGive: "it has no image to hand over again",
  DiskFull: "this computer's disk is full",
};
const reasonOf = (why: Failure, code: number | null) =>
  `${reasons[why] ?? `"${why}"`}${code === null ? "" : ` (its number for it: ${code})`}`;

/** Where nothing was exposed: no alarm. */
const quiet: Record<string, { words: string; more?: string }> = {
  NoSensor: { words: "The sensor isn't there", more: "Look at its cable, and whether another program uses it." },
  InUse: { words: "Another program uses the sensor", more: "Close it, then try again." },
  NoDriver: {
    words: "This computer has no software for this sensor",
    more: "It is installed by whoever looks after the computers.",
  },
  NotOpened: { words: "The sensor's software couldn't be opened" },
  SettingsRefused: {
    words: "The sensor's software didn't take its settings",
    more: "Somebody must look at them in Setup.",
  },
  Closed: { words: "The window of the sensor's software was closed" },
  Crashed: { words: "The sensor's software stopped by itself" },
  DiskFull: {
    words: "This computer's disk is full",
    more: "No image could be kept, so none is taken. Whoever looks after the computers can make room.",
  },
};

interface Where {
  /** Of the slot that the words are about; null for single images. */
  slot: number | null;
  /** So many slots the mount has. */
  of: number;
  /** The slot has its image by now: a person has brought it there. */
  isFilled: boolean;
  /** Nothing is waited for but an extra: its number, and the empty slots that are left. */
  extra?: { number: number; left: readonly number[] } | null;
}

function failed(state: Extract<StateLine, { State: "Failed" }>, { slot, isFilled }: Where): Said {
  const { Why, Code, MayHold, MayBeExposed, CanAskAgain, Take } = state;
  const key = `${Take} ${Why} ${MayHold} ${CanAskAgain}`;
  const forSlot = slot === null ? "" : ` for slot ${slot}`;
  const without = isFilled
    ? `Slot ${slot} has its image now, so it isn't taken again.`
    : slot === null
      ? "Without it, the image would have to be taken again."
      : `Without it, slot ${slot} would have to be exposed again.`;
  const on = isFilled ? { ...goOn, words: "Go on" } : goOn;
  if (Why === "NotStored")
    return say(key, "The image couldn't be saved.", {
      first: never,
      more: [
        "To give it up, use the helper's window on this computer. The sensor's software won't hand the image over again after that.",
      ],
      // Whatever is sent means this then.
      ways: [{ does: "GoOn", words: "Try again", kind: "primary" }],
    });
  if (Why === "Silent")
    return say(key, "The sensor's software doesn't answer.", {
      first: never,
      more: ["Wait a while first: it may still answer."],
      ways: [{ does: "EndPart", words: "End it; an image it holds may be lost", kind: "danger" }],
      isUrgent: true,
    });
  if (Why === "HandedOver")
    return say(key, "The sensor's software has handed earlier images over again.", {
      first: `${again} yet.`,
      more: [
        "Each may be of the patient before, so somebody must look. Place the one that is missing beside this; the others stay under Unassigned Captures.",
        ...(MayHold ? [`The sensor's software may still hold an image${forSlot}.`] : []),
        without,
      ],
      ways: [...(CanAskAgain && MayHold ? [{ does: ask.does, words: ask.words }] : []), on],
      links: ["waiting"],
    });
  if (Why === "Incomplete")
    return say(key, "The image is incomplete, and the sensor's software may still hold the whole one.", {
      first: never,
      more: [
        ...(CanAskAgain
          ? []
          : [
              "Look for it in the sensor's own software on this computer. If it is there, save it there and import it here.",
            ]),
        `What came is kept${slot === null ? "" : ` and goes into slot ${slot}`}, so nothing is exposed again by itself.`,
      ],
      ways: [...(CanAskAgain ? [ask] : []), { ...goOn, words: "Go on" }],
      links: CanAskAgain ? [] : ["import"],
    });
  if (MayHold)
    return CanAskAgain
      ? say(key, `The sensor's software may still hold an image${forSlot}.`, {
          first: never,
          more: [without],
          ways: [ask, on],
        })
      : say(key, `The sensor's software may still hold an image${forSlot}.`, {
          first: never,
          more: [
            "Look for it in the sensor's own software on this computer. If it is there, save it there and import it here.",
            without,
          ],
          // Neither is filled, so that nobody goes on by habit.
          ways: [on],
          links: ["import"],
        });
  if (MayBeExposed)
    return say(key, `The sensor's software ended without an image: ${reasonOf(Why, Code)}.`, {
      first: `${again} until you have looked at it.`,
      ways: [...(CanAskAgain ? [ask] : []), { does: "GoOn", words: isFilled ? "Go on" : "Try again" }],
    });
  const known = quiet[Why];
  return say(key, `${known?.words ?? `The sensor's software ended: ${reasonOf(Why, null)}`}.`, {
    more: [known?.more, Code === null ? undefined : `Its number for it: ${Code}.`].filter((one) => one !== undefined),
    ways: [{ does: "GoOn", words: "Try again", kind: "primary" }],
  });
}

const goesOn = "Each further exposure is kept beside the mount, until you press End.";

/** After the last slot. That the sensor still waits must not be missed, and never be said when it doesn't: an exposure would be for nothing. */
function forExtra(state: StateLine, { number, left }: NonNullable<Where["extra"]>, key: string): Said | null {
  const slots = new Intl.ListFormat("en-US").format(left.map(String));
  const head =
    left.length === 0
      ? "Each slot is taken."
      : left.length === 1
        ? `Only slot ${slots} is still empty.`
        : `Only slots ${slots} are still empty.`;
  const more = [goesOn, ...(left.length === 0 ? [] : ["To take an empty slot, click it."])];
  if (state.State === "Opening")
    return say(`${key} ${head}`, `${head} Wait: the sensor's software starts once more, for Extra ${number}`, { more });
  if (state.State !== "Ready") return null;
  return state.SaysSo
    ? say(`${key} itself ${head}`, `${head} The sensor is ready for Extra ${number}`, { mark: "Still ready", more })
    : say(`${key} ${head}`, `${head} The sensor's software is open and waits for the exposure of Extra ${number}`, {
        mark: "Still waiting for X-rays",
        more,
      });
}

function inState(state: StateLine, where: Where): Said {
  const { slot, of } = where;
  const at = slot === null ? "" : ` Slot ${slot} of ${of}`;
  const key = `${state.Take} ${state.State}`;
  const extra = where.extra && forExtra(state, where.extra, key);
  if (extra) return extra;
  switch (state.State) {
    case "Opening":
      return say(key, "Starting the sensor's software");
    case "Ready":
      return state.SaysSo
        ? say(`${key} itself`, `The sensor is ready.${at}`)
        : say(key, `The sensor's software is open, waiting for the exposure.${at}`);
    case "Receiving":
      return say(key, "Receiving the image");
    case "Storing":
      return say(key, "Saving the image on this computer");
    case "AllTaken":
      return say(key, "Each slot that was asked for is taken. The sensor isn't ready any more", {
        more: [
          "The helper on this computer is an older one: for more X-rays begin a new series. An image that is to be taken again: press Retake.",
        ],
      });
    case "Stopping":
      return say(key, "Waiting for the sensor's software to finish. The sensor isn't ready now");
    case "EndWaits":
      return state.WasAsked
        ? say(`${key} asked`, "If an exposure was just taken, wait until it appears. Then press End once more.", {
            first: never,
          })
        : say(key, "This series is over. Press End.", { first: never });
    case "Failed":
      return failed(state, where);
  }
  // A state that came later with the helper. Nobody is told to go on.
  return say(`${key} ${(state as { State: string }).State}`, "Look at the helper's window on this computer.", {
    first: never,
  });
}

/** The image is in the chart, and only this is missing there. */
export const lacksWord =
  'It is in the chart, but its description doesn\'t say so: type "Incomplete image" there, in Item Info.';

/** Of an image with rows missing, as the Windows app says it. It stays until somebody has done something about it. */
export function incompleteWords(line: ImageLine): { first: string; words: string } {
  const { Slot, MissingRows, Extra } = line;
  const many =
    MissingRows === null
      ? "nobody knows how many rows are"
      : MissingRows === 1
        ? "1 row is"
        : `${MissingRows} rows are`;
  return {
    first: `Do not expose ${Slot ? `slot ${Slot.Number} ` : ""}again${Extra ? ` for Extra ${Extra}` : ""} before the dentist has looked at it.`,
    words: `The image is incomplete: ${many} missing.${line.State === "Filed" && line.LacksWord ? ` ${lacksWord}` : ""}`,
  };
}

/** What was so when the connection broke, as the past. Never "ready". */
const before: Record<StateLine["State"], string> = {
  Opening: "the sensor's software was being started",
  Ready: "it was waiting for the exposure",
  Receiving: "an image was coming",
  Storing: "an image was being saved",
  AllTaken: "each slot was taken",
  Stopping: "it was waiting for the sensor's software to finish",
  EndWaits: "the series was over",
  Failed: "something had gone wrong",
};

const notBegun: Record<string, string> = {
  Busy: "X-rays are being taken on this computer already, perhaps in another window or by another person.",
  TooLate: "The helper got word too late. Start once more.",
  DiskFull:
    "This computer's disk is nearly full, so no image could be kept. Whoever looks after the computers can make room.",
};

/** All that the page says about the series as it is. `where` belongs to the slot of the state. */
export function saidOf(told: Told, where: Where): Said {
  const { now, isNow, link } = told;
  if (now?.Is === "Over") return say("over", "The series is over. The sensor isn't ready any more");
  if (now?.Is === "NotBegun")
    return say("not begun", "The series wasn't begun. Nothing was exposed", { more: [notBegun[now.Why] ?? now.Why] });
  if (now?.Is === "Gone")
    return say("gone", "This page has lost the series.", {
      first: never,
      more: [
        "You were signed out, the web server was started anew, or another series was begun. Look at the helper's window on this computer, and press End there.",
        "What was taken is kept. What isn't in the chart waits under Unassigned Captures.",
      ],
      links: ["waiting"],
    });
  if (isNow && now) return inState(now, where);
  if (link === "opening" || (link === "open" && told.hasHelper !== false))
    return say("waits", "Asking the helper how things stand", now ? { more: [lastHeard(now)] } : {});
  const isDanger = now?.State === "Failed" || now?.State === "EndWaits" || now?.State === "Receiving";
  const held = now && isDanger ? inState(now, where) : undefined;
  return say(`no connection ${held?.key ?? ""}`, "No connection.", {
    ...(held && { kind: "danger", first: held.first ?? never }),
    more: [
      "The series goes on: look at the helper's window on this computer. What is taken is kept there and filed when the connection is back.",
      ...(held?.first ? [held.words] : []),
      ...(now ? [lastHeard(now)] : []),
    ],
  });
}
const lastHeard = (state: StateLine) =>
  `Last heard${state.Slot ? ` of slot ${state.Slot.Number}` : ""}: ${before[state.State] ?? "something else"}.`;

/** What is pressed can't be helped while this is so. Undefined: it can. */
export const whyNotNow = (told: Told): string | undefined =>
  told.now?.Is !== "State"
    ? "No series is running."
    : !told.isNow
      ? "No connection. Use the helper's window on this computer."
      : undefined;
