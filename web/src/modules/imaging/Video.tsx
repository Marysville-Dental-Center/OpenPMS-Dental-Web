// SPDX-License-Identifier: AGPL-3.0-or-later
// A video of the record. After ControlVideoPlayer.cs: with buttons of its own, as those of the browser would give the file out without a line in
// the log, and with the part that somebody has chosen to play.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useFile } from "../../app/files";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { onPicture } from "../../ui/image-viewer/onPicture";
import { Empty, Failed, Loading } from "../../ui/States";
import { nameOfDocument } from "./DocumentPicture";
import { Slider } from "./Slider";
import { keepSmallOfVideo } from "./smallVideo";
import { playEnd, playStart, timeWords, trimWords } from "./trim";
import styles from "./Video.module.css";

/** So often the page looks where it is while it plays. */
const LOOK = 50;
/** About one frame. */
const FRAME = 33;

/** With a `key` for each document. */
export function Video({ view }: { view: Schemas["DocumentView"] }) {
  const { file, error, isReading, retry } = useFile("getDocumentFile", { Path: { DocNum: view.Document.DocNum ?? 0 } });
  if (isReading) return <Loading>Loading the video</Loading>;
  if (file) return <Player view={view} file={file} />;
  const trouble = troubleOf(error);
  return (
    <Failed title="The video can't be shown" request={trouble.request} onRetry={retry}>
      <p>{[trouble.title, trouble.text].filter(Boolean).join(" ")}</p>
    </Failed>
  );
}

function Player({ view, file }: { view: Schemas["DocumentView"]; file: Blob }) {
  const memory = useQueryClient();
  const video = useRef<HTMLVideoElement>(null);
  const [address, setAddress] = useState<string>();
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [is, setIs] = useState<"opening" | "open" | "unknown">("opening");
  const [isPlaying, setPlaying] = useState(false);
  const [isSlow, setSlow] = useState(false);
  const { TrimStartMs = 0, TrimEndMs = 0 } = view.Adjustments ?? {};
  const start = playStart(TrimStartMs, duration);
  const end = playEnd(TrimEndMs, duration);

  useEffect(() => {
    const now = URL.createObjectURL(file);
    setAddress(now);
    return () => URL.revokeObjectURL(now);
  }, [file]);

  const seek = (to: number) => {
    const now = Math.max(0, Math.min(to, duration));
    if (video.current) video.current.currentTime = now / 1000;
    setPosition(now);
  };
  useEffect(() => {
    if (!isPlaying) return;
    const look = setInterval(() => {
      const element = video.current;
      if (!element) return;
      const now = element.currentTime * 1000;
      setPosition(now);
      if (end === 0 || now < end) return;
      element.pause();
      element.currentTime = end / 1000;
      setPosition(end);
    }, LOOK);
    return () => clearInterval(look);
  }, [isPlaying, end]);

  const open = () => {
    const element = video.current;
    if (!element || is !== "opening") return;
    const length = Number.isFinite(element.duration) ? Math.round(element.duration * 1000) : 0;
    setDuration(length);
    setIs("open");
    const from = playStart(TrimStartMs, length);
    // Its frame can be drawn only once it has gone somewhere, and be it to where it is.
    element.addEventListener("seeked", () => void keepSmallOfVideo(memory, view, element, length), { once: true });
    element.currentTime = from / 1000;
    setPosition(from);
  };
  const toggle = () => {
    const element = video.current;
    if (!element) return;
    if (isPlaying) return element.pause();
    if (position < start || (end > 0 && position >= end - LOOK)) seek(start);
    element.play().catch(() => setPlaying(false));
  };
  const step = (by: number) => {
    video.current?.pause();
    seek(position + by);
  };

  if (is === "unknown")
    return (
      <Empty title="This browser can't play this video">
        <p>{view.Document.FileName}. Download it to play it in another program, or use the Windows app.</p>
      </Empty>
    );
  const why = is === "open" ? undefined : "The video isn't open yet.";
  const trim = trimWords(TrimStartMs, TrimEndMs, duration);
  return (
    <div className={styles.whole}>
      <div className={`${styles.stage} ${onPicture}`}>
        {address && (
          // biome-ignore lint/a11y/useMediaCaption: a video of the record has none
          <video
            ref={video}
            src={address}
            aria-label={nameOfDocument(view)}
            playsInline
            disablePictureInPicture
            disableRemotePlayback
            // Its menu would save the file.
            onContextMenu={(event) => event.preventDefault()}
            onLoadedData={open}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setIs("unknown")}
          />
        )}
      </div>
      <div className={styles.bar}>
        <Button why={why} onPress={toggle}>
          {isPlaying ? "Pause" : "Play"}
        </Button>
        <Button why={why} onPress={() => step(-FRAME)}>
          Back 1 frame
        </Button>
        <Button why={why} onPress={() => step(FRAME)}>
          Forward 1 frame
        </Button>
        <Button
          why={why}
          pressed={isSlow}
          onPress={() => {
            if (video.current) video.current.playbackRate = isSlow ? 1 : 0.5;
            setSlow(!isSlow);
          }}
        >
          Half speed
        </Button>
        <div className={styles.position}>
          <Slider
            name="Position"
            low={0}
            high={Math.max(1, duration)}
            step={100}
            value={position}
            text={`${timeWords(position)} / ${timeWords(duration)}`}
            isFixed={is !== "open"}
            isQuiet
            onValue={seek}
          />
        </div>
        {trim && <p className={styles.trim}>Plays {trim}</p>}
      </div>
    </div>
  );
}
