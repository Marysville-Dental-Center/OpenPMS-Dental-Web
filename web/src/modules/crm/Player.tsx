// SPDX-License-Identifier: AGPL-3.0-or-later
// Plays a voicemail or a call's recording, at the foot of whichever page of the CRM one is on. The sound is fetched when somebody presses
// Play, kept as long as it plays, and nowhere else.
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, api } from "../../api/client";
import { useTell } from "../../app/notice";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import styles from "./Crm.module.css";
import { wordsFor } from "./parts";

export type Sound = { voicemail: number } | { call: number };

interface Player {
  play: (sound: Sound, name: string) => void;
  /** What is being fetched or plays, by `keyOf`. */
  now: string | null;
  isLoading: boolean;
}
const Context = createContext<Player | null>(null);
const keyOf = (sound: Sound): string => JSON.stringify(sound);

/** Nothing where a call was never recorded. */
async function fetchSound(sound: Sound, signal: AbortSignal): Promise<Blob | undefined> {
  if ("voicemail" in sound)
    return await api("getCommVoicemailAudio", { Path: { VoicemailNum: sound.voicemail } }, { signal });
  const Path = { CallNum: sound.call };
  const { HasRecording } = await api("getCommCall", { Path }, { signal });
  return HasRecording ? await api("getCommCallRecording", { Path }, { signal }) : undefined;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const tell = useTell();
  const [playing, setPlaying] = useState<{ key: string; name: string; address?: string } | null>(null);
  const last = useRef<{ control: AbortController; address?: string } | null>(null);
  const stop = useCallback(() => {
    last.current?.control.abort();
    if (last.current?.address) URL.revokeObjectURL(last.current.address);
    last.current = null;
    setPlaying(null);
  }, []);
  useEffect(() => stop, [stop]);
  const play = useCallback(
    async (sound: Sound, name: string) => {
      stop();
      const mine: { control: AbortController; address?: string } = { control: new AbortController() };
      last.current = mine;
      const key = keyOf(sound);
      setPlaying({ key, name });
      try {
        const data = await fetchSound(sound, mine.control.signal);
        if (last.current !== mine) return;
        if (!data) {
          stop();
          tell({ kind: "warning", text: "This call has no recording." });
          return;
        }
        mine.address = URL.createObjectURL(data);
        setPlaying({ key, name, address: mine.address });
      } catch (error) {
        if (last.current !== mine) return;
        stop();
        const isGone = error instanceof ApiError && error.status === 404;
        tell({ kind: "danger", text: isGone ? "The phone system no longer has this recording." : wordsFor(error) });
      }
    },
    [stop, tell],
  );
  const player = useMemo<Player>(
    () => ({
      play: (sound, name) => void play(sound, name),
      now: playing?.key ?? null,
      isLoading: playing !== null && !playing.address,
    }),
    [play, playing],
  );
  return (
    <Context value={player}>
      {children}
      {playing?.address && (
        <section className={styles.player} aria-label="Playing">
          <strong>{playing.name}</strong>
          {/* biome-ignore lint/a11y/useMediaCaption: what was said stands in the list, where the phone system wrote it down */}
          <audio
            src={playing.address}
            controls
            controlsList="nodownload"
            autoPlay
            onError={() => {
              stop();
              tell({ kind: "danger", text: "This browser can't play the recording." });
            }}
          />
          <Button kind="subtle" icon="close" iconOnly onPress={stop}>
            Stop
          </Button>
        </section>
      )}
    </Context>
  );
}

/** Beside a voicemail or a call. Listening to calls wants a permission of its own. */
export function PlayButton({ sound, name }: { sound: Sound; name: string }) {
  const player = use(Context);
  const { missing } = useRights();
  if (!player) return null;
  const isMine = player.now === keyOf(sound);
  return (
    <Button
      kind="subtle"
      busy={isMine && player.isLoading}
      {...("call" in sound && missing("CallRecordingListen"))}
      onPress={() => player.play(sound, name)}
    >
      Play
    </Button>
  );
}

export function usePlayer(): Player["play"] {
  return use(Context)?.play ?? (() => {});
}
