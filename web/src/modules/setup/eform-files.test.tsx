// SPDX-License-Identifier: AGPL-3.0-or-later
// eForms as files: what is written is read again as it was, a file as the Windows app writes one is taken, and what is none, or has something that
// nobody knows, is refused with the reason.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import * as exports from "../../app/exports";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { copyOf, type Whole } from "./eforms/eforms";
import { byName, fromXml, mostBytes, readFile, textOf, toXml } from "./eforms/file";
import { openAt } from "./testing";

giveSizes();

/** As XmlSerializer writes it, in the order of the program; of an older one without the newest members. */
const exported = (more = "", fields = "", head = "") => `<?xml version="1.0" encoding="utf-8"?>
<EFormDef xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <IsNew>false</IsNew>
  <EFormDefNum>0</EFormDefNum>
  <FormType>Consent</FormType>
  <Description>Made-up consent</Description>
  <DateTCreated>2026-06-03T09:06:37</DateTCreated>
  <IsInternalHidden>false</IsInternalHidden>${head}
  <ListEFormFieldDefs>
    <EFormFieldDef>
      <IsNew>false</IsNew>
      <EFormFieldDefNum>3460</EFormFieldDefNum>
      <EFormDefNum>0</EFormDefNum>
      <FieldType>Label</FieldType>
      <DbLink />
      <ValueLabel>&lt;FlowDocument&gt;
  &lt;Paragraph&gt;Made-up &amp;amp; short&lt;/Paragraph&gt;
&lt;/FlowDocument&gt;</ValueLabel>
      <ItemOrder>0</ItemOrder>
      <PickListVis />
      <IsHorizStacking>true</IsHorizStacking>
      <Width>50</Width>${more}
    </EFormFieldDef>${fields}
  </ListEFormFieldDefs>
  <IsDeleted>false</IsDeleted>
</EFormDef>`;
const why = (text: string) => {
  const read = fromXml(text);
  return "why" in read ? read.why : "";
};

test("a file of the program: its fields as they are, and what is its own is left to the one that is new here", () => {
  const read = fromXml(exported("", "", "\n  <MaxWidth>600</MaxWidth>\n  <SaveImageCategory>77</SaveImageCategory>"));
  expect(read).toEqual({
    def: { FormType: "Consent", Description: "Made-up consent", IsInternalHidden: false, MaxWidth: 600 },
    fields: [
      {
        FieldType: "Label",
        DbLink: "",
        ValueLabel: "<FlowDocument>\n  <Paragraph>Made-up &amp; short</Paragraph>\n</FlowDocument>",
        PickListVis: "",
        IsHorizStacking: true,
        Width: 50,
        FontScale: 100,
        SpaceBelow: -1,
        SpaceToRight: -1,
      },
    ],
    hasCategory: true,
  });
});

const whole = {
  EFormDef: {
    EFormDefNum: 5,
    Description: "A & B <one>",
    FormType: "MedicalHistory",
    DateTCreated: "2026-06-03T09:06:37-07:00",
    IsInternalHidden: false,
    MaxWidth: 700,
    RevID: 4,
    ShowLabelsBold: true,
    SpaceBelowEachField: -1,
    SpaceToRightEachField: 12,
    SaveImageCategory: null,
  },
  Fields: [
    {
      EFormFieldDefNum: 7,
      EFormDefNum: 5,
      ItemOrder: 0,
      FieldType: "RadioButtons",
      DbLink: 'allergy:Made-up "pills"',
      ValueLabel: "One\r\ntwo\tand 😀",
      PickListVis: "Y|N",
      PickListDb: "Y|N",
      IsHorizStacking: true,
      IsTextWrap: false,
      Width: 30,
      FontScale: 110,
      IsRequired: true,
      ConditionalParent: "{PatientIsMinor}",
      ConditionalValue: "",
      LabelAlign: "LeftLeft",
      SpaceBelow: 0,
      ReportableName: "x",
      IsLocked: false,
      Border: "ThreeD",
      IsWidthPercentage: true,
      MinWidth: 20,
      WidthLabel: 5,
      SpaceToRight: -1,
      AutoImport: true,
      PrefillFromGuar: false,
      Translations: [{ Language: "spa", Translation: "¿Uno?|Sí|No <b>" }],
    },
    { EFormFieldDefNum: 8, EFormDefNum: 5, ItemOrder: 1, FieldType: "PageBreak", Translations: [] },
  ],
} as unknown as Whole;

test("written and read again every member is as it was, with the texts in other languages", () => {
  const read = fromXml(toXml(whole));
  if ("why" in read) throw new Error(read.why);
  const { EFormDef, Fields } = copyOf(whole);
  const { SaveImageCategory: _, ...def } = EFormDef;
  expect(read.def).toEqual({ ...def, Description: "A & B <one>" });
  // Its place is that in the list.
  expect(read.fields[0]).toEqual({ ...Fields[0], ItemOrder: undefined });
  expect(read.fields[1]).toMatchObject({ FieldType: "PageBreak", ValueLabel: "", LabelAlign: "TopLeft" });
  // No practice's numbers go along, and the order of the members is the program's.
  expect(toXml(whole)).not.toMatch(/Num>[1-9]/);
  const names = [...toXml(whole).matchAll(/^ {2}<(\w+)/gm)].map(([, name]) => name);
  expect(names.slice(0, 5)).toEqual(["IsNew", "EFormDefNum", "FormType", "Description", "DateTCreated"]);
});

test("the line breaks of a file count as one sign each, and those that the text itself has stay", () => {
  const read = fromXml(exported("<ReportableName>a&#xD;b</ReportableName>").replaceAll("\n", "\r\n"));
  if ("why" in read) throw new Error(read.why);
  expect(read.fields[0]).toMatchObject({
    ValueLabel: "<FlowDocument>\n  <Paragraph>Made-up &amp; short</Paragraph>\n</FlowDocument>",
    ReportableName: "a\rb",
  });
});

// But for &#xD;: the serializer writes that sign as it is, and whoever reads the file loses it.
test("letter by letter as the serializer of the program writes it", () => {
  // Without a text in another language, which the program's files don't have.
  const plain = { ...whole, Fields: whole.Fields.slice(0, 1).map((field) => ({ ...field, Translations: [] })) };
  expect(toXml(plain)).toMatchInlineSnapshot(`
    "<?xml version="1.0" encoding="utf-8"?>
    <EFormDef xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
      <IsNew>false</IsNew>
      <EFormDefNum>0</EFormDefNum>
      <FormType>MedicalHistory</FormType>
      <Description>A &amp; B &lt;one&gt;</Description>
      <DateTCreated>2026-06-03T09:06:37</DateTCreated>
      <IsInternalHidden>false</IsInternalHidden>
      <MaxWidth>700</MaxWidth>
      <RevID>4</RevID>
      <ShowLabelsBold>true</ShowLabelsBold>
      <SpaceBelowEachField>-1</SpaceBelowEachField>
      <SpaceToRightEachField>12</SpaceToRightEachField>
      <SaveImageCategory>0</SaveImageCategory>
      <ListEFormFieldDefs>
        <EFormFieldDef>
          <IsNew>false</IsNew>
          <EFormFieldDefNum>0</EFormFieldDefNum>
          <EFormDefNum>0</EFormDefNum>
          <FieldType>RadioButtons</FieldType>
          <DbLink>allergy:Made-up "pills"</DbLink>
          <ValueLabel>One&#xD;
    two	and 😀</ValueLabel>
          <ItemOrder>0</ItemOrder>
          <PickListVis>Y|N</PickListVis>
          <PickListDb>Y|N</PickListDb>
          <IsHorizStacking>true</IsHorizStacking>
          <IsTextWrap>false</IsTextWrap>
          <Width>30</Width>
          <FontScale>110</FontScale>
          <IsRequired>true</IsRequired>
          <ConditionalParent>{PatientIsMinor}</ConditionalParent>
          <ConditionalValue />
          <LabelAlign>LeftLeft</LabelAlign>
          <SpaceBelow>0</SpaceBelow>
          <ReportableName>x</ReportableName>
          <IsLocked>false</IsLocked>
          <Border>ThreeD</Border>
          <IsWidthPercentage>true</IsWidthPercentage>
          <MinWidth>20</MinWidth>
          <WidthLabel>5</WidthLabel>
          <SpaceToRight>-1</SpaceToRight>
          <AutoImport>true</AutoImport>
          <PrefillFromGuar>false</PrefillFromGuar>
        </EFormFieldDef>
      </ListEFormFieldDefs>
      <IsDeleted>false</IsDeleted>
    </EFormDef>"
  `);
});

test("what is no eForm, or has something that nobody knows, says why", () => {
  expect(why("made up")).toMatch(/can't be read/);
  expect(why("<ClaimForm />")).toBe("it is no exported eForm");
  expect(why(exported().replace("Made-up consent", " "))).toBe("the eForm has no description");
  expect(why(exported().replace(">Consent<", ">Questionnaire<"))).toMatch(/^FormType is “Questionnaire”/);
  expect(why(exported("\n<Newer>1</Newer>"))).toBe("field 1: it has “Newer”, which this page doesn't know");
  expect(why(exported("", "", "<Newer />"))).toBe("it has “Newer”, which this page doesn't know");
  expect(why(exported("<MinWidth>wide</MinWidth>"))).toBe("field 1: MinWidth is “wide”, which is no number");
  expect(why(exported("<IsLocked>maybe</IsLocked>"))).toMatch(/not yes or no/);
  expect(why(exported("<Width>2</Width>"))).toBe("field 1: Width stands there twice");
  expect(why(exported("<DbLinks><b/></DbLinks>"))).toMatch(/“DbLinks”/);
  expect(why(exported("<ReportableName>a<b/></ReportableName>"))).toMatch(/isn't text/);
  expect(why(exported("", "<EFormFieldDef><FieldType>Movie</FieldType></EFormFieldDef>"))).toMatch(
    /^field 2: .*“Movie”/,
  );
  expect(why(exported("", "<Other />"))).toBe("field 2: it is no field but “Other”");
  // A small file mustn't become a huge one, nor ask for another.
  const bomb = exported().replace("<EFormDef ", '<!DOCTYPE x [<!ENTITY a "aaaa">]><EFormDef ');
  expect(why(bomb)).toMatch(/document type/);
});

test("files: their size, their letters and their order", async () => {
  const read = async (...parts: BlobPart[]) => {
    const answer = await readFile(new File(parts, "x.xml"));
    return "why" in answer ? answer.why : "";
  };
  expect(await read("x".repeat(mostBytes + 1))).toMatch(/larger than 5 MB/);
  expect(await read(new Uint8Array([0xff, 0x00, 0xc3]))).toBe("it is no text");
  expect(await read(`\uFEFF${exported()}`)).toBe("");
  const wide = new Uint8Array([0xff, 0xfe, ...[..."<é/>"].flatMap((one) => [one.charCodeAt(0), 0])]);
  expect(textOf(wide)?.replace("\uFEFF", "")).toBe("<é/>");
  const names = byName([..."bCa"].map((name) => new File([], name))).map(({ name }) => name);
  expect(names).toEqual(["a", "b", "C"]);
});

test("several at once: each that is an eForm is added, and what is left out is named", async () => {
  const { asked } = openAt("/setup/forms?view=eforms");
  await screen.findByRole("table", { name: "eForms" });
  const twoBreaks = "<EFormFieldDef><FieldType>PageBreak</FieldType></EFormFieldDef>".repeat(2);
  const files = [
    new File([exported("", "", "<SaveImageCategory>7</SaveImageCategory>")], "b.xml"),
    new File([exported()], "A.xml"),
    new File(["made up"], "c.xml"),
    new File([exported("", twoBreaks)], "d.xml"),
  ];
  await act(async () => void fireEvent.change(screen.getByLabelText("eForms to import"), { target: { files } }));
  expect(await screen.findByText("Imported: 2. Left out: 2.")).toBeTruthy();
  screen.getByText("A.xml: added as “Made-up consent”.");
  screen.getByText(/^b\.xml: added as “Made-up consent \(2\)”\. Save to Image Cat is None/);
  screen.getByText("c.xml: left out, as it can't be read as an exported eForm.");
  screen.getByText(/^d\.xml: left out, as the server says/);
  const sent = asked.filter(({ name }) => name === "POST /api/v1/eformdefs/SaveNew").map(({ body }) => body?.EFormDefs);
  expect(sent).toHaveLength(3);
  expect(sent[0]).toMatchObject([{ FileName: "A.xml", EFormDef: { Description: "Made-up consent" } }]);
  await waitFor(() =>
    expect(within(screen.getByRole("table", { name: "eForms" })).getByText("Made-up consent (2)")).toBeTruthy(),
  );
  await expectNoAxeFaults();
});

test("Export gives the file of one, named after it", async () => {
  const keep = vi.spyOn(exports, "keep").mockImplementation(() => {});
  openAt("/setup/forms?view=eforms", { has: [] });
  const table = await screen.findByRole("table", { name: "eForms" });
  await act(
    async () => void fireEvent.click(within(table).getByRole("button", { name: /What can be done with Registration/ })),
  );
  await act(async () => void fireEvent.click(await screen.findByRole("menuitem", { name: "Export" })));
  await waitFor(() => expect(keep).toHaveBeenCalledTimes(1));
  const [name, text] = keep.mock.calls[0] ?? [];
  expect(name).toBe("Registration and insurance.xml");
  // A kind that nobody knows is written as it is, and whoever reads it says so.
  expect(why(String(text))).toMatch(/“SomethingNew”/);
  expect(text).toContain('<Translation Language="spa">Nombre</Translation>');
  keep.mockRestore();
});
