// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Advanced Setup > HL7. docs/pages/hl7.md.
import { useAddress } from "../../../app/address";
import { Segments } from "../../../ui/Segments";
import { Definition } from "../hl7/Definition";
import { Definitions } from "../hl7/Definitions";
import { Messages } from "../hl7/Messages";
import styles from "../Setup.module.css";
import { SetupFrame } from "../SetupFrame";

const views = [
  { value: "definitions", text: "Definitions" },
  { value: "messages", text: "Messages" },
] as const;

export default function Hl7Page() {
  const [{ view, Definition: number, BuiltIn }, setAddress] = useAddress();
  const isOne = Number(number) > 0 || BuiltIn !== undefined;
  const now = view === "messages" ? "messages" : "definitions";
  return (
    <SetupFrame>
      {isOne ? (
        <Definition number={Number(number) || 0} kind={BuiltIn} />
      ) : (
        <>
          <div className={styles.line}>
            <Segments
              label="Part"
              value={now}
              segments={views}
              onChange={(next) => setAddress({ view: next === "messages" ? next : undefined })}
            />
          </div>
          {now === "messages" ? <Messages /> : <Definitions />}
        </>
      )}
    </SetupFrame>
  );
}
