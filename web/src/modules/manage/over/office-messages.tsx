// SPDX-License-Identifier: AGPL-3.0-or-later
// Over every page, and never seen: it plays the sounds of a message that comes, and tells the header how many lights are on.
import { ask } from "../../../api/client";
import { useCount } from "../../../app/counts";
import { useHear } from "../../../app/hear";
import { useLists } from "../../../app/lists";
import { soundsOf } from "../messages/messages";
import { playOnce } from "../messages/sound";
import { useMessages } from "../messages/useMessages";

/** Nothing is asked where the practice has no buttons and no elements for messages. */
export default function OfficeMessages() {
  const { lists } = useLists("SigElementDefs", "SigButDefs");
  return lists && lists.SigElementDefs.length + lists.SigButDefs.length > 0 ? <Listening /> : null;
}

function Listening() {
  const { lights, elements } = useMessages(null);
  useCount("messages", lights.filter(({ color }) => color !== null).length);
  useHear(["sigmessage.created"], ({ Key }) => {
    if (!Key || elements.every(({ Sound }) => !Sound)) return;
    void ask("getSigMessage", { Path: { SigMessageNum: Key } }, { background: true }).then(
      ({ data }) => playOnce(`message ${Key}`, soundsOf(data, elements)),
      // Without a sound the light is on all the same.
      () => {},
    );
  });
  return null;
}
