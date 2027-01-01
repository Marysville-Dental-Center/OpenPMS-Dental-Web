// SPDX-License-Identifier: AGPL-3.0-or-later
// The strip along the lower edge: the images of those categories that the practice shows in the Chart.
import { useEffect, useRef, useState } from "react";
import { ask } from "../../api/client";
import { Link } from "../../app/Link";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import styles from "./Chart.module.css";
import type { Lists } from "./lists";
import { categoriesOf, keyOfPicture, type Picture, picturesOf } from "./pictures";
import { type Chart, dayOf } from "./rows";

export function Pictures({
  chart,
  lists,
  open,
  onOpen,
}: {
  chart: Chart;
  lists: Lists;
  /** A category, all of them, or null while the strip is closed. */
  open: number | "all" | null;
  onOpen: (category: number | "all" | null) => void;
}) {
  const categories = [{ key: "all" as const, name: "All" }].concat(
    categoriesOf(lists).map((one) => ({ key: one.DefNum as unknown as "all", name: one.ItemName })),
  );
  const pictures = open === null || !chart.Images ? [] : picturesOf(chart.Images, lists, open);
  return (
    <section aria-label="Pictures" className={styles.pictures}>
      <div className={styles.row}>
        <strong>Pictures</strong>
        {categories.map(({ key, name }) => (
          <Button
            key={key}
            kind="subtle"
            pressed={open === key}
            aria={{ "aria-expanded": open === key }}
            onPress={() => onOpen(open === key ? null : key)}
          >
            {name}
          </Button>
        ))}
        <span className={styles.space} />
        <Button
          kind="subtle"
          icon={open === null ? "up" : "down"}
          iconOnly
          onPress={() => onOpen(open === null ? "all" : null)}
        >
          {open === null ? "Show the pictures" : "Close the pictures"}
        </Button>
      </div>
      {open !== null && (
        <ul className={styles.strips}>
          {pictures.map((picture) => (
            <li key={keyOfPicture(picture)}>
              <Link
                to={
                  picture.MountNum
                    ? `/patients/${chart.PatNum}/images?mount=${picture.MountNum}`
                    : `/images/${picture.DocNum}`
                }
              >
                <Small key={picture.SmallPictureVersion ?? ""} picture={picture} />
                <span>
                  {shortDate(dayOf(picture.DateCreated))}: {picture.Description}
                </span>
              </Link>
            </li>
          ))}
          {pictures.length === 0 && <li>{chart.Images ? "No pictures." : "Reading the pictures"}</li>}
        </ul>
      )}
    </section>
  );
}

/** One small picture, asked for when it comes near the view. */
function Small({ picture }: { picture: Picture }) {
  const place = useRef<HTMLSpanElement>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [hasFailed, setFailed] = useState(false);
  const { DocNum, MountNum, HasSmallPicture } = picture;
  useEffect(() => {
    const element = place.current;
    if (!element || HasSmallPicture === false) return;
    const stop = new AbortController();
    let made: string | undefined;
    const near = new IntersectionObserver(
      (seen) => {
        if (!seen.some((one) => one.isIntersecting)) return;
        near.disconnect();
        const options = { signal: stop.signal, background: true };
        const asked = MountNum
          ? ask("getMountThumbnail", { Path: { MountNum } }, options)
          : ask("getDocumentThumbnail", { Path: { DocNum: DocNum ?? 0 } }, options);
        asked.then(
          ({ data }) => {
            if (stop.signal.aborted || !(data instanceof Blob)) return;
            made = URL.createObjectURL(data);
            setAddress(made);
          },
          () => !stop.signal.aborted && setFailed(true),
        );
      },
      { rootMargin: "50%" },
    );
    near.observe(element);
    return () => {
      near.disconnect();
      stop.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [DocNum, MountNum, HasSmallPicture]);
  return (
    <span ref={place} className={styles.picture}>
      {address ? (
        <img src={address} alt="" draggable={false} />
      ) : hasFailed ? (
        "Can't be loaded"
      ) : (
        HasSmallPicture === false && "No preview"
      )}
    </span>
  );
}
