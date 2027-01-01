// SPDX-License-Identifier: AGPL-3.0-or-later
// For the made-up web server: the views to take again, the earlier pictures of them, and where a photo goes that was just taken.
import { crc32, deflateSync } from "node:zlib";
import { File, needs, pass, routes } from "../../../../../dev/world.mjs";
import { imagesAnswer, savesOf } from "../../made-up/images.mjs";
import { mouth } from "./mouth.mjs";

export const looks = ["/patients/912/camera", "/patients/911/camera"];

/** A PNG with colors. */
function png(width, height, colors) {
  const part = (name, data) => {
    const named = Buffer.concat([Buffer.from(name, "latin1"), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(named));
    return Buffer.concat([length, named, sum]);
  };
  const head = Buffer.from([0, 0, width >> 8, width & 255, 0, 0, height >> 8, height & 255, 8, 2, 0, 0, 0]);
  const rows = Buffer.alloc(height * (1 + width * 3));
  for (let j = 0; j < height; j++)
    rows.set(colors.subarray(j * width * 3, (j + 1) * width * 3), j * (1 + width * 3) + 1);
  const begin = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([begin, part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]);
}

/** Of Ines Demo, for whom photos were taken half a year ago. */
const earlier = ["Front", "Left", "Right"].map((Label, at) => ({
  DocNum: 912003 + at * 1000,
  Label,
  DocCategory: 103,
  DateCreated: "2026-05-14T09:10:00-07:00",
  IsFlipped: false,
  DegreesRotated: 0,
}));

export function begin(world) {
  const saves = savesOf(world);
  const filed = new Map();
  return routes({
    "GET /imagesmodules/{}": ({ nums: [PatNum], given }) => {
      if (![given.Parts].flat().join().includes("Capture")) return pass;
      const module = imagesAnswer("GET", new URL(`http://x/api/v1/imagesmodules/${PatNum}`), world.patients);
      if (!module) return pass;
      return { ...module, Capture: { ProvNumRadiograph: null, Views: PatNum === 912 ? earlier : [] } };
    },
    "GET /documents/{}/File": ({ nums: [DocNum], query }) => {
      const at = earlier.findIndex((one) => one.DocNum === DocNum);
      if (query.get("Drawn") !== "View" || at < 0) return pass;
      return new File("image/png", png(800, 600, mouth(800, 600, { seed: at + 1 })));
    },
    // The photo goes beside the slots. What its description becomes the API writes, and not this.
    "POST /mounts/{}/Retake": ({ nums, session, given: { Document } }) =>
      saves["POST /mounts/{}/Place"]({ nums, session, given: { Gesture: "Unmount", Document } }),
    "POST /documents/Captures": ({ session, answer, given }) => {
      needs(session, "ImageCreate");
      const before = filed.get(given.CaptureKey);
      if (before) return { ...before, IsRepeated: true };
      const [{ FileKey, DocCategory }] = given.Images;
      const { FileName } = saves["POST /documents/Files"]({ given: { FileKey } });
      const { PatNum, Description, DateCreated, DegreesRotated, IsFlipped, ImgType, MountItemNum } = given;
      const fields = { PatNum, FileName, DocCategory, DateCreated, DegreesRotated, IsFlipped, ImgType };
      const Document = saves["POST /documents"]({
        ...{ session, answer },
        given: { ...fields, ...(Description && { Description }), ...(MountItemNum && { MountItemNum }) },
      });
      const body = { CaptureKey: given.CaptureKey, Document, IsRepeated: false };
      filed.set(given.CaptureKey, body);
      return body;
    },
  });
}
