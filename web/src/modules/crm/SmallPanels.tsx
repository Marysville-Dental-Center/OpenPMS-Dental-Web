// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the history: what a note said before it was changed, and the pictures of a text.
import { useEffect, useRef, useState } from "react";
import { useApi } from "../../app/data";
import { defsOf, useLists } from "../../app/lists";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { ChoiceField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import styles from "./Contact.module.css";
import { Trouble, wordsFor } from "./parts";
import { endingOf, NoPicture, toImages } from "./picture";
import { type Around, momentText } from "./words";

export function VersionsPanel({ NoteNum, around, onClose }: { NoteNum: number; around: Around; onClose: () => void }) {
  const answer = useApi("listCommNoteRevisions", { Path: { NoteNum } }, { old: { types: ["comm.note.*"] } });
  const versions = answer.data?.data.Items;
  return (
    <Panel title="Earlier versions" onClose={onClose}>
      {answer.error && !versions ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !versions ? (
        <Loading>Loading the versions</Loading>
      ) : versions.length === 0 ? (
        <p>The note was never changed.</p>
      ) : (
        <ul className={styles.lines}>
          {versions.map(({ Body, DateTimeReplaced, ReplacedByUserNum }) => (
            <li key={DateTimeReplaced}>
              <div className={styles.what}>
                <span>{Body}</span>
                <span className={styles.quiet}>
                  {`Until ${momentText(DateTimeReplaced, around)}, when ${around.user(ReplacedByUserNum) || "somebody"} changed it`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function PicturesPanel({
  TextNum,
  PatNum,
  pictures,
  onClose,
}: {
  TextNum: number;
  /** The linked chart, in whose images one can be saved. */
  PatNum: number | null;
  pictures: readonly number[];
  onClose: () => void;
}) {
  return (
    <Panel title={pictures.length === 1 ? "Picture" : "Pictures"} onClose={onClose}>
      <div className={styles.pictures}>
        {pictures.map((MediaIndex, at) => (
          <Picture
            key={MediaIndex}
            PatNum={PatNum}
            TextNum={TextNum}
            MediaIndex={MediaIndex}
            name={`Picture ${at + 1}`}
          />
        ))}
      </div>
    </Panel>
  );
}

function Picture({
  PatNum,
  TextNum,
  MediaIndex,
  name,
}: {
  PatNum: number | null;
  TextNum: number;
  MediaIndex: number;
  name: string;
}) {
  const answer = useApi("getCommTextMedia", { Path: { TextNum, MediaIndex } }, { old: { types: [] } });
  const data = answer.data?.data;
  const [address, setAddress] = useState<string>();
  useEffect(() => {
    if (!data) return;
    const made = URL.createObjectURL(data);
    setAddress(made);
    return () => URL.revokeObjectURL(made);
  }, [data]);
  if (answer.error && !data) return <Trouble error={answer.error} onRetry={() => void answer.refetch()} />;
  if (!address) return <Loading>{`Loading ${name.toLowerCase()}`}</Loading>;
  return (
    <figure>
      <img src={address} alt={name} />
      {PatNum !== null && data && endingOf(data) && <ToChart PatNum={PatNum} picture={data} name={name} />}
    </figure>
  );
}

/** As a photo in a category of the chart's images. */
function ToChart({ PatNum, picture, name }: { PatNum: number; picture: Blob; name: string }) {
  const { lists } = useLists("Defs");
  const { missing } = useRights();
  const upload = useSave("uploadDocumentFile");
  const create = useSave("createDocument");
  const [chosen, setChosen] = useState<number>();
  const [said, setSaid] = useState<{ words: string; isProblem: boolean }>();
  const [savedIn, setSavedIn] = useState<readonly number[]>([]);
  /** The file is there once, in whatever category it is filed, and also after an answer that was lost. */
  const form = useRef<Promise<FormData> | null>(null);
  const categories = lists ? defsOf(lists.Defs, "ImageCats") : [];
  const category = categories.find(({ DefNum }) => DefNum === chosen) ?? categories[0];
  if (!category) return null;
  const save = async () => {
    setSaid(undefined);
    try {
      form.current ??= toImages(PatNum, picture);
      const stored = await upload.save({ Body: await form.current });
      if (!stored.ok) throw stored.error;
      const made = await create.save({
        Body: {
          PatNum: stored.data.PatNum,
          DocCategory: category.DefNum,
          FileName: stored.data.FileName,
          Sha256: stored.data.Sha256,
          ImgType: "Photo",
        },
      });
      if (!made.ok) throw made.error;
      form.current = null;
      setSavedIn((before) => [...before, category.DefNum]);
      setSaid({ words: `Saved in ${category.ItemName}`, isProblem: false });
    } catch (error) {
      setSaid({ words: error instanceof NoPicture ? error.message : `Not saved. ${wordsFor(error)}`, isProblem: true });
    }
  };
  return (
    <figcaption className={styles.row}>
      <ChoiceField
        label={`Category for ${name.toLowerCase()}`}
        labelHidden
        value={category.DefNum}
        choices={categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
        onChange={setChosen}
      />
      <Button
        busy={upload.isSaving || create.isSaving}
        why={savedIn.includes(category.DefNum) ? "It is saved there." : undefined}
        {...missing("ImageCreate")}
        onPress={() => void save()}
      >
        Save to the chart's images
      </Button>
      <span role="status" className={said?.isProblem ? styles.problem : styles.quiet}>
        {said?.words}
      </span>
    </figcaption>
  );
}
