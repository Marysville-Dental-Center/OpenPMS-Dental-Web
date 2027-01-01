// SPDX-License-Identifier: AGPL-3.0-or-later
// Program Links (FormProgramLinks.cs): other programs that Open PMS works with, and the setup of each.
import { useEffect, useRef, useState } from "react";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Icon } from "../../../ui/Icon";
import { Segments } from "../../../ui/Segments";
import { useListsAgain } from "../asking";
import { Rows } from "../lists/Rows";
import { Opened } from "../Opened";
import { isDiscontinued, type Program, programsShown, toolBars } from "../programs/link";
import { ProgramPanel } from "../programs/ProgramPanel";
import { elsewhere } from "../programs/windows";
import { SetupFrame } from "../SetupFrame";

export default function ProgramLinks() {
  const { lists, error, refetch } = useLists("Programs", "ToolButItems");
  const { missing, may } = useRights();
  const { close } = useSidePanel();
  const ensure = useSave("ensureProgramLinks", { hasOwnRule: true }).save;
  const again = useListsAgain();
  const [isOn, setOn] = useState(false);
  const allowed = missing("Setup");
  const isAsked = useRef(false);
  const mayAdd = may("Setup");
  useEffect(() => {
    // Links that came with a newer version are added, turned off, when somebody looks at the list; as the old window does it.
    if (isAsked.current || !mayAdd) return;
    isAsked.current = true;
    void ensure({ Body: {} }).then((sent) => sent.ok && again("Programs", "ProgramProperties", "ToolButItems"));
  }, [ensure, again, mayAdd]);
  const all = programsShown(lists?.Programs ?? []);
  const barsOf = ({ ProgramNum }: Program) =>
    (lists?.ToolButItems ?? [])
      .filter((one) => one.ProgramNum === ProgramNum)
      .map(({ ToolBar }) => toolBars.find(({ value }) => value === ToolBar)?.text)
      .join(", ");
  return (
    <SetupFrame>
      <Rows<Program, Record<string, never>>
        title="Program Links"
        where="Setup"
        one="program link"
        about="Open a program to enable it or to change its settings. Add is only for a link of your own that isn't in the list."
        rows={lists && all.filter(({ Enabled }) => !isOn || Enabled)}
        error={error}
        onRetry={refetch}
        allowed={allowed}
        rowKey={({ ProgramNum }) => ProgramNum}
        nameOf={({ ProgDesc }) => ProgDesc}
        isQuiet={({ Enabled }) => !Enabled}
        wordsOf={({ ProgDesc, ProgName }) => [ProgDesc, ProgName]}
        nameAt={1}
        columns={[
          {
            id: "enabled",
            head: "Enabled",
            width: "5rem",
            kind: "show",
            show: ({ Enabled }) =>
              Enabled && (
                <>
                  <Icon name="check" />
                  <span className="only-read">Enabled</span>
                </>
              ),
          },
          {
            id: "text",
            head: "Description",
            kind: "show",
            show: (row) => `${row.ProgDesc}${isDiscontinued(row) ? " (discontinued)" : ""}`,
          },
          { id: "bars", head: "Button in", kind: "show", isExtra: true, show: barsOf },
          {
            id: "where",
            head: "Set up in",
            kind: "show",
            isExtra: true,
            show: ({ ProgName }) => {
              const place = elsewhere[ProgName];
              return place && <Link to={place.address}>{place.text}</Link>;
            },
          },
        ]}
        sieve={
          <Segments
            label="Which"
            value={isOn ? 1 : 0}
            segments={[
              { value: 0, text: "All" },
              { value: 1, text: "Enabled" },
            ]}
            onChange={(next) => setOn(next === 1)}
          />
        }
        panelOf={(row) => {
          const done = () => again("Programs", "ProgramProperties", "ToolButItems", "Prefs");
          if (!row) return <ProgramPanel whole={null} etag={null} onSaved={done} onClose={close} />;
          return (
            <Opened
              name="getProgramWhole"
              inputs={{ Path: { ProgramNum: row.ProgramNum } }}
              title="Program Link"
              about={row.ProgDesc}
              onClose={close}
            >
              {(whole, etag) => <ProgramPanel whole={whole} etag={etag} onSaved={done} onClose={close} />}
            </Opened>
          );
        }}
      />
    </SetupFrame>
  );
}
