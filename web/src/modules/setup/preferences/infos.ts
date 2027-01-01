// SPDX-License-Identifier: AGPL-3.0-or-later
// What is said about a setting. The texts come after the page, as it can be used without them.
import { useEffect, useState } from "react";

export type Infos = Readonly<Record<string, readonly string[]>>;

const none: Infos = {};
let loaded = none;

export function useInfos(isOn = true): Infos {
  const [infos, setInfos] = useState(loaded);
  useEffect(() => {
    if (!isOn || loaded !== none) return setInfos(loaded);
    let isHere = true;
    const come = (file: { infos: Infos }) => {
      loaded = file.infos;
      if (isHere) setInfos(loaded);
    };
    // Without them only the buttons are missing.
    import("./infos.data").then(come, () => {});
    return () => {
      isHere = false;
    };
  }, [isOn]);
  return infos;
}

/** The first paragraph about a setting with one of these words, when they don't stand in its name. */
export const saidWith = (info: readonly string[] | undefined, sought: readonly string[]): string | undefined =>
  info?.find((one) => sought.some((word) => one.toLowerCase().includes(word)));
