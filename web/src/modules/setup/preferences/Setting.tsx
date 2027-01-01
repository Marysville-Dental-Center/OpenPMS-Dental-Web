// SPDX-License-Identifier: AGPL-3.0-or-later
// One setting: its words at the left, what it is at the right. What was changed is blue and says what it was.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { defsOf, type Lists, useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { ColorField } from "../../../ui/ColorField";
import { CheckField, ChoiceField, NoteField, RadioField, SwitchField, TextField } from "../../../ui/Field";
import { PickField, PickManyField } from "../../../ui/PickField";
import { TimeField } from "../../../ui/TimeField";
import { CodesField } from "../CodesField";
import { codesIn, codesTo } from "../codes";
import { fromField, toField } from "../colors";
import { dayIn } from "./day";
import { wordsOf } from "./edit";
import { allLanguages, isOwnWord, languageName, languagesIn } from "./languages";
import styles from "./Preferences.module.css";
import {
  isOn,
  isSame,
  marksIn,
  minutesOf,
  phoneShown,
  phoneStored,
  type Row,
  shownOf,
  storedOf,
  timeValue,
} from "./rows";

export type Practice = Lists<"Defs" | "Providers" | "ProcedureCodes" | "RecallTypes">;

export interface SettingProps {
  row: Row;
  value: string;
  /** What is stored, when it was changed. */
  before: string | undefined;
  fault: string | undefined;
  /** Why it can't be changed. */
  why: string | undefined;
  practice: Practice;
  /** More about it, in paragraphs, to read when one asks for it. */
  info?: readonly string[] | undefined;
  onChange: (value: string) => void;
  /** Another setting that goes with it. */
  other: { value: string; onChange: (value: string) => void };
}

export function Setting(props: SettingProps) {
  const { row, before, why, practice, info } = props;
  const [isOpen, setOpen] = useState(false);
  const was =
    before === undefined ? undefined : `Was: ${wordsOf(row, before, (one, value) => nameIn(practice, one, value))}`;
  const hint = [why ?? row.hint, was].filter(Boolean).join(". ") || undefined;
  return (
    <div
      className={`${styles.setting} ${before === undefined ? "" : styles.changed} ${isBlock(row) ? styles.block : ""} ${info ? styles.informed : ""}`}
    >
      <Control {...props} hint={hint} />
      {info && (
        <span className={styles.ask}>
          <Button
            kind="subtle"
            icon="info"
            iconOnly
            aria={{ "aria-expanded": isOpen, "aria-label": `About ${row.text}` }}
            onPress={() => setOpen(!isOpen)}
          >
            About this setting
          </Button>
        </span>
      )}
      {info && isOpen && (
        <section aria-label={`About ${row.text}`} className={styles.info}>
          {info.map((one) => (
            <p key={one}>{one}</p>
          ))}
        </section>
      )}
    </div>
  );
}

const isBlock = (row: Row): boolean =>
  row.kind === "codes" ||
  row.kind === "languages" ||
  row.kind === "scale" ||
  row.kind === "span" ||
  row.kind === "marks" ||
  (row.kind === "choice" && Boolean(row.isOpen)) ||
  (row.kind === "text" && Boolean(row.isLong));

/** The record that a number means. */
function nameIn(
  { Defs, Providers, ProcedureCodes, RecallTypes }: Practice,
  row: Row,
  value: string,
): string | undefined {
  const name = (number: string) => Defs.find(({ DefNum }) => DefNum === Number(number))?.ItemName;
  switch (row.kind) {
    case "number":
      return shownOf(row, value) || "blank";
    case "color":
      return "another color";
    case "def":
      return Number(value) === 0 ? (row.none ?? "nothing") : name(value);
    case "defs":
      return codesIn(value).map(name).join(", ") || "none";
    case "recallTypes":
      return (
        RecallTypes.filter(({ RecallTypeNum }) => codesIn(value).includes(String(RecallTypeNum)))
          .map(({ Description }) => Description)
          .join(", ") || "none"
      );
    case "phone":
      return phoneShown(value) || "blank";
    case "provider":
      if (row.treating && Number(value) === -1) return row.treating;
      return Number(value) === 0
        ? (row.none ?? "nobody")
        : Providers.find(({ ProvNum }) => ProvNum === Number(value))?.Abbr;
    case "codes":
      return row.byNumber
        ? codesOfNumbers(ProcedureCodes, value).join(", ") || "none"
        : value.replaceAll(",", ", ") || "none";
    case "languages":
      return languagesIn(value).map(languageName).join(", ") || "none";
    case "record":
    case "filingCodes":
    case "camera":
    case "group":
      return "another one";
    case "time": {
      const minutes = minutesOf(value);
      return minutes === null ? "blank" : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
    }
    default:
      return undefined;
  }
}

const codesOfNumbers = (codes: Practice["ProcedureCodes"], value: string): readonly string[] =>
  codesIn(value)
    .filter((one) => Number(one) !== 0)
    .map((one) => codes.find(({ CodeNum }) => CodeNum === Number(one))?.ProcCode ?? one);

function Control({
  row,
  value,
  fault,
  why,
  practice,
  onChange,
  other,
  hint,
}: SettingProps & { hint: string | undefined }) {
  const common = { label: row.text, hint, fault, readOnly: why !== undefined };
  switch (row.kind) {
    case "switch":
      return (
        <SwitchField
          label={row.text}
          hint={hint}
          why={why === undefined ? undefined : hint}
          checked={isOn(row, value)}
          onChange={(next) => onChange(next ? row.on : row.off)}
        />
      );
    case "choice":
      if (row.isOpen)
        return (
          <RadioField
            label={row.text}
            value={row.choices.find(([one]) => isSame(row, one, value))?.[0] ?? null}
            choices={row.choices.map(([one, text]) => ({ value: one, text, why }))}
            onChange={onChange}
          />
        );
      return (
        <ChoiceField
          {...common}
          none={value}
          value={row.choices.find(([one]) => isSame(row, one, value))?.[0] ?? null}
          choices={row.choices.map(([one, text]) => ({ value: one, text }))}
          onChange={onChange}
        />
      );
    case "marks": {
      const now = marksIn(row, value);
      return (
        <fieldset className={styles.marks}>
          <legend>{row.text}</legend>
          {row.choices.map(([one, text]) => (
            <CheckField
              key={one}
              label={text}
              checked={now.includes(one)}
              readOnly={common.readOnly}
              onChange={(isOn) =>
                onChange(
                  row.choices
                    .map(([other]) => other)
                    .filter((other) => (other === one ? isOn : now.includes(other)))
                    .join(","),
                )
              }
            />
          ))}
          {hint && <p className={styles.hint}>{hint}</p>}
        </fieldset>
      );
    }
    case "number":
      return (
        <TextField
          {...common}
          letters={Math.min(8, String(row.max).length + 2)}
          align="right"
          inputMode={row.decimals ? "decimal" : "numeric"}
          value={shownOf(row, value)}
          onChange={(typed) => onChange(storedOf(row, typed))}
        />
      );
    case "text":
      return row.isLong ? (
        <NoteField
          kind={null}
          {...common}
          value={value}
          rows={row.lines ?? 6}
          onChange={(next) => onChange(row.lines === 1 ? next.replaceAll(/[\r\n]+/g, " ") : next)}
        />
      ) : (
        <TextField {...common} value={value} letters={row.letters ?? 22} onChange={onChange} />
      );
    case "time":
      return <Time {...common} row={row} value={value} onChange={onChange} />;
    case "color":
      return (
        <ColorField
          label={row.text}
          hint={hint}
          readOnly={common.readOnly}
          value={toField(Number(value))}
          onChange={(color) => onChange(String(fromField(color)))}
        />
      );
    case "def": {
      const now = Number(value);
      return (
        <PickField
          {...common}
          value={now || null}
          none={row.none ?? ""}
          canBeNone={row.none !== undefined}
          choices={defsOf(practice.Defs, row.category, { withHidden: true })
            .filter((def) => def.DefNum === now || (!def.IsHidden && (row.only?.(def) ?? true)))
            .map(({ DefNum, ItemName, IsHidden }) => ({
              value: DefNum,
              text: IsHidden ? `${ItemName} (hidden)` : ItemName,
            }))}
          onChange={(next) => onChange(String(next ?? 0))}
        />
      );
    }
    case "defs":
      return (
        <PickManyField
          {...common}
          things="types"
          none="None"
          showHidden="Show hidden"
          values={new Set(codesIn(value).map(Number))}
          choices={defsOf(practice.Defs, row.category, { withHidden: true }).map(({ DefNum, ItemName, IsHidden }) => ({
            value: DefNum,
            text: ItemName,
            isHidden: IsHidden,
          }))}
          onChange={(next) => onChange([...next].join(","))}
        />
      );
    case "recallTypes":
      return (
        <PickManyField
          {...common}
          things="types"
          none="None"
          values={new Set(codesIn(value).map(Number))}
          choices={practice.RecallTypes.filter(({ Description }) => Description !== "Child Prophy").map(
            ({ RecallTypeNum, Description }) => ({ value: RecallTypeNum, text: Description }),
          )}
          onChange={(next) => onChange([...next].join(","))}
        />
      );
    case "filingCodes":
      return <FilingCodes {...common} value={value} onChange={onChange} />;
    case "phone":
      return (
        <TextField
          {...common}
          letters={14}
          value={phoneShown(value)}
          onChange={(typed) => onChange(phoneStored(typed))}
        />
      );
    case "provider": {
      const now = Number(value);
      return (
        <PickField
          {...common}
          value={now || null}
          none={row.none ?? ""}
          canBeNone={row.none !== undefined}
          choices={[
            ...(row.treating ? [{ value: -1, text: row.treating }] : []),
            ...practice.Providers.filter((one) => !one.IsHidden || one.ProvNum === now).map((one) => ({
              value: one.ProvNum,
              text: one.Abbr,
              about: `${one.FName} ${one.LName}`.trim(),
              color: toField(one.ProvColor),
            })),
          ]}
          onChange={(next) => onChange(String(next ?? 0))}
        />
      );
    }
    case "codes": {
      const isNumbers = row.byNumber === true;
      return (
        <>
          <CodesField
            label={row.text}
            {...(hint && { hint })}
            codes={practice.ProcedureCodes}
            value={isNumbers ? codesOfNumbers(practice.ProcedureCodes, value) : codesIn(value)}
            readOnly={common.readOnly}
            isOne={row.isOne === true}
            onChange={(next) =>
              onChange(
                isNumbers
                  ? next
                      .map((code) => practice.ProcedureCodes.find(({ ProcCode }) => ProcCode === code)?.CodeNum ?? code)
                      .join(",")
                  : codesTo(next),
              )
            }
          />
          {fault && (
            <p role="alert" className={styles.fault}>
              {fault}
            </p>
          )}
        </>
      );
    }
    case "group":
      return <UserGroup {...common} value={value} onChange={onChange} />;
    case "record":
      return <Record {...common} list={row.list} value={value} onChange={onChange} />;
    case "span":
      return <Span {...common} value={value} onChange={onChange} />;
    case "scale":
      return <Scale {...common} value={value} onChange={onChange} />;
    case "camera":
      return <Camera {...common} value={value} onChange={onChange} />;
    case "languages":
      return <Languages {...common} value={value} onChange={onChange} none={other} />;
  }
}

interface Own {
  label: string;
  hint: string | undefined;
  fault: string | undefined;
  readOnly: boolean;
  value: string;
  onChange: (value: string) => void;
}

function Time({ row, value, onChange, fault, ...common }: Own & { row: Extract<Row, { kind: "time" }> }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <TimeField
      {...common}
      fault={typed ?? fault}
      value={minutesOf(value)}
      onChange={(minutes, wrong) => {
        setTyped(wrong);
        // What can't be read is no time: it isn't saved then.
        onChange(wrong ? "?" : timeValue(row, minutes, dayIn()));
      }}
    />
  );
}

/** They are read only on the page that has this setting. */
function FilingCodes({ value, onChange, ...common }: Own) {
  const { lists } = useLists("InsFilingCodes");
  return (
    <PickManyField
      {...common}
      things="codes"
      none="None"
      values={new Set(codesIn(value).map(Number))}
      choices={(lists?.InsFilingCodes ?? []).map(({ InsFilingCodeNum, Descript }) => ({
        value: InsFilingCodeNum,
        text: Descript,
      }))}
      onChange={(next) => onChange([...next].join(","))}
    />
  );
}

/** Problems, medications or allergies: read only where one of them is asked for. */
function Record({ list, value, onChange, ...common }: Own & { list: Extract<Row, { kind: "record" }>["list"] }) {
  const { lists } = useLists("DiseaseDefs", "Medications");
  const allergies = useApi(
    "listAllergyDefs",
    { Query: { Limit: 1000 } },
    { isOn: list === "AllergyDefs", old: { types: ["allergydef.*"] } },
  );
  const now = Number(value);
  const rows =
    list === "DiseaseDefs"
      ? (lists?.DiseaseDefs ?? []).map((one) => ({
          value: one.DiseaseDefNum,
          text: one.DiseaseName,
          isHidden: one.IsHidden,
        }))
      : list === "Medications"
        ? (lists?.Medications ?? []).map((one) => ({ value: one.MedicationNum, text: one.MedName }))
        : (allergies.data?.data.Items ?? []).map((one) => ({
            value: one.AllergyDefNum ?? 0,
            text: one.Description ?? "",
            isHidden: one.IsHidden ?? false,
          }));
  return (
    <PickField
      {...common}
      value={now || null}
      none="None"
      canBeNone
      showHidden="Show hidden"
      choices={rows}
      onChange={(next) => onChange(String(next ?? 0))}
    />
  );
}

function UserGroup({ value, onChange, ...common }: Own) {
  const { lists } = useLists("UserGroups", "GroupPermissions");
  const admins = new Set(
    (lists?.GroupPermissions ?? []).flatMap((one) => (one.PermType === "SecurityAdmin" ? [one.UserGroupNum] : [])),
  );
  return (
    <ChoiceField
      {...common}
      value={Number(value)}
      choices={[
        { value: 0, text: "None" },
        ...(lists?.UserGroups ?? [])
          .filter(({ UserGroupNum }) => !admins.has(UserGroupNum))
          .map((one) => ({ value: one.UserGroupNum, text: one.Description })),
      ]}
      onChange={(next) => onChange(String(next))}
    />
  );
}

/** "3.08:00:00" are three days and eight hours. Nothing is stored for no time. */
function Span({ label, hint, fault, readOnly, value, onChange }: Own) {
  const [, day, clock] = /^(?:(\d*)\.)?(.*)$/.exec(value) ?? [];
  const [days, setDays] = useState(Number(day) ? String(Number(day)) : "");
  const [time, setTime] = useState(clock ?? "");
  const set = (nextDays: string, nextTime: string) => {
    setDays(nextDays);
    setTime(nextTime);
    const clock = nextTime.trim() || "00:00:00";
    const isNone = Number(nextDays || 0) === 0 && clock === "00:00:00";
    onChange(isNone ? "" : Number(nextDays || 0) === 0 ? clock : `${nextDays.trim()}.${clock}`);
  };
  return (
    <fieldset className={styles.fields} disabled={readOnly}>
      <legend className="only-read">{label}</legend>
      <TextField
        label="Default number of days until disabled"
        letters={5}
        align="right"
        value={days}
        onChange={(next) => set(next, time)}
      />
      <TextField
        label="Default timespan (hh:mm:ss) until disabled"
        letters={8}
        value={time}
        hint={hint}
        fault={fault}
        onChange={(next) => set(days, next)}
      />
    </fieldset>
  );
}

/** Pixels for one unit, decimals, and the unit, in one text. */
function Scale({ label, hint, fault, readOnly, value, onChange }: Own) {
  const [scale = "", decimals = "", ...units] = value.split(" ");
  const unit = units.join(" ");
  const set = (next: { scale?: string; decimals?: string; unit?: string }) => {
    const all = { scale, decimals, unit, ...next };
    onChange(`${all.scale.trim() || "0"} ${all.decimals.trim() || "0"} ${all.unit}`.trimEnd());
  };
  return (
    <fieldset className={styles.fields} disabled={readOnly}>
      <legend className="only-read">{label}</legend>
      <TextField label="Optional Units (mm)" letters={6} value={unit} onChange={(next) => set({ unit: next })} />
      <TextField
        label="Scale, pixels per unit"
        letters={9}
        align="right"
        inputMode="decimal"
        value={scale}
        hint={hint}
        fault={fault}
        onChange={(next) => set({ scale: next })}
      />
      <TextField
        label="Decimal Places"
        letters={4}
        align="right"
        inputMode="numeric"
        value={decimals}
        onChange={(next) => set({ decimals: next })}
      />
    </fieldset>
  );
}

/** One of the layouts for photos is a choice of its own. */
function Camera({ value, onChange, ...common }: Own) {
  const { lists } = useLists("MountDefs", "MountItemDefs", "MountItemDefGuides");
  const photos = new Set(
    (lists?.MountItemDefGuides ?? [])
      .filter(({ SlotKind }) => SlotKind !== "Radiograph")
      .map((one) => one.MountItemDefNum),
  );
  const mounts = new Set(
    (lists?.MountItemDefs ?? []).filter((one) => photos.has(one.MountItemDefNum)).map((one) => one.MountDefNum),
  );
  return (
    <ChoiceField
      {...common}
      value={value}
      none="A layout that is gone"
      choices={[
        { value: "QuickPhotos", text: "Quick photos" },
        { value: "LastSession", text: "The last session used" },
        ...(lists?.MountDefs ?? [])
          .filter(({ MountDefNum }) => mounts.has(MountDefNum))
          .map(({ MountDefNum, Description }) => ({ value: `MountDef:${MountDefNum}`, text: Description })),
      ]}
      onChange={onChange}
    />
  );
}

/** In the order in which they are offered. One of the practice's own words can mean that a patient has none. */
function Languages({ label, hint, readOnly, value, onChange, none }: Own & { none: SettingProps["other"] }) {
  const [own, setOwn] = useState("");
  const used = languagesIn(value);
  const set = (next: readonly string[]) => {
    onChange(next.join(","));
    if (none.value && !next.includes(none.value)) none.onChange("");
  };
  const add = (word: string) => {
    if (word && !used.includes(word)) set([...used, word]);
    setOwn("");
  };
  const moved = (at: number, by: number) => {
    const next = [...used];
    const [one = ""] = next.splice(at, 1);
    next.splice(at + by, 0, one);
    return next;
  };
  const words = used.filter(isOwnWord);
  return (
    <section aria-label={label} className={styles.languages}>
      <h3>{label}</h3>
      {hint && <p className={styles.hint}>{hint}</p>}
      <ul>
        {used.map((word, at) => (
          <li key={word}>
            <span>{languageName(word)}</span>
            {!readOnly && (
              <>
                {at > 0 && (
                  <Button kind="subtle" icon="up" iconOnly onPress={() => set(moved(at, -1))}>
                    {`${languageName(word)} up`}
                  </Button>
                )}
                <Button kind="subtle" icon="close" iconOnly onPress={() => set(used.filter((one) => one !== word))}>
                  {`Remove ${languageName(word)}`}
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <div className={styles.fields}>
          <PickField
            label="Add a language"
            value={null}
            none="Select"
            choices={allLanguages.filter((one) => !used.includes(one.value))}
            onChange={(next) => next && add(next)}
          />
          <TextField
            label="Add a custom language"
            letters={18}
            value={own}
            hint="Enter adds it."
            onChange={(next) => setOwn(next.replaceAll(",", ""))}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              add(own.trim());
            }}
          />
        </div>
      )}
      <ChoiceField
        label="Indicator that patient has no specified language"
        value={none.value}
        readOnly={readOnly}
        choices={[{ value: "", text: "None" }, ...words.map((word) => ({ value: word, text: word }))]}
        onChange={none.onChange}
      />
    </section>
  );
}
