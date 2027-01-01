// SPDX-License-Identifier: AGPL-3.0-or-later
// Add Standard Mount Templates (FrmStandardTemplates.xaml.cs): the usual layouts, each only where no mount has its name.
import { useState } from "react";
import { defsOf, useLists } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { bodyOf, isText, isThere, standardLayouts } from "./layouts";
import styles from "./Mounts.module.css";

/** The newest picture in the first category for patient pictures is the patient's picture. */
function warningOf(
  key: number | null,
  categories: readonly { DefNum: number; ItemName: string; ItemValue: string }[],
  things: string,
): string | null {
  const one = categories.find(({ DefNum }) => DefNum === key);
  if (!one?.ItemValue.includes("P")) return null;
  const isFirst = categories.find(({ ItemValue }) => ItemValue.includes("P")) === one;
  return `"${one.ItemName}" is ${isFirst ? "the patient picture category" : "marked for patient pictures"} (usage P). ${things} saved in it can become the patient's picture. Choose a category without P.`;
}

export function StandardTemplates({ onClose }: { onClose: () => void }) {
  const { lists } = useLists("Defs", "MountDefs");
  const { save, isSaving } = useSave("saveMountDef");
  const again = useListsAgain();
  const [xrays, setXrays] = useState<number | null>(null);
  const [photos, setPhotos] = useState<number | null>(null);
  const [done, setDone] = useState<{ added: readonly string[]; fault: string | null } | null>(null);
  const categories = defsOf(lists?.Defs ?? [], "ImageCats");
  const choices = categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));
  const offered = standardLayouts().filter((one) =>
    one.isPhoto ? photos !== null : xrays !== null || photos === null,
  );
  const isNew = (name: string) => !isThere(name, lists?.MountDefs ?? []) && !done?.added.includes(name);
  const adding = offered.filter((one) => isNew(one.Description) && (one.isPhoto ? photos : xrays) !== null);
  const add = async () => {
    const added = [...(done?.added ?? [])];
    let fault: string | null = null;
    for (const layout of adding) {
      const saved = await save({ Body: bodyOf({ ...layout, DefaultCat: layout.isPhoto ? photos : xrays }, null) });
      if (!saved.ok) {
        fault = `${layout.Description}: ${faultText(saved.error)}`;
        break;
      }
      added.push(layout.Description);
    }
    setDone({ added, fault });
    again("MountDefs", "MountItemDefs", "MountItemDefGuides");
  };
  return (
    <Panel
      title="Add Standard Mount Templates"
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            {...(adding.length === 0 && {
              why: xrays === null && photos === null ? "Choose a category first" : "All of them are there already",
            })}
            onPress={() => void add()}
          >
            {`Add ${adding.length || ""}`.trim()}
          </Button>
          <Button onPress={onClose}>Close</Button>
        </>
      }
    >
      {!lists ? (
        <Loading />
      ) : (
        <div className={styles.stack}>
          <p>
            The slots are in the order of taking, by the size of the sensor, so that it is changed at most once. A mount
            that has the same name already is left alone. The rotations are starting values: confirm them for each
            sensor.
          </p>
          <PickField
            label="Category for X-rays"
            none="None"
            canBeNone
            value={xrays}
            choices={choices}
            onChange={setXrays}
          />
          <PickField
            label="Category for photos"
            none="None"
            canBeNone
            value={photos}
            choices={choices}
            onChange={setPhotos}
          />
          {[warningOf(xrays, categories, "X-rays"), warningOf(photos, categories, "Photos")].map(
            (text) => text && <p key={text}>{text}</p>,
          )}
          <ul className={styles.plan}>
            {offered.map((one) => (
              <li key={one.Description}>
                <strong>{one.Description}</strong>
                <span>
                  {`${one.slots.filter((slot) => !isText(slot)).length} places. ${
                    done?.added.includes(one.Description)
                      ? "Added."
                      : isNew(one.Description)
                        ? "Will be added."
                        : "There already: left alone."
                  }`}
                </span>
              </li>
            ))}
          </ul>
          <p role="status">{done && done.added.length > 0 && `Added: ${done.added.join(", ")}.`}</p>
          {done?.fault && <p role="alert">{done.fault}</p>}
        </div>
      )}
    </Panel>
  );
}
