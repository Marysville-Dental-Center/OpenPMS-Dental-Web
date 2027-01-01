// SPDX-License-Identifier: AGPL-3.0-or-later
// One image that was taken, as large as there is room: whoever takes X-rays looks here whether it is good.
import type { ReactNode } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { onPicture } from "../../../ui/image-viewer/onPicture";
import { Loading, Unread } from "../../../ui/States";
import { loadSmaller } from "../pictures";
import { Still } from "../Still";
import { useLoaded } from "../useLoaded";
import styles from "./Taking.module.css";

type Shown = Pick<Schemas["DocumentShown"], "Document" | "ETag">;

/** In points. The card is about 320 wide, on a screen with up to three for each. */
const LONGEST = 1280;

export function Large({ name, about, image, children }: LargeProps) {
  return (
    <section className={styles.large} aria-label="Chosen image">
      <div className={`${styles.still} ${onPicture}`}>
        {image ? (
          <Picture key={image.Document.DocNum} image={image} label={name} />
        ) : (
          <p className={styles.unread}>{about}</p>
        )}
      </div>
      <div className={styles.below}>
        <p>
          <strong>{name}</strong>
          {image && <span className={styles.aboutImage}>{about}</span>}
        </p>
        {children}
      </div>
    </section>
  );
}
interface LargeProps {
  name: string;
  about: string;
  /** Null: it isn't in the chart yet. */
  image: Shown | null;
  /** What can be done with it. */
  children?: ReactNode;
}

export function Picture({
  image: { Document, ETag },
  label,
  longest = LONGEST,
}: {
  image: Shown;
  label: string;
  longest?: number;
}) {
  const picture = useLoaded(
    (signal) => loadSmaller(Document.DocNum ?? 0, { signal, background: true }, { longest }),
    ETag,
    { keepsLast: true },
  );
  if (picture.is === "waiting") return <Loading>Loading the image</Loading>;
  if (picture.is === "failed") return <Unread onRetry={picture.again}>The picture couldn't be read.</Unread>;
  return <Still picture={picture.value} document={Document} label={label} />;
}

/** One that is in no mount, by its number. */
export function useSingle(patNum: number, docNum: number | null): Shown | null {
  const { data } = useApi(
    "getDocumentView",
    { Path: { DocNum: docNum ?? 0 } },
    { isOn: docNum !== null, shown: { PatNums: [patNum] } },
  );
  const view = docNum === null ? undefined : data?.data;
  return view?.Document.DocNum === docNum && view?.Document.PatNum === patNum ? view : null;
}
