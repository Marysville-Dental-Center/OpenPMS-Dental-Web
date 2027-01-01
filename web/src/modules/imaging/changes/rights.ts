// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may change an image or a mount. The API decides; this says beforehand why a button can't be used. After the Windows app
// (ImageSignaturePermissions.cs, ControlImageDisplay.cs).
import type { Schemas } from "../../../api/types";
import type { Permission, Rights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import { dayOf } from "../categories";

export const NOT_YET = "Not here yet: use the Windows app.";

type Document = Schemas["Document"];
type Missing = Rights["missing"];
type Dated = Pick<Document, "DateCreated">;

/** A chart letter is signed in a way of its own and is no image. */
export const isSigned = ({ Signature, ChartLetterStatus = 0 }: Document): boolean =>
  ChartLetterStatus === 0 && Boolean(Signature);

const isBlocked = ({ needs, why }: Blocked) => Boolean(needs || why);

function both(missing: Missing, permission: Permission, dated: Dated, documents: readonly Document[]): Blocked {
  const first = missing(permission, { day: dayOf(dated) || undefined });
  if (isBlocked(first) || !documents.some(isSigned)) return first;
  return missing("SignedImageEdit");
}

/** To change how an image looks, lies or is described. */
export const toEdit = (missing: Missing, document: Document): Blocked =>
  both(missing, "ImageEdit", document, [document]);

/**
 * To change its details. Of one that somebody made in the last hour the right to make it is enough. Who made it only the API knows, so for one
 * of today it is asked.
 */
export const toDescribe = (missing: Missing, document: Document, today: string): Blocked =>
  dayOf(document) === today && !isSigned(document) && !isBlocked(missing("ImageCreate"))
    ? {}
    : toEdit(missing, document);

/** To write its note and to sign it. No right to change the image is needed for that. A chart letter is signed in the Chart. */
export const toSign = (missing: Missing, document: Document): Blocked =>
  document.ChartLetterStatus
    ? { why: "A chart letter is signed in the Chart." }
    : missing(isSigned(document) ? "SignedImageEdit" : "ImageSignatureCreate", { day: dayOf(document) || undefined });

/** To move images in a mount or to draw on it: the day of the mount counts, and each image that is concerned. */
export const toEditMount = (missing: Missing, mount: Dated, documents: readonly Document[]): Blocked =>
  both(missing, "ImageEdit", mount, documents);

export const toDelete = (missing: Missing, document: Document): Blocked =>
  both(missing, "ImageDelete", document, [document]);

/** A whole mount: its own day counts, and each signed image in it. An empty one is nobody's loss. */
export const toDeleteMount = (missing: Missing, mount: Dated, documents: readonly Document[]): Blocked =>
  documents.length === 0 ? {} : both(missing, "ImageDelete", mount, documents);

/** To another patient: the first one loses it, and the other one gets a new image. `deleting`: what stands in the way of deleting it here. */
export function toMove(missing: Missing, deleting: Blocked): Blocked {
  const create = missing("ImageCreate");
  return isBlocked(create) ? create : deleting;
}

/** The new image needs a right of its own, and the old one is moved out of its slot. */
export function toRetake(missing: Missing, mount: Dated, document: Document): Blocked {
  const create = missing("ImageCreate");
  return isBlocked(create) ? create : toEditMount(missing, mount, [document]);
}
