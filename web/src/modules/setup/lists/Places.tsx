// SPDX-License-Identifier: AGPL-3.0-or-later
// Sites, counties, zip codes and state abbreviations (FrmSites.xaml.cs, FormCounties.cs, FrmZipCodes.xaml.cs, FormStateAbbrs.cs). Each is a
// list of its own in the old menu, so each has its address; without one all four stand there.
import { useState } from "react";
import { type ListRows, prefOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { useChoose } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { places } from "../practice/page";
import { type FieldOf, RecordPanel } from "../RecordPanel";
import { changed, type Table, useTable } from "../table";
import { Rows } from "./Rows";
import { countyFault, hasMedicaidLength, inOrder, isSaid, townsOf } from "./rules";

type Site = ListRows["Sites"];
type County = ListRows["Counties"];
type ZipCode = ListRows["ZipCodes"];
type State = ListRows["StateAbbrs"];
type Place = NonNullable<Site["PlaceService"]>;

export function Sites() {
  const { lists, error, refetch } = useLists("Sites", "Providers", "ZipCodes", "Prefs");
  const { missing, may } = useRights();
  const { save, remove, isSaving } = useTable<"SiteNum", Site>({
    lists: ["Sites"],
    key: "SiteNum",
    get: "getSite",
    create: "createSite",
    update: "updateSite",
    remove: "deleteSite",
  });
  const zips = lists?.ZipCodes ?? [];
  const isInCanada = isCanadian(lists?.Prefs ?? []);
  return (
    <Rows
      title="Sites"
      one="site"
      about="For mobile clinics and public health."
      rows={lists && inOrder(lists.Sites, ({ Description }) => [Description])}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      rowKey={(row) => row.SiteNum}
      nameOf={(row) => row.Description}
      wordsOf={(row) => [row.Description, row.PlaceService, row.Note, row.City]}
      columns={[
        { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
        { id: "place", head: "Place of Service", kind: "show", show: (row) => row.PlaceService },
        { id: "note", head: "Note", kind: "show", isExtra: true, show: (row) => row.Note },
      ]}
      form={{
        first: (row) => ({
          Description: row?.Description ?? "",
          PlaceService: row?.PlaceService ?? ("Office" as Place),
          ProvNum: row?.ProvNum ?? null,
          Address: row?.Address ?? "",
          Address2: row?.Address2 ?? "",
          City: row?.City ?? "",
          State: row?.State ?? "",
          Zip: row?.Zip ?? "",
          Note: row?.Note ?? "",
        }),
        fields: (row) => (now) => [
          { kind: "text", name: "Description", label: "Description", required: true },
          {
            kind: "choice",
            name: "PlaceService",
            label: "Place of Service",
            choices: places.map((value) => ({ value, text: value })),
          },
          {
            kind: "record",
            name: "ProvNum",
            label: "Provider",
            choices: (lists?.Providers ?? [])
              .filter(({ IsHidden, ProvNum }) => !IsHidden || ProvNum === row?.ProvNum)
              .map(({ ProvNum, Abbr }) => ({ value: ProvNum, text: Abbr })),
          },
          { kind: "text", name: "Address", label: "Address", maxLength: 100 },
          { kind: "text", name: "Address2", label: "Address2", maxLength: 100 },
          { kind: "text", name: "City", label: "City", maxLength: 100 },
          { kind: "text", name: "State", label: isInCanada ? "Province" : "ST", maxLength: 100, letters: 5 },
          {
            kind: "own",
            label: "zip",
            show: (_, set) => (
              <Zip now={now} all={zips} onChange={set} readOnly={!may("Setup")} isInCanada={isInCanada} />
            ),
          },
          { kind: "note", name: "Note", label: "Note" },
        ],
        faultOf: ({ Description }) => (Description ? null : "Description cannot be blank."),
        save: (row, draft) => save(row, row ? changed(draft, row) : draft),
        isSaving,
      }}
      remove={remove}
      removeText="Not while a patient belongs to it."
    />
  );
}

interface Town {
  Zip: string;
  City: string;
  State: string;
}
const townOf = (row: ZipCode): Town => ({ Zip: row.ZipCodeDigits, City: row.City, State: row.State });

/**
 * Leaving it brings the city and the state, while neither is there. The arrow has those that are used often, and the way to change or add one in the
 * list of zip codes, which brings its town too.
 */
function Zip({
  now,
  all,
  readOnly,
  isInCanada,
  onChange,
}: {
  now: Town;
  all: readonly ZipCode[];
  readOnly: boolean;
  isInCanada: boolean;
  onChange: (town: Partial<Town>) => void;
}) {
  const choose = useChoose();
  const { open } = useSidePanel();
  const [fault, setFault] = useState<string>();
  const towns = townsOf(now, all);
  /** The only one, or the one that somebody chooses. */
  const oneOf = async (some: readonly ZipCode[]): Promise<ZipCode | undefined> => {
    if (some.length < 2) return some[0];
    const choices = some.map((one) => ({ value: String(one.ZipCodeNum), label: `${one.City}, ${one.State}` }));
    const text = "Several towns have this zip code.";
    const chosen = await choose({ title: "Select Zipcode", text, choices });
    return some.find(({ ZipCodeNum }) => String(ZipCodeNum) === chosen);
  };
  const leave = async () => {
    const town = readOnly ? undefined : await oneOf(towns ?? []);
    if (town) onChange(townOf(town));
  };
  const show = (row: ZipCode | undefined) =>
    void open(
      (close) => <ZipCodePanel {...{ row, isInCanada }} digits={now.Zip} onSaved={onChange} onClose={close} />,
      {
        name: `zip code ${row?.ZipCodeNum ?? "new"}`,
        comesBack: true,
        keepsPage: true,
      },
    );
  const edit = async () => {
    if (!now.Zip) return setFault(`Please enter a ${isInCanada ? "Postal Code" : "zipcode"} first.`);
    const same = all.filter(({ ZipCodeDigits }) => ZipCodeDigits === now.Zip);
    const row = await oneOf(same);
    if (row || same.length === 0) show(row);
  };
  const often = all.filter(({ IsFrequent }) => IsFrequent);
  return (
    <>
      <TextField
        label={isInCanada ? "Postal Code" : "Zip"}
        maxLength={100}
        letters={14}
        value={now.Zip}
        readOnly={readOnly}
        fault={fault}
        onChange={(Zip) => {
          setFault(undefined);
          onChange({ Zip });
        }}
        onBlur={() => void leave()}
        {...(!readOnly && {
          after: (
            <MenuButton
              kind="subtle"
              icon="down"
              iconAfter={undefined}
              iconOnly
              entries={[
                ...often.map((one) => ({
                  text: `${one.ZipCodeDigits} (${one.City})`,
                  onSelect: () => onChange(townOf(one)),
                })),
                ...(often.length > 0 ? (["line"] as const) : []),
                { text: isInCanada ? "Edit Postal" : "Edit Zip", icon: "edit", onSelect: () => void edit() },
              ]}
            >
              Choose Zip
            </MenuButton>
          ),
        })}
      />
      {towns?.length === 0 && !readOnly && (
        <p>
          {`It isn't in the list of ${isInCanada ? "postal" : "zip"} codes. `}
          <Button onPress={() => show(undefined)}>{`Add ${isInCanada ? "Postal" : "Zip"} Code`}</Button>
        </p>
      )}
    </>
  );
}

const zipTable: Table<"ZipCodeNum"> = {
  lists: ["ZipCodes"],
  key: "ZipCodeNum",
  get: "getZipCode",
  create: "createZipCode",
  update: "updateZipCode",
  remove: "deleteZipCode",
};
type ZipDraft = Pick<ZipCode, "ZipCodeDigits" | "City" | "State" | "IsFrequent">;
const zipDraft = (row: ZipCode | undefined, digits = ""): ZipDraft => ({
  ZipCodeDigits: row?.ZipCodeDigits ?? digits,
  City: row?.City ?? "",
  State: row?.State ?? "",
  IsFrequent: row?.IsFrequent ?? false,
});
/** In Canada they are postal codes of provinces. */
const isCanadian = (prefs: readonly ListRows["Prefs"][]) => prefOf(prefs, "LanguageAndRegion").endsWith("CA");
const zipFields = (isInCanada: boolean) => (): readonly FieldOf<ZipDraft>[] => [
  {
    kind: "text",
    name: "ZipCodeDigits",
    label: isInCanada ? "Postal Code" : "Zip Code",
    required: true,
    maxLength: 20,
  },
  { kind: "text", name: "City", label: "City", required: true, maxLength: 100, capitals: 1 },
  {
    kind: "text",
    name: "State",
    label: isInCanada ? "Province" : "ST",
    required: true,
    maxLength: 20,
    letters: 5,
    capitals: 2,
  },
  { kind: "switch", name: "IsFrequent", label: "Used Frequently" },
];
const zipFault = ({ ZipCodeDigits, City, State }: ZipDraft) =>
  ZipCodeDigits && City && State ? null : "City, State, or Zip cannot be left blank.";

/** One of the list, over the site whose zip code it is. */
function ZipCodePanel({
  row,
  digits,
  isInCanada,
  onSaved,
  onClose,
}: {
  row: ZipCode | undefined;
  digits: string;
  isInCanada: boolean;
  onSaved: (town: Town) => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useTable<"ZipCodeNum", ZipCode>(zipTable);
  return (
    <RecordPanel<ZipDraft>
      title={`${row ? "Edit" : "Add"} ${isInCanada ? "Postal" : "Zip"} Code`}
      first={zipDraft(row, digits)}
      fields={zipFields(isInCanada)}
      faultOf={zipFault}
      onSave={async (draft) => {
        const fault = await save(row, row ? changed(draft, row) : draft);
        if (!fault) onSaved({ Zip: draft.ZipCodeDigits, City: draft.City, State: draft.State });
        return fault;
      }}
      isSaving={isSaving}
      onClose={onClose}
    />
  );
}

export function Counties() {
  const { lists, error, refetch } = useLists("Counties");
  const { missing } = useRights();
  const { save, remove, isSaving } = useTable<"CountyNum", County>({
    lists: ["Counties"],
    key: "CountyNum",
    get: "getCounty",
    create: "createCounty",
    update: "updateCounty",
    remove: "deleteCounty",
  });
  return (
    <Rows
      title="Counties"
      one="county"
      about="For public health."
      rows={lists && inOrder(lists.Counties, ({ CountyName }) => [CountyName])}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      rowKey={(row) => row.CountyNum}
      nameOf={(row) => row.CountyName}
      wordsOf={(row) => [row.CountyName, row.CountyCode]}
      columns={[
        { id: "name", head: "County Name", kind: "show", show: (row) => row.CountyName },
        { id: "code", head: "County Code", kind: "show", show: (row) => row.CountyCode },
      ]}
      form={{
        first: (row) => ({ CountyName: row?.CountyName ?? "", CountyCode: row?.CountyCode ?? "" }),
        fields: () => () => [
          { kind: "text", name: "CountyName", label: "County Name", required: true, capitals: 1 },
          { kind: "text", name: "CountyCode", label: "County Code", hint: "Use varies" },
        ],
        faultOf: ({ CountyName }, row) => countyFault(CountyName, row?.CountyNum ?? 0, lists?.Counties ?? []),
        save: (row, draft) => save(row, row ? changed(draft, row) : draft),
        isSaving,
      }}
      remove={remove}
      removeText="Not while a patient lives there."
    />
  );
}

export function ZipCodes() {
  const { lists, error, refetch } = useLists("ZipCodes", "Prefs");
  const isInCanada = isCanadian(lists?.Prefs ?? []);
  const { save, remove, isSaving } = useTable<"ZipCodeNum", ZipCode>(zipTable);
  return (
    <Rows
      title={isInCanada ? "Postal Codes" : "Zip Codes"}
      one={isInCanada ? "postal code" : "zip code"}
      rows={lists && inOrder(lists.ZipCodes, ({ ZipCodeDigits, City }) => [ZipCodeDigits, City])}
      error={error}
      onRetry={refetch}
      rowKey={(row) => row.ZipCodeNum}
      nameOf={(row) => `${row.ZipCodeDigits} ${row.City}`}
      wordsOf={(row) => [row.ZipCodeDigits, row.City, row.State]}
      columns={[
        { id: "zip", head: isInCanada ? "Postal" : "Zip Code", kind: "show", show: (row) => row.ZipCodeDigits },
        { id: "city", head: "City", kind: "show", show: (row) => row.City },
        { id: "state", head: isInCanada ? "Prov" : "State", kind: "show", show: (row) => row.State },
        { id: "often", head: "Frequent", kind: "show", show: (row) => (row.IsFrequent ? "Yes" : "") },
      ]}
      form={{
        first: (row) => zipDraft(row),
        fields: () => zipFields(isInCanada),
        faultOf: zipFault,
        save: (row, draft) => save(row, row ? changed(draft, row) : draft),
        isSaving,
      }}
      remove={remove}
    />
  );
}

export function States() {
  const { lists, error, refetch } = useLists("StateAbbrs", "Prefs");
  const { missing } = useRights();
  const { save, remove, isSaving } = useTable<"StateAbbrNum", State>({
    lists: ["StateAbbrs"],
    key: "StateAbbrNum",
    get: "getStateAbbr",
    create: "createStateAbbr",
    update: "updateStateAbbr",
    remove: "deleteStateAbbr",
  });
  const hasLength = hasMedicaidLength(lists?.Prefs ?? []);
  return (
    <Rows
      title="State Abbreviations"
      one="state"
      rows={lists && inOrder(lists.StateAbbrs, ({ Abbr }) => [Abbr])}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      rowKey={(row) => row.StateAbbrNum}
      nameOf={(row) => row.Description}
      wordsOf={(row) => [row.Description, row.Abbr]}
      columns={[
        { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
        { id: "abbr", head: "Abbr", kind: "show", show: (row) => row.Abbr },
        ...(hasLength
          ? ([
              {
                id: "length",
                head: "Medicaid ID Length",
                kind: "show",
                show: (row: State) => row.MedicaidIDLength || "",
              },
            ] as const)
          : []),
      ]}
      form={{
        first: (row) => ({
          Description: row?.Description ?? "",
          Abbr: row?.Abbr ?? "",
          length: row?.MedicaidIDLength ? String(row.MedicaidIDLength) : "",
        }),
        fields: () => () => [
          { kind: "text", name: "Description", label: "Description", required: true, maxLength: 50 },
          { kind: "text", name: "Abbr", label: "Abbreviation", required: true, maxLength: 50 },
          {
            kind: "text",
            name: "length",
            label: "Medicaid ID Length",
            isNumber: true,
            maxLength: 3,
            isOff: !hasLength,
          },
        ],
        faultOf: ({ Description, Abbr, length }) => {
          if (!isSaid(Description)) return "Description cannot be blank.";
          if (!isSaid(Abbr)) return "Abbreviation cannot be blank.";
          return /^\d*$/.test(length.trim()) ? null : "Medicaid ID length is invalid.";
        },
        save: (row, { length, ...draft }) => {
          const whole = { ...draft, ...(hasLength && { MedicaidIDLength: Number(length) }) };
          return save(row, row ? changed(whole, row) : whole);
        },
        isSaving,
      }}
      remove={remove}
    />
  );
}
