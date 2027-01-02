// SPDX-License-Identifier: AGPL-3.0-or-later
// A screening group: when and where, the patients who are expected, and the screenings (FormScreenGroupEdit).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useForm } from "../../app/form";
import { isPrefOn, type Lists, useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useTell } from "../../app/notice";
import { PatientField } from "../../app/PatientField";
import { useSidePanel } from "../../app/panel";
import { nameOf, type PatientRow } from "../../app/patient";
import { hasFeature } from "../../app/picking/server";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card, PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { type Day, useToday } from "../../ui/dates";
import { ChoiceField, Fields, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { MenuButton } from "../../ui/Menu";
import { PickField } from "../../ui/PickField";
import { Loading } from "../../ui/States";
import { NewScreenings, StoredScreening, type Turn, whoOf } from "./ScreeningPanel";
import styles from "./Screenings.module.css";
import {
  choicesOf,
  findings,
  type Group,
  gradeWords,
  newSheetAddress,
  nextPerson,
  orderAfter,
  type Person,
  permissionWords,
  placeWords,
  raceWords,
  type Screening,
  sexWords,
  storedSheetAddress,
  urgencyWords,
  type Whole,
} from "./screening";

import { useEditPatient } from "./useEditPatient";

type GroupLists = Lists<"Providers" | "Counties" | "Sites" | "SheetDefs" | "Prefs">;
interface Expected {
  ScreenPatNum: number;
  PatNum: number;
  PatScreenPerm: Schemas["PatScreenPerm"];
}
interface Draft {
  SGDate: Day | null;
  Description: string;
  ProvNum: number | null;
  ProvName: string;
  County: string;
  GradeSchool: string;
  PlaceService: Schemas["PlaceOfService"];
  SheetDefNum: number | null;
  Patients: readonly Expected[];
}
const draftOf = (group: Group, people: readonly Schemas["ScreenPat"][], SGDate = group.SGDate ?? null): Draft => ({
  SGDate,
  Description: group.Description ?? "",
  ProvNum: group.ProvNum || null,
  ProvName: group.ProvName ?? "",
  County: group.County ?? "",
  GradeSchool: group.GradeSchool ?? "",
  PlaceService: group.PlaceService ?? "Office",
  SheetDefNum: group.SheetDefNum || null,
  Patients: people.map(({ ScreenPatNum = 0, PatNum, PatScreenPerm = "Unknown" }) => ({
    ScreenPatNum,
    PatNum: PatNum ?? 0,
    PatScreenPerm,
  })),
});
/** A new row goes without a number. */
const sentPeople = (all: readonly Expected[]) =>
  all.map(({ ScreenPatNum, ...one }) => (ScreenPatNum ? { ScreenPatNum, ...one } : one));

const reread = async (ScreenGroupNum: number) => {
  const { data } = await readNow("getScreenGroupEdit", { Path: { ScreenGroupNum } });
  return { fields: draftOf(data.Group, data.Patients), etag: data.GroupETag };
};

export function GroupPage({ ScreenGroupNum }: { ScreenGroupNum: number | null }) {
  const today = useToday();
  const { lists, error, refetch } = useLists("Providers", "Counties", "Sites", "SheetDefs", "Prefs");
  const answer = useApi(
    "getScreenGroupEdit",
    { Path: { ScreenGroupNum: ScreenGroupNum ?? 0 } },
    { isOn: ScreenGroupNum !== null },
  );
  // A new one is like the last one of today, as a school's classes come one after the other.
  const last = useApi(
    "listScreenGroups",
    { Query: { DateFrom: today, DateTo: today, Limit: 1_000 } },
    { isOn: ScreenGroupNum === null, old: { types: [] } },
  );
  const isNewReady = ScreenGroupNum === null && (last.data || last.error);
  if (lists && (answer.data || isNewReady))
    return <Loaded whole={answer.data?.data ?? null} like={last.data?.data.Items.at(-1) ?? {}} lists={lists} />;
  const fault = answer.error ?? error;
  return (
    <div className={styles.page}>
      <PageHead title="Screening Group" />
      {fault ? (
        <NotRead
          error={fault}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      ) : (
        <Loading />
      )}
    </div>
  );
}

function Loaded({ whole, like, lists }: { whole: Whole | null; like: Group; lists: GroupLists }) {
  const memory = useQueryClient();
  const today = useToday();
  const [{ after }, setAddress] = useAddress();
  const router = useRouter();
  const ask = useAsk();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const saving = useSave("saveScreenGroup", { record: "the screening group" });
  const deleting = useSave("deleteScreenGroup");
  const num = whole?.Group.ScreenGroupNum ?? null;
  const [stored] = useState(() => ({ fields: draftOf(like, [], today), etag: undefined }));
  /** The number of one that was new: the page goes on as its own. */
  const [made, setMade] = useState<number | null>(null);
  useEffect(() => {
    if (made !== null) setAddress({ group: String(made) }, { replace: true });
  }, [made, setAddress]);
  /** Names of those who were added here, until the group is read again. */
  const [added, setAdded] = useState<ReadonlyMap<number, string>>(new Map());
  const [chosen, setChosen] = useState<ReadonlySet<Key>>(new Set());

  const form = useForm<Draft>({
    stored: whole ? { fields: draftOf(whole.Group, whole.Patients), etag: whole.GroupETag } : stored,
    isNew: whole === null,
    check: ({ Description, SGDate }) => ({
      Description: Description.trim() ? null : "Description field cannot be blank.",
      SGDate: SGDate ? null : "Enter a date.",
    }),
    send: async (mine, changes, etag) => {
      const saved = await saving.save(
        {
          Body: {
            ...(num === null ? mine : { ...changes, ScreenGroupNum: num }),
            Patients: sentPeople(mine.Patients),
          },
        },
        num === null ? {} : { etag },
      );
      if (saved.ok && num === null) setMade(saved.data.ScreenGroupNum ?? null);
      return saved;
    },
    readAgain: async () => {
      if (num === null) return undefined;
      try {
        return await reread(num);
      } catch (error) {
        return error instanceof ApiError && error.status === 404 ? null : undefined;
      }
    },
  });
  const { mine, take, faults } = form;
  const refresh = () => {
    for (const name of ["getScreenGroupEdit", "listScreenGroups"]) void memory.invalidateQueries({ queryKey: [name] });
  };
  const usesSheets = isPrefOn(lists.Prefs, "ScreeningsUseSheets");
  const hasTeeth = !isPrefOn(lists.Prefs, "PracticeIsMedicalOnly");
  const noStart = num === null ? "Save the group first." : undefined;

  const people = useMemo(() => whole?.Patients ?? [], [whole]);
  const screenings = useMemo(() => whole?.Screens ?? [], [whole]);
  const personOf = (ScreenPatNum: number | null | undefined) =>
    (ScreenPatNum && people.find((one) => one.ScreenPatNum === ScreenPatNum)) || null;
  const nameOfExpected = ({ PatNum }: Expected) => {
    const stored = people.find((one) => one.PatNum === PatNum);
    return stored ? whoOf(stored) : (added.get(PatNum) ?? `Patient ${PatNum}`);
  };
  const isScreened = ({ ScreenPatNum }: { ScreenPatNum?: number }) =>
    Boolean(ScreenPatNum) && screenings.some((one) => one.ScreenPatNum === ScreenPatNum);

  const { missing, may } = useRights();
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  // One of today without a screening goes without the permission, as the server has it.
  const isEmpty = whole?.Group.SGDate === today && screenings.length === 0;
  const mayDelete =
    hasFeature(parts, "/screengroups/{ScreenGroupNum}", "AsksPermission") && !isEmpty ? missing("SheetDelete") : {};
  const editPatient = useEditPatient((PatNum) => {
    const numbers = people.filter((one) => one.PatNum === PatNum).map(({ ScreenPatNum }) => ScreenPatNum);
    return screenings.flatMap(({ ScreenNum, ScreenPatNum }) =>
      ScreenNum && ScreenPatNum && numbers.includes(ScreenPatNum) ? [ScreenNum] : [],
    );
  }, refresh);

  const save = async () => {
    const isSaved = await form.save();
    refresh();
    if (isSaved) tell({ kind: "done", text: "The screening group is saved." });
    return isSaved;
  };
  const remove = async () => {
    if (num === null) return;
    const isSure = await ask({
      title: "Delete this screening group?",
      text: "Are you sure you want to delete this screening group? All screenings in this group will be deleted.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const isGone = await form.sendWith((_, etag) => deleting.save({ Path: { ScreenGroupNum: num } }, { etag }), {
      isAnyway: true,
    });
    refresh();
    if (isGone) setAddress({ group: undefined }, { replace: true });
  };
  const add = (PatNum: number | null, row: PatientRow | null) => {
    if (PatNum === null) return;
    if (mine.Patients.some((one) => one.PatNum === PatNum)) {
      setChosen(new Set([PatNum]));
      tell({ kind: "info", text: "This patient is in the screening group already." });
      return;
    }
    if (row) setAdded((now) => new Map(now).set(PatNum, nameOf(row)));
    form.set({ Patients: [...mine.Patients, { ScreenPatNum: 0, PatNum, PatScreenPerm: "Unknown" }] });
  };
  const allow = (PatNums: readonly number[], PatScreenPerm: Expected["PatScreenPerm"]) =>
    form.set({
      Patients: mine.Patients.map((one) => (PatNums.includes(one.PatNum) ? { ...one, PatScreenPerm } : one)),
    });
  const common = { ScreenGroupNum: num ?? 0, hasTeeth, onClose: close };

  /** What the list and the screenings are now, with the numbers of who was just added. */
  const readNowFor = async (ScreenGroupNum: number): Promise<Whole | null> => {
    if (form.isUnsaved && !(await save())) return null;
    try {
      return (await readNow("getScreenGroupEdit", { Path: { ScreenGroupNum } })).data;
    } catch (error) {
      tell({ kind: "danger", text: troubleOf(error).title });
      return null;
    }
  };
  const layouts = lists.SheetDefs.filter(({ SheetType }) => SheetType === "Screening");
  const fill = (now: Whole, person: Person | null, isReplaced = false) => {
    const address = newSheetAddress(now.Group, person, layouts);
    if (isReplaced) router.history.replace(address);
    else router.history.push(address);
  };
  /** The first from there on who may be screened and wasn't yet. */
  const findNext = (now: Whole, from: number): Person | null => {
    const done = new Set(now.Screens.map(({ ScreenPatNum }) => ScreenPatNum));
    const person = nextPerson(now.Patients, (one) => done.has(one.ScreenPatNum), Math.max(0, from));
    if (!person) tell({ kind: "info", text: "Nobody is left who is allowed and wasn't screened yet." });
    return person;
  };
  const start = async () => {
    const now = num !== null && (await readNowFor(num));
    if (!now) return;
    const [PatNum] = [...chosen];
    const person = findNext(
      now,
      now.Patients.findIndex((one) => one.PatNum === PatNum),
    );
    if (!person) return;
    if (usesSheets) return fill(now, person);
    const done = new Set(now.Screens.map(({ ScreenPatNum }) => ScreenPatNum));
    const isDone = (one: Person) => done.has(one.ScreenPatNum);
    const next = (turn: Turn): Turn | null => {
      done.add(turn.person?.ScreenPatNum);
      const at = now.Patients.findIndex((one) => one.ScreenPatNum === turn.person?.ScreenPatNum);
      const following = nextPerson(now.Patients, isDone, at + 1);
      return following && { ...turn, person: following, order: turn.order + 1 };
    };
    const first: Turn = { person, order: orderAfter(now.Screens), GradeLevel: "Unknown", Age: "" };
    void open(<NewScreenings first={first} next={next} {...common} />, { name: "new screenings" });
  };
  const addAnonymous = async () => {
    const now = num !== null && (await readNowFor(num));
    if (!now) return;
    if (usesSheets) return fill(now, null);
    const last = now.Screens.at(-1);
    const first: Turn = {
      person: null,
      order: orderAfter(now.Screens),
      GradeLevel: last?.GradeLevel ?? "Unknown",
      Age: last?.Age ? String(last.Age) : "",
    };
    const next = (turn: Turn, { GradeLevel, Age }: { GradeLevel: Turn["GradeLevel"]; Age: string }): Turn => ({
      person: null,
      order: turn.order + 1,
      GradeLevel,
      Age,
    });
    void open(<NewScreenings first={first} next={next} {...common} />, { name: "new screenings" });
  };
  const show = (one: Screening) => {
    // Without the setting a screening is opened as its values, as in the Windows app, also where it has a sheet.
    if (usesSheets && one.SheetNum && whole) {
      router.history.push(storedSheetAddress(whole.Group, one.SheetNum, personOf(one.ScreenPatNum)));
      return;
    }
    void open(<StoredScreening num={one.ScreenNum ?? 0} person={personOf(one.ScreenPatNum)} {...common} />, {
      name: `screening ${one.ScreenNum}`,
    });
  };

  // Back from a sheet with Save & Next: the sheet of whoever comes then takes this page's place.
  const isGoingOn = useRef(after !== undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page begins
  useEffect(() => {
    if (!isGoingOn.current || num === null) return;
    isGoingOn.current = false;
    void readNowFor(num).then((now) => {
      if (!now) return setAddress({ group: String(num) }, { replace: true });
      const at = now.Patients.findIndex(({ ScreenPatNum }) => String(ScreenPatNum) === after);
      const person = after === "nobody" ? null : findNext(now, at + 1);
      if (after === "nobody" || person) fill(now, person, true);
      else setAddress({ group: String(num) }, { replace: true });
    });
  }, []);

  const provider = lists.Providers.find(({ ProvNum }) => ProvNum === mine.ProvNum);
  const expectedColumns: readonly Column<Expected>[] = [
    { id: "patient", head: "Patient", width: 180, grow: 2, text: nameOfExpected },
    { id: "permission", head: "Permission", width: 110, text: ({ PatScreenPerm }) => permissionWords[PatScreenPerm] },
    { id: "screened", head: "Screened", width: 80, text: (one) => (isScreened(one) ? "Yes" : "") },
  ];
  const marked = mine.Patients.filter(({ PatNum }) => chosen.has(PatNum)).map(({ PatNum }) => PatNum);
  const permissionEntries = (of: readonly number[]) =>
    choicesOf(permissionWords).map(({ value, text }) => ({
      text,
      isChecked: of.length > 0 && mine.Patients.every((one) => !of.includes(one.PatNum) || one.PatScreenPerm === value),
      onSelect: () => allow(of, value),
    }));
  return (
    <div className={styles.page}>
      <PageHead
        title={num === null ? "New Screening Group" : whole?.Group.Description || "Screening Group"}
        actions={
          <>
            {num !== null && (
              <Button kind="danger" {...mayDelete} onPress={() => void remove()}>
                Delete
              </Button>
            )}
            <Button onPress={() => setAddress({ group: undefined })}>All Groups</Button>
            <Button kind="primary" busy={form.isSaving} onPress={() => void save()}>
              Save
            </Button>
          </>
        }
      />
      {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      <div className={styles.parts}>
        <Card title="Group">
          <Fields>
            <DateField label="Date" required value={mine.SGDate} fault={faults.SGDate} onChange={take("SGDate")} />
            <TextField
              label="Description"
              required
              maxLength={255}
              value={mine.Description}
              fault={faults.Description}
              onChange={take("Description")}
            />
            <PickField
              label="Provider"
              canBeNone
              value={mine.ProvNum}
              choices={lists.Providers.map((one) => ({
                value: one.ProvNum,
                text: `${one.Abbr} ${[one.LName, one.FName].filter(Boolean).join(", ")}`,
                isHidden: one.IsHidden && one.ProvNum !== mine.ProvNum,
              }))}
              onChange={(ProvNum) => {
                const one = lists.Providers.find((each) => each.ProvNum === ProvNum);
                form.set({ ProvNum, ...(one && { ProvName: `${one.LName}, ${one.FName}` }) });
              }}
            />
            {/* Somebody else's name is no longer that provider's. */}
            <TextField
              label="Screener"
              maxLength={255}
              value={mine.ProvName}
              hint={provider ? undefined : "A name, also of somebody who is no provider here"}
              onChange={(ProvName) => form.set({ ProvName, ProvNum: null })}
            />
            <PickField
              label="County"
              canBeNone
              value={mine.County || null}
              choices={withOwn(
                lists.Counties.map(({ CountyName }) => CountyName),
                mine.County,
              )}
              onChange={(County) => form.set({ County: County ?? "" })}
            />
            <PickField
              label="School"
              canBeNone
              value={mine.GradeSchool || null}
              choices={withOwn(
                lists.Sites.map(({ Description }) => Description),
                mine.GradeSchool,
              )}
              onChange={(GradeSchool) => form.set({ GradeSchool: GradeSchool ?? "" })}
            />
            <ChoiceField
              label="Place of Service"
              value={mine.PlaceService}
              choices={choicesOf(placeWords)}
              onChange={take("PlaceService")}
            />
            {usesSheets && (
              <PickField
                label="Sheet"
                canBeNone
                none="Default"
                value={mine.SheetDefNum}
                choices={layouts.map((one) => ({
                  value: one.SheetDefNum,
                  text: one.Description,
                }))}
                onChange={take("SheetDefNum")}
              />
            )}
          </Fields>
        </Card>
        <Card
          title={`Patients for Screening: ${mine.Patients.length}`}
          actions={
            <Button
              kind="primary"
              why={mine.Patients.length === 0 ? "No patients to screen." : noStart}
              onPress={() => void start()}
            >
              Start Screens
            </Button>
          }
        >
          <div className={styles.stack}>
            <PatientField label="Add Patient" value={null} onChange={add} />
            <div className={styles.list}>
              <Grid
                label="Patients for Screening"
                rows={mine.Patients}
                columns={expectedColumns}
                rowKey={({ PatNum }) => PatNum}
                selection="many"
                selected={chosen}
                onSelect={setChosen}
                onOpen={({ PatNum }) => may("PatientEdit") && void editPatient(PatNum)}
                menu={([one, ...others]) => [
                  ...(one && others.length === 0
                    ? [
                        {
                          text: "Edit Patient",
                          keys: "Enter",
                          ...missing("PatientEdit"),
                          onSelect: () => void editPatient(one.PatNum),
                        },
                      ]
                    : []),
                  ...permissionEntries([one, ...others].flatMap((each) => (each ? [each.PatNum] : []))),
                ]}
                keepsOrder
                empty="Nobody yet."
              />
            </div>
            <div className={styles.filters}>
              <MenuButton
                entries={permissionEntries(marked)}
                why={marked.length === 0 ? "Choose patients in the list first." : undefined}
              >
                Set Permission
              </MenuButton>
              <Button
                why={marked.length === 0 ? "Please select a patient to remove first." : undefined}
                onPress={() => form.set({ Patients: mine.Patients.filter(({ PatNum }) => !chosen.has(PatNum)) })}
              >
                Remove
              </Button>
            </div>
          </div>
        </Card>
      </div>
      <Card
        title={`Screenings: ${screenings.length}`}
        actions={
          <Button icon="add" why={noStart} onPress={() => void addAnonymous()}>
            Add Anonymous
          </Button>
        }
      >
        <div className={styles.list}>
          <Grid
            label="Screenings"
            rows={screenings}
            columns={columnsOf(personOf, hasTeeth)}
            rowKey={({ ScreenNum }) => ScreenNum ?? 0}
            onOpen={show}
            menu={([one]) => (one ? [{ text: "Open", keys: "Enter", onSelect: () => show(one) }] : [])}
            note={(one) =>
              isOfAnother(one, personOf(one.ScreenPatNum)) ? "Its sheet is another patient's: check it." : undefined
            }
            empty="No screening yet."
          />
        </div>
      </Card>
    </div>
  );
}

/** What isn't in its list any more shows all the same. */
const withOwn = (names: readonly string[], own: string) =>
  [...new Set([...names, ...(own ? [own] : [])])].filter(Boolean).map((name) => ({ value: name, text: name }));

const isOfAnother = ({ SheetPatNum }: Screening, person: Person | null): boolean =>
  person !== null && SheetPatNum !== null && SheetPatNum !== person.PatNum;

const columnsOf = (
  personOf: (ScreenPatNum: number | null | undefined) => Person | null,
  hasTeeth: boolean,
): readonly Column<Screening>[] => [
  {
    id: "order",
    head: "#",
    width: 44,
    align: "right",
    text: ({ ScreenGroupOrder }) => String(ScreenGroupOrder ?? ""),
    sortBy: ({ ScreenGroupOrder }) => ScreenGroupOrder ?? 0,
  },
  {
    id: "name",
    head: "Name",
    width: 150,
    grow: 1,
    text: ({ ScreenPatNum }) => {
      const person = personOf(ScreenPatNum);
      return person ? whoOf(person) : "Anonymous";
    },
  },
  { id: "grade", head: "Grade", width: 96, text: ({ GradeLevel }) => gradeWords[GradeLevel ?? "Unknown"] },
  { id: "age", head: "Age", width: 48, align: "right", text: ({ Age }) => (Age ? String(Age) : "") },
  { id: "race", head: "Race", width: 130, text: ({ RaceOld }) => raceWords[RaceOld ?? "Unknown"] },
  { id: "sex", head: "Sex", width: 72, text: ({ Gender }) => sexWords[Gender ?? "Unknown"] },
  { id: "urgency", head: "Urgency", width: 96, text: ({ Urgency }) => urgencyWords[Urgency ?? "Unknown"] },
  ...(hasTeeth
    ? findings.map(
        ([field, _name, head]): Column<Screening> => ({
          id: field,
          head,
          width: 72,
          text: (one) => (one[field] === "Yes" ? "Yes" : ""),
        }),
      )
    : []),
  { id: "comments", head: "Comments", width: 160, grow: 2, text: ({ Comments }) => Comments ?? "" },
];
