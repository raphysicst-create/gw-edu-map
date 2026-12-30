/** Whether a school history belongs to a published release. Used by the pipeline, the tests and the app. */
import { PROVINCE_CODE } from "../geo/regions";
import type { SeriesFile } from "../indicators/types";
import type { SchoolsFile } from "../schools/types";
import type { SchoolHistoryFile } from "./types";

/** Every way in which the two disagree; empty when the timeline can be trusted to end in what the map shows today. */
export function checkHistory(history: SchoolHistoryFile, published: SchoolsFile, students?: SeriesFile): string[] {
  const last = history.years.length - 1;
  const problems: string[] = [];
  if (history.referenceDates[last] !== published.referenceDate.stats) problems.push(`the newest survey is of ${history.referenceDates[last]}, not ${published.referenceDate.stats}`);
  for (const school of published.schools) {
    const past = history.schools[school.id];
    if (!past) problems.push(`${school.id} ${school.name} is missing`);
    else if (past.students[last] !== school.students || past.classes[last] !== school.classes || past.teachers[last] !== school.teachers) problems.push(`${school.id} ${school.name}: other numbers in ${history.years[last]}`);
  }
  if (Object.keys(history.schools).length !== published.schools.length) problems.push("it has schools that the release does not");
  const all = [...Object.values(history.schools), ...history.closed];
  history.years.forEach((year, index) => {
    const said = students?.rows.find((row) => row.year === year && row.regionCode === PROVINCE_CODE)?.value;
    if (said === undefined) return;
    const sum = all.reduce((total, school) => total + (school.students[index] ?? 0), 0);
    if (sum !== said) problems.push(`${year}: the schools add up to ${sum} students, the published total is ${said}`);
  });
  return problems;
}
