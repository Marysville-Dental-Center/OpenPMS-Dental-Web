// SPDX-License-Identifier: AGPL-3.0-or-later
// Certifications: what an employee has completed and what is missing, or who has completed one (docs/pages/certifications.md).

import { Fragment, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import { listOf, PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { shortDate } from "../../../ui/dates";
import { CheckField, TextField } from "../../../ui/Field";
import { PickField, PickManyField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { type Employee, shownEmployees } from "../clock/who";
import styles from "./Certifications.module.css";
import { Completion } from "./Completion";
import { type Category, type Cert, type Completed, holdersOf, inOrder, rowsOf } from "./certifications";
import { SetupPanel } from "./SetupPanel";

const views = [
  { value: "category", text: "Category" },
  { value: "complete", text: "Cert Complete" },
] as const;
const noneYet: readonly Completed[] = [];
const noChoice: ReadonlySet<number> = new Set();
const ofCompleted = { keepsLast: true, old: { types: ["certemployee.*"] } };

export function CertificationsPage() {
  const [{ view }, setAddress] = useAddress();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { lists, error, refetch } = useLists("Employees", "Defs");
  const answer = useApi("listCerts", { Query: { Limit: 1000 } }, { old: { types: ["cert.*"] } });
  const certs = answer.data?.data.Items;
  const reread = async () => void (await answer.refetch());
  const categories = defsOf(lists?.Defs ?? [], "CertificationCategories");
  const isByCert = view === "complete";
  const wrong = error ?? answer.error;
  const trouble = wrong ? troubleOf(wrong) : null;
  return (
    <div className={styles.page}>
      <PageHead
        title="Certifications"
        actions={
          <Button
            {...missing("CertificationSetup")}
            onPress={() =>
              void open(<SetupPanel categories={categories} onDone={reread} onClose={close} />, {
                name: "certification setup",
              })
            }
          >
            Setup
          </Button>
        }
      >
        <Segments
          label="View by"
          value={isByCert ? "complete" : "category"}
          segments={views}
          onChange={(next) => setAddress({ view: next === "complete" ? next : undefined })}
        />
      </PageHead>
      {lists && certs ? (
        isByCert ? (
          <ByCert certs={certs} categories={categories} employees={lists.Employees} />
        ) : (
          <ByEmployee certs={certs} categories={categories} employees={lists.Employees} />
        )
      ) : trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            refetch();
            void answer.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}

interface Parts {
  certs: readonly Cert[];
  categories: readonly Category[];
  employees: readonly Employee[];
}
const choicesOf = (categories: readonly Category[]) =>
  categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));
const fullName = ({ FName, LName }: Employee) => `${FName} ${LName}`;

function ByEmployee({ certs, categories, employees }: Parts) {
  const { missing } = useRights();
  const [address, setAddress] = useAddress();
  const [typed, setTyped] = useState("");
  const [supervisor, setSupervisor] = useState(0);
  const [chosen, setChosen] = useState(noChoice);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [byDate, setByDate] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const shown = shownEmployees(employees).filter((one) => one.FName !== " Escalate As Needed");
  const supervisors = employees.filter((one) => shown.some(({ ReportsTo }) => ReportsTo === one.EmployeeNum));
  const people = shown.filter(
    (one) =>
      one.FName.toLowerCase().startsWith(typed.trim().toLowerCase()) && (!supervisor || one.ReportsTo === supervisor),
  );
  const employee = shown.find(({ EmployeeNum }) => EmployeeNum === Number(address.employee)) ?? null;
  const choose = (EmployeeNum: number) => {
    setEditing(null);
    setAddress({ employee: String(EmployeeNum) });
  };
  const EmployeeNum = employee?.EmployeeNum ?? 0;
  const answer = useApi(
    "listCertEmployees",
    { Query: { EmployeeNum, Limit: 1000 } },
    { ...ofCompleted, keepsLast: false, isOn: employee !== null },
  );
  const rows = rowsOf(certs, categories, answer.data?.data.Items ?? noneYet, { categories: chosen, onlyOpen, byDate });
  const may = employee ? missing("CertificationEmployee") : { why: "Please select an Employee first." };
  const isByDate = byDate && !onlyOpen;
  return (
    <div className={styles.beside}>
      <Card title="Employee">
        <div className={styles.stack}>
          <TextField label="Employee Search" hint="First name" type="search" value={typed} onChange={setTyped} />
          <PickField
            label="Reports To"
            value={supervisor}
            choices={[
              { value: 0, text: "Any" },
              ...supervisors.map((one) => ({ value: one.EmployeeNum, text: one.FName })),
            ]}
            onChange={(next) => setSupervisor(next ?? 0)}
          />
          <ul className={styles.people} aria-label="Employees">
            {people.map((one) => (
              <li key={one.EmployeeNum}>
                <button
                  type="button"
                  aria-pressed={one.EmployeeNum === employee?.EmployeeNum}
                  onClick={() => choose(one.EmployeeNum)}
                >
                  {fullName(one)}
                </button>
              </li>
            ))}
          </ul>
          {people.length === 0 && <Nothing>Nobody fits.</Nothing>}
        </div>
      </Card>
      <Card
        title={employee ? fullName(employee) : "Certifications"}
        actions={
          <PrintList
            grid={listOf(
              ["Category", "Certification", "Wiki Page", "Date", "Note"],
              rows.map(({ cert, category, done }, at) => ({
                key: cert.CertNum ?? 0,
                cells: [
                  isByDate || category !== rows[at - 1]?.category ? category : "",
                  cert.Description ?? "",
                  cert.WikiPageLink ?? "",
                  shortDate(done?.DateCompleted),
                  done?.Note ?? "",
                ],
              })),
            )}
            log={{ Kind: "Certifications" }}
            title="Certifications Completed"
            about={employee ? [fullName(employee)] : []}
            isRead={answer.data !== undefined}
            {...(!employee && { why: "Please select an Employee first." })}
          />
        }
      >
        <div className={styles.stack}>
          <div className={styles.filters}>
            <PickManyField
              label="Categories"
              things="categories"
              none="All"
              values={chosen}
              choices={choicesOf(categories)}
              onChange={setChosen}
            />
            <CheckField label="Show Only Incomplete" checked={onlyOpen} onChange={setOnlyOpen} />
            <CheckField label="Sort By Date Completed" checked={byDate} onChange={setByDate} />
          </div>
          {answer.error && !answer.data && <p role="alert">{troubleOf(answer.error).title}</p>}
          {employee && !answer.data && !answer.error ? (
            <Loading />
          ) : (
            <div className={styles.scrolled}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    {isByDate && <th scope="col">Category</th>}
                    <th scope="col">Certification</th>
                    <th scope="col">Wiki Page</th>
                    <th scope="col">Date</th>
                    <th scope="col">Note</th>
                    <th scope="col">Edit</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ cert, category, done }, at) => {
                    const CertNum = cert.CertNum ?? 0;
                    return (
                      <Fragment key={CertNum}>
                        {!isByDate && category !== rows[at - 1]?.category && (
                          <tr>
                            <th scope="colgroup" colSpan={5} className={styles.category}>
                              {category}
                            </th>
                          </tr>
                        )}
                        <tr>
                          {isByDate && <td>{category}</td>}
                          <th scope="row">{cert.Description}</th>
                          <td>{cert.WikiPageLink}</td>
                          <td>{shortDate(done?.DateCompleted)}</td>
                          <td>{done?.Note}</td>
                          <td>
                            <Button
                              kind="subtle"
                              icon="edit"
                              iconOnly
                              {...may}
                              onPress={() => setEditing(editing === CertNum ? null : CertNum)}
                            >
                              {`Edit ${cert.Description}`}
                            </Button>
                          </td>
                        </tr>
                        {editing === CertNum && employee && (
                          <tr>
                            <td colSpan={isByDate ? 6 : 5}>
                              <Completion
                                done={done}
                                CertNum={CertNum}
                                EmployeeNum={EmployeeNum}
                                onDone={async () => void (await answer.refetch())}
                                onClose={() => setEditing(null)}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {rows.length === 0 && (
            <Nothing>{onlyOpen ? "Everything is completed." : "No certification is set up yet."}</Nothing>
          )}
        </div>
      </Card>
    </div>
  );
}

function ByCert({ certs, categories, employees }: Parts) {
  const [address, setAddress] = useAddress();
  const [chosen, setChosen] = useState(noChoice);
  const [byDate, setByDate] = useState(false);
  const offered = inOrder(certs, categories).filter(
    ({ CertCategoryNum }) => chosen.size === 0 || chosen.has(CertCategoryNum ?? 0),
  );
  const cert = offered.find(({ CertNum }) => CertNum === Number(address.cert)) ?? offered[0];
  const answer = useApi(
    "listCertEmployees",
    { Query: { CertNum: cert?.CertNum ?? 0, Limit: 1000 } },
    { ...ofCompleted, keepsLast: false, isOn: cert !== undefined },
  );
  const rows = holdersOf(answer.data?.data.Items ?? noneYet, employees, byDate);
  return (
    <Card
      title={cert?.Description || "Certification"}
      actions={
        <PrintList
          grid={listOf(
            ["Employee", "Date", "Note"],
            rows.map(({ key, name, done }) => ({ key, cells: [name, shortDate(done.DateCompleted), done.Note ?? ""] })),
          )}
          log={{ Kind: "Certifications" }}
          title="Certifications Completed"
          about={cert?.Description ? [cert.Description] : []}
          isRead={answer.data !== undefined}
        />
      }
    >
      <div className={styles.stack}>
        <div className={styles.filters}>
          <PickManyField
            label="Categories"
            things="categories"
            none="All"
            values={chosen}
            choices={choicesOf(categories)}
            onChange={setChosen}
          />
          <PickField
            label="Certification"
            value={cert?.CertNum ?? null}
            choices={offered.map(({ CertNum = 0, Description = "" }) => ({ value: CertNum, text: Description }))}
            onChange={(next) => setAddress({ cert: next ? String(next) : undefined })}
          />
          <CheckField label="Sort By Date Completed" checked={byDate} onChange={setByDate} />
        </div>
        {cert?.WikiPageLink && <p>{`Wiki Page: ${cert.WikiPageLink}`}</p>}
        {answer.error && !answer.data && <p role="alert">{troubleOf(answer.error).title}</p>}
        <div className={styles.scrolled}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Employee</th>
                <th scope="col">Date</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, name, done }) => (
                <tr key={key}>
                  <th scope="row">{name}</th>
                  <td>{shortDate(done.DateCompleted)}</td>
                  <td>{done.Note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!cert && <Nothing>No certification is set up yet.</Nothing>}
        {answer.data && rows.length === 0 && <Nothing>Nobody has completed it yet.</Nothing>}
      </div>
    </Card>
  );
}
