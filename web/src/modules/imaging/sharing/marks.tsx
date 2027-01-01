// SPDX-License-Identifier: AGPL-3.0-or-later
// What is shared already, for the list, the strip and the menus beside it. Without the feature there is nothing of it.
import { createContext, type ReactNode, use } from "react";
import { type ImageRow, keyOf } from "../answers";
import styles from "./marks.module.css";
import type { Share, Shares } from "./server";

/** Null where the server can't share. `shares` comes a moment after the page. */
const Sharing = createContext<{ shares: Shares | undefined } | null>(null);
export const SharingProvider = ({
  isOn,
  shares,
  children,
}: {
  isOn: boolean;
  shares: Shares | undefined;
  children: ReactNode;
}) => <Sharing value={isOn ? { shares } : null}>{children}</Sharing>;

export const useSharing = () => use(Sharing);

/** The sharing of this image or mount that the patient sees now. Of a before and after it is the comparison that is shared, not the image. */
export const shareOf = (shares: readonly Share[], row: Pick<ImageRow, "DocNum" | "MountNum">): Share | undefined =>
  shares.find(
    (one) =>
      one.DateTimeEnded === null &&
      (row.MountNum === undefined ? one.DocNum === row.DocNum : one.MountNum === row.MountNum) &&
      one.ComparisonNum === undefined,
  );

/** "Shared", or "Seen" once somebody has opened it. */
export function SharedMark({ row }: { row: Pick<ImageRow, "DocNum" | "MountNum"> }) {
  const share = shareOf(useSharing()?.shares?.Shares ?? [], row);
  if (!share) return null;
  return (
    <span key={keyOf(row)} className={styles.mark}>
      {share.Looks > 0 ? "Seen" : "Shared"}
    </span>
  );
}
