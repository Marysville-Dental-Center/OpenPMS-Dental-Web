// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures for e-mails that the practice has, and new ones from this computer (FormImagePicker).
import { useRef, useState } from "react";
import { ApiError } from "../../../../api/client";
import { useApi } from "../../../../app/data";
import { useFile } from "../../../../app/files";
import { troubleOf } from "../../../../app/problems";
import { useSave } from "../../../../app/saving";
import { Button } from "../../../../ui/Button";
import { TextField } from "../../../../ui/Field";
import { Icon } from "../../../../ui/Icon";
import { Section } from "../../../../ui/Panel";
import { Failed, Loading, Nothing } from "../../../../ui/States";
import styles from "../email.module.css";
import { useAddress } from "../ImageChooser";
import { wordsOf } from "../words";
import { pictureForm } from "./folder";

/** So many at once: each fetches its file. */
const some = 12;

export function PictureChooser({ onPick, onClose }: { onPick: (name: string) => void; onClose: () => void }) {
  const answer = useApi("listPracticeFiles", { Query: { Folder: "EmailImages" } });
  const { save: upload, isSaving } = useSave("uploadPracticeFile");
  const [search, setSearch] = useState("");
  const [count, setCount] = useState(some);
  const [wrong, setWrong] = useState<string | null>(null);
  /** Files whose name another picture has already. */
  const [named, setNamed] = useState<readonly { file: File; name: string }[]>([]);
  const [added, setAdded] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const trouble = answer.error && !answer.data ? troubleOf(answer.error) : null;
  const rows = answer.data?.data.Items.filter(({ Name }) => Name.toLowerCase().includes(search.trim().toLowerCase()));
  // One that was just added stands first.
  const shown = rows?.toSorted((one, other) => Number(other.Name === added) - Number(one.Name === added));

  const add = async (given: readonly { file: File; name: string }[]) => {
    setWrong(null);
    const taken = [];
    const faults = [];
    let last: string | null = null;
    for (const one of given) {
      const kept = await upload({ Body: await pictureForm(one.file, one.name) });
      if (kept.ok) last = kept.data.Name;
      else if (kept.error instanceof ApiError && kept.error.code === "name_in_use") taken.push(one);
      else faults.push(`"${one.name}" wasn't added. ${wordsOf(kept.error)}`);
    }
    setNamed(taken);
    if (faults.length > 0) setWrong(faults.join(" "));
    if (!last) return;
    setAdded(last);
    setSearch("");
    void answer.refetch();
  };
  const [first, ...others] = named;

  return (
    <Section
      title="Email Images"
      actions={
        <Button kind="subtle" onPress={onClose}>
          Done
        </Button>
      }
    >
      <div className={styles.part}>
        <div className={styles.row}>
          <TextField
            label="Search"
            labelHidden
            type="search"
            placeholder="Search"
            value={search}
            onChange={setSearch}
          />
          <Button icon="add" busy={isSaving} onPress={() => input.current?.click()}>
            {isSaving ? "Adding" : "Import"}
          </Button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label="Pictures to import"
            onChange={(event) => {
              void add(Array.from(event.target.files ?? [], (file) => ({ file, name: file.name })));
              event.target.value = "";
            }}
          />
        </div>
        {wrong && (
          <p role="alert" className={styles.wrong}>
            {wrong}
          </p>
        )}
        {first && (
          <div className={styles.row}>
            <TextField
              label="New file name."
              fault={`Another picture is called "${first.file.name}".`}
              value={first.name}
              onChange={(name) => setNamed([{ ...first, name }, ...others])}
            />
            <Button
              busy={isSaving}
              {...(!first.name.trim() && { why: "File name cannot be blank or in use." })}
              onPress={() => void add([{ ...first, name: first.name.trim() }, ...others])}
            >
              Add
            </Button>
            <Button kind="subtle" onPress={() => setNamed(others)}>
              Skip
            </Button>
          </div>
        )}
        {trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
            <p>{trouble.text}</p>
          </Failed>
        ) : !shown ? (
          <Loading />
        ) : shown.length === 0 ? (
          <Nothing>{search ? "No picture has this in its name." : "There is no picture yet."}</Nothing>
        ) : (
          <>
            <ul className={styles.images}>
              {shown.slice(0, count).map(({ Name }) => (
                <li key={Name}>
                  <One name={Name} onPress={() => onPick(Name)} />
                </li>
              ))}
            </ul>
            {shown.length > count && (
              <div className={styles.row}>
                <Button onPress={() => setCount(count + some)}>{`Show more (${shown.length - count})`}</Button>
              </div>
            )}
          </>
        )}
      </div>
    </Section>
  );
}

function One({ name, onPress }: { name: string; onPress: () => void }) {
  const { file } = useFile("getPracticeFile", { Query: { Folder: "EmailImages", Name: name } });
  const address = useAddress(file);
  const [size, setSize] = useState("");
  return (
    <button type="button" className={styles.image} onClick={onPress}>
      <span className={styles.small}>
        {address ? (
          <img
            src={address}
            alt=""
            onLoad={({ currentTarget: one }) => setSize(`${one.naturalWidth} x ${one.naturalHeight}`)}
          />
        ) : (
          <Icon name="imaging" />
        )}
      </span>
      <span>{name}</span>
      <span className={styles.quiet}>{size}</span>
    </button>
  );
}
