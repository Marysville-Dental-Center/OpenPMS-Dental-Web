// SPDX-License-Identifier: AGPL-3.0-or-later
// Images that are taken one by one, into no mount: each as it comes.
import type { ImageLine } from "../../../api/helper";
import { onPicture } from "../../../ui/image-viewer/onPicture";
import { Picture, useSingle } from "./Large";
import styles from "./Taking.module.css";
import { isPart } from "./told";
import type { TeethOf } from "./useTeeth";

interface SinglesProps {
  patNum: number;
  images: readonly ImageLine[];
  teeth: ReadonlyMap<string, TeethOf>;
  /** "Teeth 14, 15", as the practice counts them. */
  teethWords: (stored: string) => string;
}

export function Singles({ patNum, images, teeth, teethWords }: SinglesProps) {
  return (
    <div className={`${styles.stage} ${onPicture}`}>
      {images.length === 0 ? (
        <p>Each image shows here as soon as it is taken.</p>
      ) : (
        <ul className={styles.singles}>
          {images.map((one, at) => (
            <li key={one.Image}>
              <One patNum={patNum} line={one} number={at + 1} teeth={teethWords(teeth.get(one.Image)?.teeth ?? "")} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function One({ patNum, line, number, teeth }: { patNum: number; line: ImageLine; number: number; teeth: string }) {
  const image = useSingle(patNum, line.State === "Filed" ? line.DocNum : null);
  return (
    <>
      <span className={styles.order}>{number}</span>
      {image ? (
        <>
          <Picture image={image} label={`Image ${number}`} longest={640} />
          {(isPart(line) || teeth) && (
            <span className={styles.tag}>{[isPart(line) && "Incomplete", teeth].filter(Boolean).join(" · ")}</span>
          )}
        </>
      ) : (
        <span className={styles.tag}>{line.State === "Waits" ? "It waits for a person" : "Filing"}</span>
      )}
    </>
  );
}
