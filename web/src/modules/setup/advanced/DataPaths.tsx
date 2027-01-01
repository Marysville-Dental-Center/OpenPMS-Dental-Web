// SPDX-License-Identifier: AGPL-3.0-or-later
// Data Paths (FormPath.cs): where the practice's images are, which the server's own setup says, and the folders of the Windows app.
import { useApi } from "../../../app/data";
import { Card } from "../../../ui/Card";
import { Mark } from "../../../ui/Mark";
import { Loading } from "../../../ui/States";
import { faultText } from "../asking";
import { PreferencePage } from "../manage/PreferencePage";
import { pathsPage } from "../manage/pages";
import styles from "../Setup.module.css";
import { useMoment } from "./times";

const kinds = {
  Folder: "In a folder",
  Database: "In the database",
  Sftp: "On an SFTP server",
  Dropbox: "In Dropbox",
  Other: "In another way, which this server doesn't serve",
} as const;

export const DataPaths = () => (
  <PreferencePage page={pathsPage} where="Setup > Advanced Setup > Data Paths">
    <Store />
  </PreferencePage>
);

function Store() {
  const { data, error } = useApi("getDocumentStore", {}, { old: { types: [] } });
  const moment = useMoment();
  const store = data?.data;
  return (
    <Card title="Images and documents">
      {store ? (
        <>
          <p>
            {kinds[store.Kind]} {store.IsAvailable === true && <Mark kind="good">The server reaches it</Mark>}
            {store.IsAvailable === false && <Mark kind="danger">The server doesn't reach it</Mark>}
          </p>
          {store.Roots?.map((one) => (
            <p key={one}>{one}</p>
          ))}
          {store.CheckedAt && <p className={styles.quiet}>{`Checked ${moment(store.CheckedAt)}`}</p>}
          <p className={styles.quiet}>It is changed in the Windows app, as every computer there has to reach it too.</p>
        </>
      ) : error ? (
        <p role="alert">{faultText(error)}</p>
      ) : (
        <Loading />
      )}
    </Card>
  );
}
