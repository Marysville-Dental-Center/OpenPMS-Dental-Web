// SPDX-License-Identifier: AGPL-3.0-or-later
// Sites, counties, zip codes and state abbreviations (FrmSites.xaml.cs, FormCounties.cs, FrmZipCodes.xaml.cs, FormStateAbbrs.cs). Each is a
// list of its own in the old menu, so each has its address; without one all four stand there.
import { type ListRows, useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useChoose } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { places } from "../practice/page";
import { changed, useTable } from "../table";
import { Rows } from "./Rows";
import { countyFault, hasMedicaidLength, inOrder, isSaid, townsOf } from "./rules";

type Site = ListRows["Sites"];
type County = ListRows["Counties"];
type ZipCode = ListRows["ZipCodes"];
type State = ListRows["StateAbbrs"];
type Place = NonNullable<Site["PlaceService"]>;

export function Sites() {
  const { lists, error, refetch } = useLists("Sites", "Providers", "ZipCodes");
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
          { kind: "text", name: "State", label: "ST", maxLength: 100, letters: 5 },
          {
            kind: "own",
            label: "zip",
            show: (_, set) => <Zip now={now} all={zips} onChange={set} readOnly={!may("Setup")} />,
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

/** Leaving it brings the city and the state, while neither is there. The arrow has those that are used often. */
function Zip({
  now,
  all,
  readOnly,
  onChange,
}: {
  now: Town;
  all: readonly ZipCode[];
  readOnly: boolean;
  onChange: (town: Partial<Town>) => void;
}) {
  const choose = useChoose();
  const towns = townsOf(now, all);
  const leave = async () => {
    const [first, ...others] = towns ?? [];
    if (!first || readOnly) return;
    if (others.length === 0) return onChange(townOf(first));
    const choices = [first, ...others].map((one) => ({
      value: String(one.ZipCodeNum),
      label: `${one.City}, ${one.State}`,
    }));
    const text = "Several towns have this zip code.";
    const chosen = await choose({ title: "Select Zipcode", text, choices });
    const town = all.find(({ ZipCodeNum }) => String(ZipCodeNum) === chosen);
    if (town) onChange(townOf(town));
  };
  const often = all.filter(({ IsFrequent }) => IsFrequent);
  return (
    <TextField
      label="Zip"
      maxLength={100}
      letters={14}
      value={now.Zip}
      readOnly={readOnly}
      {...(towns?.length === 0 && { hint: "It isn't in the list of zip codes. One adds it under Zip Codes." })}
      onChange={(Zip) => onChange({ Zip })}
      onBlur={() => void leave()}
      {...(often.length > 0 &&
        !readOnly && {
          after: (
            <MenuButton
              kind="subtle"
              icon="down"
              iconAfter={undefined}
              iconOnly
              entries={often.map((one) => ({
                text: `${one.ZipCodeDigits} (${one.City})`,
                onSelect: () => onChange(townOf(one)),
              }))}
            >
              Choose Zip
            </MenuButton>
          ),
        })}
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
  const { lists, error, refetch } = useLists("ZipCodes");
  const { save, remove, isSaving } = useTable<"ZipCodeNum", ZipCode>({
    lists: ["ZipCodes"],
    key: "ZipCodeNum",
    get: "getZipCode",
    create: "createZipCode",
    update: "updateZipCode",
    remove: "deleteZipCode",
  });
  return (
    <Rows
      title="Zip Codes"
      one="zip code"
      rows={lists && inOrder(lists.ZipCodes, ({ ZipCodeDigits, City }) => [ZipCodeDigits, City])}
      error={error}
      onRetry={refetch}
      rowKey={(row) => row.ZipCodeNum}
      nameOf={(row) => `${row.ZipCodeDigits} ${row.City}`}
      wordsOf={(row) => [row.ZipCodeDigits, row.City, row.State]}
      columns={[
        { id: "zip", head: "Zip Code", kind: "show", show: (row) => row.ZipCodeDigits },
        { id: "city", head: "City", kind: "show", show: (row) => row.City },
        { id: "state", head: "State", kind: "show", show: (row) => row.State },
        { id: "often", head: "Frequent", kind: "show", show: (row) => (row.IsFrequent ? "Yes" : "") },
      ]}
      form={{
        first: (row) => ({
          ZipCodeDigits: row?.ZipCodeDigits ?? "",
          City: row?.City ?? "",
          State: row?.State ?? "",
          IsFrequent: row?.IsFrequent ?? false,
        }),
        fields: () => () => [
          { kind: "text", name: "ZipCodeDigits", label: "Zip Code", required: true, maxLength: 20 },
          { kind: "text", name: "City", label: "City", required: true, maxLength: 100, capitals: 1 },
          { kind: "text", name: "State", label: "ST", required: true, maxLength: 20, letters: 5, capitals: 2 },
          { kind: "switch", name: "IsFrequent", label: "Used Frequently" },
        ],
        faultOf: ({ ZipCodeDigits, City, State }) =>
          ZipCodeDigits && City && State ? null : "City, State, or Zip cannot be left blank.",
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
