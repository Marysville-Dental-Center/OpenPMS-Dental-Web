// SPDX-License-Identifier: AGPL-3.0-or-later
// Counts the dictations that wait for the person, for the header (app/Dictations.tsx). It stands over every page, and shows nothing itself.
import { useSaysWaiting } from "../../../app/Dictations";
import { useApi } from "../../../app/data";
import { isMine } from "../../../app/dictation/jobs";
import { useDictationSettings } from "../../../app/dictation/settings";
import { useOpenJobs } from "../../../app/dictation/use";
import { useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useSession } from "../../../app/session";

/** As in the Windows app it is there for who may dictate, where the practice has turned dictation on. */
export default function OverWaiting() {
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const isServed = parts.some(({ Resources }) => Resources.some(({ Path }) => Path === "/speech/jobs"));
  const { may } = useRights();
  const isOffered = isServed && may("SpeechDictate");
  const { settings } = useDictationSettings({ isOn: isOffered });
  return isOffered && settings?.isOn ? <Counted /> : null;
}

function Counted() {
  const { User } = useSession().session;
  const { lists } = useLists("Userods");
  const own = lists?.Userods.find((one) => one.UserNum === User.UserNum)?.ProvNum ?? null;
  // The events of each dictation make it old (speech.job.*).
  const jobs = useOpenJobs().data?.data.Items ?? [];
  useSaysWaiting(
    jobs.filter(
      (one) =>
        (one.State === "Ready" || one.State === "Failed") &&
        // A text that is being written from the chart is no dictation.
        one.Kind !== "Document" &&
        isMine(one, User.UserNum, own),
    ).length,
  );
  return null;
}
