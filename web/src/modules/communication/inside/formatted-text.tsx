// SPDX-License-Identifier: AGPL-3.0-or-later
// For a form of another module that keeps the text of a formatted e-mail (FormEmailEdit, "Email HTML Edit", as the Windows app opens it from
// e-mail templates, dunning messages and Billing Defaults): its markup with the tools, and below it what it becomes within the Master Template.
//
//     const words = useRef<{ insert: (text: string) => void; whyNot: () => string | null }>(null);
//     <Inside id="formatted-text" handle={words} type={draft.EmailType} value={draft.EmailBody} readOnly={false}
//       onChange={(EmailBody) => ...} onType={(EmailType) => ...} />
//     // Before it is saved: const fault = words.current?.whyNot() ?? null;
import { type Ref, useImperativeHandle, useRef, useState } from "react";
import { prefOf, useLists } from "../../../app/lists";
import { markFault, masterOf } from "../../../app/markup/translate";
import { Loading } from "../../../ui/States";
import { useFolder } from "../email/html/folder";
import { HtmlField, type HtmlHandle } from "../email/html/HtmlField";
import { Look } from "../email/html/Look";

interface Props {
  handle?: Ref<{ insert: (text: string) => void; whyNot: () => string | null }>;
  /** RawHtml: a whole document of its own, without the Master Template. */
  type: "Html" | "RawHtml";
  value: string;
  readOnly: boolean;
  onChange: (text: string) => void;
  onType: (type: "Html" | "RawHtml") => void;
}

declare module "../../../app/Inside" {
  interface InsideInputs {
    "formatted-text": Props;
  }
}

export default function FormattedText({ handle, type, value, readOnly, onChange, onType }: Props) {
  const { lists } = useLists("Prefs");
  const folder = useFolder();
  const field = useRef<HtmlHandle>(null);
  const [hasTable, setTable] = useState(false);
  const isRaw = type === "RawHtml";
  useImperativeHandle(handle, () => ({
    insert: (text) => field.current?.insert(text),
    whyNot: () =>
      hasTable ? "A table is open. Save it first, or cancel it." : isRaw || !value ? null : markFault(value),
  }));
  if (!lists) return <Loading />;
  const master = masterOf(prefOf(lists.Prefs, "EmailMasterTemplate"));
  if (readOnly) return <Look text={value} isRaw={isRaw} master={master} folder={folder} />;
  return (
    <HtmlField
      ref={field}
      value={value}
      onChange={onChange}
      isRaw={isRaw}
      onRaw={(isOn) => onType(isOn ? "RawHtml" : "Html")}
      master={master}
      folder={folder}
      fault={undefined}
      readOnly={false}
      onTable={setTable}
    />
  );
}
