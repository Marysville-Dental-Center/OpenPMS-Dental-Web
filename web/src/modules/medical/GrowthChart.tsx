// SPDX-License-Identifier: AGPL-3.0-or-later
// Growth Chart (FormEhrGrowthCharts): height and weight by age. A point stands at the age on its day, from which the birth date can be read: so it is
// only for who may see that.
import { useApi } from "../../app/data";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { shortDate } from "../../ui/dates";
import { Panel, Section } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import { Beside, type Ready } from "./Entry";
import styles from "./GrowthChart.module.css";
import { ages, pointsOf, type Scale, scales } from "./growth";

export const GrowthChart = ({ PatNum }: { PatNum: number }) => (
  <Beside PatNum={PatNum} title="Growth Chart">
    {(medical) => <Charts medical={medical} />}
  </Beside>
);

function Charts({ medical: { PatNum, history } }: { medical: Ready }) {
  const { close } = useSidePanel();
  const { data, error, refetch } = useApi(
    "getPatient",
    { Path: { PatNum } },
    { old: { types: ["patient.*"], PatNum } },
  );
  const patient = data?.data;
  const birthdate = patient?.Birthdate;
  return (
    <Panel title="Growth Chart" about={patient?.Gender} isWide onClose={close}>
      {error ? (
        <Failed title={troubleOf(error).title} onRetry={() => void refetch()} />
      ) : !patient ? (
        <Loading />
      ) : !birthdate ? (
        <Nothing>
          The growth chart goes by the birth date. None is entered for this patient, or you may not see it. Then ask
          somebody who may.
        </Nothing>
      ) : (
        scales.map((scale) => {
          const { points, left } = pointsOf(history.Vitalsigns, birthdate, scale);
          return (
            <Section key={scale.title} title={scale.title}>
              <Chart scale={scale} points={points} />
              {points.length === 0 && <p className={styles.quiet}>No exam has it at an age from 2 to 20 years.</p>}
              {left > 0 && (
                <p className={styles.quiet}>
                  {`${left === 1 ? "1 exam isn't" : `${left} exams aren't`} on the chart, which goes from 2 to 20 years and up to ${scale.most} ${scale.unit}.`}
                </p>
              )}
            </Section>
          );
        })
      )}
    </Panel>
  );
}

const box = { left: 52, right: 628, top: 8, bottom: 300, width: 680, height: 324 };

function Chart({ scale, points }: { scale: Scale; points: ReturnType<typeof pointsOf>["points"] }) {
  const { title, unit, most, step, strong } = scale;
  const x = (age: number) => box.left + ((age - ages.from) / (ages.to - ages.from)) * (box.right - box.left);
  const y = (value: number) => box.bottom - (value / most) * (box.bottom - box.top);
  const years = Array.from({ length: ages.to - ages.from + 1 }, (_, at) => ages.from + at);
  const values = Array.from({ length: Math.floor(most / step) + 1 }, (_, at) => at * step);
  return (
    <>
      <svg viewBox={`0 0 ${box.width} ${box.height}`} className={styles.chart} aria-hidden="true">
        {years.map((age) => (
          <g key={age}>
            <path
              className={age % 5 === 0 || age === ages.from ? styles.strong : undefined}
              d={`M${x(age)} ${box.top}V${box.bottom}`}
            />
            <text x={x(age)} y={box.bottom + 16} textAnchor="middle">
              {`${age}y`}
            </text>
          </g>
        ))}
        {values.map((value) => (
          <g key={value}>
            <path
              className={value % strong === 0 ? styles.strong : undefined}
              d={`M${box.left} ${y(value)}H${box.right}`}
            />
            {value % strong === 0 && (
              <>
                <text x={box.left - 6} y={y(value) + 4} textAnchor="end">{`${value} ${unit}`}</text>
                <text x={box.right + 6} y={y(value) + 4}>{`${value} ${unit}`}</text>
              </>
            )}
          </g>
        ))}
        {points.map(({ key, day, age, value }) => (
          <circle key={key} cx={x(age)} cy={y(value)} r={4}>
            <title>{`${shortDate(day)}: ${value} ${unit}`}</title>
          </circle>
        ))}
      </svg>
      {points.length > 0 && (
        <table className={styles.list} aria-label={`${title} by age`}>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Age</th>
              <th scope="col">{title}</th>
            </tr>
          </thead>
          <tbody>
            {points.map(({ key, day, age, value }) => (
              <tr key={key}>
                <td>{shortDate(day)}</td>
                <td>{`${Math.floor(age)} y ${Math.floor((age % 1) * 12)} m`}</td>
                <td>{`${value} ${unit}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
