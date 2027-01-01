// SPDX-License-Identifier: AGPL-3.0-or-later
// ERAs: the list, or the one that the address names (docs/pages/eras.md).
import { useAddress } from "../../../app/address";
import { useRights } from "../../../app/rights";
import { Loading } from "../../../ui/States";
import { EraList } from "../eras/EraList";
import { OneEra } from "../eras/OneEra";
import { useWords } from "../lists";
import { Needs, Trouble } from "../parts";

export default function Eras() {
  const { missing } = useRights();
  const { needs } = missing("InsPayCreate");
  const [{ era, set }] = useAddress();
  const { words, error, refetch } = useWords();
  const number = Number(era);
  if (needs) return <Needs title="ERAs" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words) return <Loading />;
  return number > 0 ? (
    <OneEra key={`${number} ${set ?? ""}`} EtransNum={number} set={set} words={words} />
  ) : (
    <EraList words={words} />
  );
}
