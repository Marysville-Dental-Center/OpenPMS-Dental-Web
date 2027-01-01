// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's images, to attach some of them. The list and the small pictures are those that somebody may see who writes an e-mail.
import { useEffect, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useFile } from "../../../app/files";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { Icon } from "../../../ui/Icon";
import { Section } from "../../../ui/Panel";
import { Failed, Loading, Nothing } from "../../../ui/States";
import styles from "./email.module.css";
import { type Attachable, attachedName, canAttach } from "./images";

/** So many at once, the newest first: each fetches its small picture. */
const some = 12;

export function ImageChooser({
  PatNum,
  chosen,
  onPick,
  onClose,
}: {
  PatNum: number;
  chosen: readonly Schemas["EmailAttachSource"][];
  onPick: (DocNum: number, name: string) => void;
  onClose: () => void;
}) {
  const answer = useApi("getImagesToChoose", { Path: { PatNum }, Query: { For: "Email" } });
  const [count, setCount] = useState(some);
  const rows = answer.data?.data.Images.filter(canAttach).toSorted((one, other) =>
    (other.DateCreated ?? "").localeCompare(one.DateCreated ?? ""),
  );
  const trouble = answer.error && !rows ? troubleOf(answer.error) : null;
  return (
    <Section
      title="Images of the patient"
      actions={
        <Button kind="subtle" onPress={onClose}>
          Done
        </Button>
      }
    >
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Nothing>There is no image that can be attached.</Nothing>
      ) : (
        <>
          <ul className={styles.images}>
            {rows.slice(0, count).map((row) => (
              <li key={row.DocNum}>
                <One
                  row={row}
                  PatNum={PatNum}
                  isChosen={chosen.some(({ DocNum }) => DocNum === row.DocNum)}
                  onPress={() => onPick(row.DocNum, attachedName(row))}
                />
              </li>
            ))}
          </ul>
          {rows.length > count && (
            <div className={styles.row}>
              <Button onPress={() => setCount(count + some)}>{`Show more (${rows.length - count})`}</Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

function One({
  row,
  PatNum,
  isChosen,
  onPress,
}: {
  row: Attachable;
  PatNum: number;
  isChosen: boolean;
  onPress: () => void;
}) {
  const zone = useInPractice();
  const { file } = useFile(
    "getDocumentThumbnail",
    row.HasSmallPicture ? { Path: { DocNum: row.DocNum }, Query: { For: "Email", PatNum } } : null,
  );
  const address = useAddress(file);
  return (
    <button type="button" className={styles.image} aria-pressed={isChosen} onClick={onPress}>
      <span className={styles.small}>{address ? <img src={address} alt="" /> : <Icon name="imaging" />}</span>
      <span>{row.Description || row.FileName || "Image"}</span>
      <span className={styles.quiet}>{row.DateCreated ? shortDate(zone(row.DateCreated).day) : ""}</span>
    </button>
  );
}

/** An address for a picture that the page has, for as long as it shows. */
export function useAddress(file: Blob | null): string | null {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const made = URL.createObjectURL(file);
    setAddress(made);
    return () => {
      setAddress(null);
      URL.revokeObjectURL(made);
    };
  }, [file]);
  return address;
}
