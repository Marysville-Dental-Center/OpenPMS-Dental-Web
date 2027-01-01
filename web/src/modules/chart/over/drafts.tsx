// SPDX-License-Identifier: AGPL-3.0-or-later
// Notes that were typed in their rows stay as drafts from patient to patient, and only in the memory of this page. So closing the tab, loading the page
// anew and logging off ask first, whatever page one is on. It shows nothing itself.
import { useUnsaved } from "../../../app/panel";
import { useDrafts } from "../note/drafts";

export default function OverDrafts() {
  const { length } = useDrafts().all;
  useUnsaved(length > 0, {
    text: `${length === 1 ? "A note that you typed in a chart isn't" : `${length} notes that you typed in charts aren't`} saved yet.`,
    isKept: true,
  });
  return null;
}
