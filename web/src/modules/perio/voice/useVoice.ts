// SPDX-License-Identifier: AGPL-3.0-or-later
// Voice Charting for the page: the microphone, the practice's transcription computer, and the API that reads what was said.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ask, onSession } from "../../../api/client";
import { listen, microphoneTrouble } from "../../../app/dictation/microphone";
import { useDictationSettings } from "../../../app/dictation/settings";
import { useRights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import type { Keeper } from "../saving";
import { type Parts, PerioVoice, words } from "./session";

const wait = (milliseconds: number) => new Promise<void>((done) => setTimeout(done, milliseconds));
/** Two pictures later what was entered is on the screen. A page that isn't seen draws none. */
const seen = () =>
  document.hidden
    ? Promise.resolve()
    : new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/** Only a voice of this computer: others send the words, which are the patient's numbers, to a company. */
async function say(text: string): Promise<boolean> {
  const voice = globalThis.speechSynthesis?.getVoices().find((one) => one.localService && one.lang.startsWith("en"));
  if (!voice) return false;
  const speech = new SpeechSynthesisUtterance(text);
  speech.voice = voice;
  const isSaid = await new Promise<boolean>((done) => {
    speech.onend = () => done(true);
    speech.onerror = () => done(false);
    speechSynthesis.speak(speech);
  });
  // The last sound is let go by before the microphone opens again.
  await wait(300);
  return isSaid;
}

/** Two short tones, up as it begins and down as it ends. */
function tone(is: "started" | "ended"): void {
  if (typeof AudioContext === "undefined") return;
  const context = new AudioContext();
  const volume = context.createGain();
  volume.gain.value = 0.08;
  volume.connect(context.destination);
  (is === "started" ? [660, 880] : [660, 440]).forEach((pitch, at) => {
    const sound = context.createOscillator();
    sound.frequency.value = pitch;
    sound.connect(volume);
    sound.start(context.currentTime + at * 0.14);
    sound.stop(context.currentTime + at * 0.14 + 0.1);
  });
  setTimeout(() => void context.close().catch(() => {}), 600);
}

async function transcriber(): Promise<string> {
  const { data } = await ask("getSpeechTranscriber", {});
  const why = { Offline: words.offline, PausedForOtherProgram: words.busy, Loading: words.loading };
  return why[data.State as keyof typeof why] ?? "";
}

/** `onLost`: the page is left while words are on their way. */
export function useVoice(
  keeper: Keeper,
  does: Pick<Parts, "skip" | "addExam" | "today" | "showToday">,
  onLost: () => void,
): { voice: PerioVoice; blocked: Blocked } {
  const now = useRef({ does, onLost });
  now.current = { does, onLost };
  const [voice] = useState(
    () =>
      new PerioVoice(keeper, {
        listen,
        microphoneTrouble,
        transcribe: async (Audio, signal) =>
          (await ask("transcribeSpeechPhrase", { Body: { Audio, Vocabulary: "PerioChart" } }, { signal })).data.Text,
        read: async (Body, signal) => (await ask("readPerioPhrase", { Body }, { signal })).data,
        transcriber,
        skip: (teeth) => now.current.does.skip(teeth),
        addExam: (isCopy) => now.current.does.addExam(isCopy),
        today: () => now.current.does.today(),
        showToday: () => now.current.does.showToday(),
        say,
        hush: () => globalThis.speechSynthesis?.cancel(),
        tone,
        seen,
        isCovered: () => document.querySelector("dialog[open]") !== null,
      }),
  );
  useEffect(() => {
    // Nothing is entered after a sign-out, and nobody is listened to.
    const end = onSession((session) => {
      if (!session) voice.leave();
    });
    return () => {
      end();
      if (voice.leave()) now.current.onLost();
      voice.dispose();
    };
  }, [voice]);
  const { settings } = useDictationSettings();
  const { missing } = useRights();
  const isOff = settings !== undefined && !settings.isOn;
  return { voice, blocked: isOff ? { why: turnedOff } : missing("SpeechDictate") };
}
const turnedOff = "Dictation is turned off. An administrator turns it on in Setup > Chart > Dictation.";
export const useShown = (voice: PerioVoice) => useSyncExternalStore(voice.watch, () => voice.shown);
