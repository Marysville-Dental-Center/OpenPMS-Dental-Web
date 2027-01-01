// SPDX-License-Identifier: AGPL-3.0-or-later
// Sounds of messages: WAV files as text, which the Windows app plays as well (FormRecordAudio.cs).

export const isWav = (bytes: Uint8Array): boolean => {
  const word = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  return bytes.length > 44 && word(0) === "RIFF" && word(8) === "WAVE";
};

export function bytesOf(base64: string): Uint8Array<ArrayBuffer> | null {
  try {
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let at = 0; at < text.length; at++) bytes[at] = text.charCodeAt(at);
    return bytes;
  } catch {
    return null;
  }
}

/** One voice, 16 bits: what each program can play. `samples` are from -1 to 1. */
export function wavOf(samples: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const word = (at: number, text: string) => {
    for (let one = 0; one < 4; one++) view.setUint8(at + one, text.charCodeAt(one));
  };
  word(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  word(8, "WAVE");
  word(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (const [at, one] of samples.entries()) view.setInt16(44 + at * 2, Math.max(-1, Math.min(1, one)) * 0x7fff, true);
  return bytes;
}

/** So many for each second: enough for words, and small. */
const rate = 16_000;
/** What the microphone gave, as a WAV file. */
export async function recordedAsWav(recorded: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const context = new OfflineAudioContext(1, 1, rate);
  // It gives it in the context's own rate.
  const sound = await context.decodeAudioData(await recorded.arrayBuffer());
  return wavOf(sound.getChannelData(0), rate);
}

/** A longer one would be sent to each computer with each change. */
export const longest = 30;

/** Begins to record; the answer ends it, and gives what was recorded. The microphone is let go in any case. */
export async function record(): Promise<() => Promise<Blob>> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const pieces: Blob[] = [];
  recorder.ondataavailable = ({ data }) => pieces.push(data);
  const ended = new Promise<Blob>((done) => {
    recorder.onstop = () => {
      for (const track of stream.getTracks()) track.stop();
      done(new Blob(pieces, { type: recorder.mimeType }));
    };
  });
  recorder.start();
  return () => {
    if (recorder.state !== "inactive") recorder.stop();
    return ended;
  };
}
