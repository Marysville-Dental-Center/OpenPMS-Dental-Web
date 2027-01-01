// SPDX-License-Identifier: AGPL-3.0-or-later
// The camera of a tablet, a phone or a computer. What it can do is asked of the browser itself and never guessed from the name of a device: a browser
// with `ImageCapture` gives the photo of the camera's own sensor, any other the largest picture of its film. Both come upright or say how they lie.
import { NotReadable, type Photo, readJpeg, upright } from "./jpeg";

/** Not in the browser's types yet, nor in every browser. */
interface ImageCapture {
  getPhotoCapabilities: () => Promise<{ imageWidth?: { max: number }; imageHeight?: { max: number } }>;
  takePhoto: (settings?: { imageWidth: number; imageHeight: number }) => Promise<Blob>;
}
type NewCapture = new (track: MediaStreamTrack) => ImageCapture;
const captureOf = (): NewCapture | undefined => (globalThis as { ImageCapture?: NewCapture }).ImageCapture;

/** So long it may take, in milliseconds. Some cameras never answer, and then the picture of the film counts. */
const patience = 6_000;

export interface Camera {
  stream: MediaStream;
  /** As the browser calls it; for the security log. */
  name: string;
  deviceId: string;
  /** `film`: the element that shows it, whose picture is the reserve. */
  take: (film: HTMLVideoElement) => Promise<Photo>;
  stop: () => void;
}

const within = <T>(time: number, work: Promise<T>): Promise<T> =>
  new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error("The camera doesn't answer.")), time);
    work.then(done, fail).finally(() => clearTimeout(timer));
  });

function drawn(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  canvas.getContext("2d")?.drawImage(source, 0, 0, width, height);
  return canvas;
}
/** Packed here, where there is no photo of the camera's own. */
function packed(canvas: HTMLCanvasElement): Promise<Photo> {
  const { width, height } = canvas;
  return new Promise((done, fail) =>
    canvas.toBlob(
      (file) => (file && width > 0 ? done({ file, lie: upright, width, height }) : fail(new NotReadable("No picture"))),
      "image/jpeg",
      0.95,
    ),
  );
}

/** As it was given, without its notes. What is no JPEG, or can't be read as one, the browser opens, and it is packed here. */
export async function photoOf(given: Blob): Promise<Photo> {
  try {
    return readJpeg(new Uint8Array(await given.arrayBuffer()));
  } catch (error) {
    if (!(error instanceof NotReadable)) throw error;
    const picture = await createImageBitmap(given);
    try {
      return await packed(drawn(picture, picture.width, picture.height));
    } finally {
      picture.close();
    }
  }
}

/** The same photo, turned upright by drawing it: for a layout that flips by itself what must not be flipped. */
export async function redrawn(photo: Photo): Promise<Photo> {
  const { lie, width, height } = photo;
  const picture = await createImageBitmap(photo.file, { imageOrientation: "none" });
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const context = canvas.getContext("2d");
  context?.translate(width / 2, height / 2);
  context?.rotate((lie.turn * Math.PI) / 180);
  context?.scale(lie.isFlipped ? -1 : 1, 1);
  context?.drawImage(picture, -picture.width / 2, -picture.height / 2);
  picture.close();
  return packed(canvas);
}

async function ownPhoto(Capture: NewCapture, track: MediaStreamTrack): Promise<Photo> {
  const capture = new Capture(track);
  const can = await capture.getPhotoCapabilities().catch(() => null);
  const [imageWidth, imageHeight] = [can?.imageWidth?.max ?? 0, can?.imageHeight?.max ?? 0];
  const given =
    imageWidth > 0 && imageHeight > 0
      ? // Some say a size and refuse it then.
        await capture.takePhoto({ imageWidth, imageHeight }).catch(() => capture.takePhoto())
      : await capture.takePhoto();
  return photoOf(given);
}

/** Asks the person, the first time. Throws what the browser says, for `troubleWith`. */
export async function openCamera(deviceId: string | null): Promise<Camera> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("No camera for web pages", "NotSupportedError");
  const Capture = captureOf();
  // The film is for looking only where the photo comes from the sensor: then a smaller one runs more smoothly.
  const [width, height] = Capture ? [1920, 1440] : [4096, 3072];
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }),
      width: { ideal: width },
      height: { ideal: height },
    },
  });
  const [track] = stream.getVideoTracks();
  if (!track) throw new DOMException("No picture", "NotFoundError");
  return {
    stream,
    name: track.label,
    deviceId: track.getSettings().deviceId ?? "",
    take: async (film) => {
      const reserve = drawn(film, film.videoWidth, film.videoHeight);
      if (Capture) {
        try {
          return await within(patience, ownPhoto(Capture, track));
        } catch {
          // The film's picture, from the moment of the press.
        }
      }
      return packed(reserve);
    },
    stop: () => {
      for (const one of stream.getTracks()) one.stop();
    },
  };
}

/** Their names are there only after the person has said yes. */
export async function cameras(): Promise<{ id: string; name: string }[]> {
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  return all
    .filter(({ kind, deviceId }) => kind === "videoinput" && deviceId)
    .map(({ deviceId, label }, at) => ({ id: deviceId, name: label || `Camera ${at + 1}` }));
}

export interface Trouble {
  title: string;
  text: string;
}
export function troubleWith(error: unknown): Trouble {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError":
      return {
        title: "The browser doesn't let this page use the camera",
        text: "Allow the camera at the left end of the address bar or in the browser's settings, then press Retry. On a tablet or a phone the device's own settings may have to allow it for the browser too.",
      };
    case "NotFoundError":
    case "OverconstrainedError":
      return { title: "No camera was found", text: "Plug it in, then press Retry." };
    case "NotReadableError":
    case "AbortError":
      return {
        title: "The camera doesn't start",
        text: "Another program may have it. Close that one, then press Retry.",
      };
    case "NotSupportedError":
      return {
        title: "This browser has no camera for web pages",
        text: "Take the photos in another browser, or bring them in with Import in Imaging.",
      };
    default:
      return { title: "The camera doesn't start", text: "Press Retry." };
  }
}
