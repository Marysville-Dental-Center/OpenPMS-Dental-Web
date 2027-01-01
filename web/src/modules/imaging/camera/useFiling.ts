// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, currentSession } from "../../../api/client";
import { useSave } from "../../../app/saving";
import { shaOf } from "../bring";
import { listOf } from "../changes/shown";
import { picturesOf } from "../taking/slots";
import { Filing, type Ways } from "./filing";

async function formOf(photo: Blob, PatNum: number, FileKey: string): Promise<FormData> {
  const about = { PatNum, Extension: ".jpg", FileKey, Sha256: await shaOf(photo) };
  const form = new FormData();
  form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
  form.append("File", photo, "file.jpg");
  return form;
}

/** The photos of this page on their way. They are in memory as long as the page is there, also under the cover of a sign-in. */
export function useFiling(patNum: number) {
  const { save: makeMount } = useSave("createMountFromDef", { hasOwnRule: true });
  const { save: upload } = useSave("uploadDocumentFile", { hasOwnRule: true });
  const { save: file } = useSave("fileCapture", { hasOwnRule: true });
  const ways: Ways = {
    makeMount: async (Body) => {
      const made = await makeMount({ Body });
      return made.ok ? { ok: true, data: made.data.MountNum ?? 0 } : made;
    },
    slotsOf: async (MountNum, PatNum) => {
      try {
        const view = await api("getMountView", { Path: { MountNum }, Query: { PatNum } }, { background: true });
        return {
          ok: true,
          data: new Map(picturesOf(view).map((one) => [one.ItemOrder ?? 0, one.MountItemNum ?? 0] as const)),
        };
      } catch (error) {
        return { ok: false, error };
      }
    },
    upload: (Body) => upload({ Body }),
    file: async (Body) => {
      const filed = await file({ Body }, { screens: [listOf(patNum)] });
      return filed.ok ? { ok: true, data: filed.data.Document.DocNum ?? 0 } : filed;
    },
    formOf,
    userNow: () => currentSession()?.User.UserNum ?? null,
  };
  const latest = useRef(ways);
  latest.current = ways;
  const [filing] = useState(
    () =>
      new Filing(patNum, {
        makeMount: (about) => latest.current.makeMount(about),
        slotsOf: (mount, patient) => latest.current.slotsOf(mount, patient),
        upload: (form) => latest.current.upload(form),
        file: (capture) => latest.current.file(capture),
        formOf,
        userNow: ways.userNow,
      }),
  );
  useEffect(() => {
    const back = () => filing.flush();
    filing.start();
    window.addEventListener("online", back);
    return () => {
      window.removeEventListener("online", back);
      filing.stop();
    };
  }, [filing]);
  const entries = useSyncExternalStore(filing.subscribe, filing.entries);
  return { filing, entries };
}
