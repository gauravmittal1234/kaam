// The open jobs that the first page counts and draws, one dot each. Read only. Run it before a release that
// changes the site, then build. From the app folder, with DATABASE_URL set to the database to count:
//   npx tsx --tsconfig tsconfig.json ../site/logic/make-jobs.ts && python3 ../site/build.py
//
// What it counts: jobs still open, that a company published on its own job board, in India or remote and open to
// India. The same job posted twice counts once. Left out: jobs a person added to their own list, which are
// private, samples, and boards that only signed-in people see (`isSignedInOnly` in the app's job-boards.ts). After 21 days the page drops the figures by itself and keeps the names.
// The kind of work is read from the title with the app's own rules, so the page and the job pages agree.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { SIGNED_IN_ONLY_BOARDS } from "../../app/src/lib/job-boards";
import { kindOf } from "../../app/src/modules/job-pages/kinds";

const FAMILIES: [string, string[]][] = [
  [
    "Engineering",
    [
      "software-engineer",
      "devops-and-sre",
      "security-engineer",
      "qa-and-test-engineer",
      "engineering-manager",
      "solutions-engineer",
    ],
  ],
  ["Sales and accounts", ["sales", "customer-success"]],
  [
    "Data and AI",
    [
      "data-scientist-and-ml-engineer",
      "data-engineer",
      "data-and-business-analyst",
    ],
  ],
  ["Product and projects", ["product-manager", "program-manager"]],
  ["Support", ["technical-support"]],
  [
    "Finance and legal",
    ["finance-and-accounting", "legal-risk-and-compliance", "loan-collections"],
  ],
  ["HR and operations", ["recruiter-and-hr", "operations"]],
  ["Marketing", ["marketing"]],
  ["Design", ["designer"]],
];
const OTHER_WORK = "Other work",
  REMOTE = "Remote in India",
  OTHER_PLACE = "Other places";
/** A city with fewer jobs than this stands under "Other places". */
const LEAST = 20;

interface Row {
  name: string;
  title: string;
  city: string | null;
  is_remote: boolean;
  is_new: boolean;
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL to the database to count.");
const at = new URL(url),
  isHere = ["", "localhost", "127.0.0.1"].includes(at.hostname);
const notCounted = ["kaam", "manual", ...SIGNED_IN_ONLY_BOARDS]
  .map((provider) => `'${provider}'`)
  .join(", ");
const sql = `
  SELECT coalesce(json_agg(j), '[]') FROM (
    SELECT c.name, r.title, l.india_city AS city, coalesce(r.is_remote, false) OR r.india_fit = 'remote_india' AS is_remote,
           coalesce(r.posted_at > now() - interval '7 days', false) AS is_new
    FROM roles r JOIN companies c ON c.id = r.company_id
    LEFT JOIN LATERAL (SELECT india_city FROM role_locations l WHERE l.role_id = r.id AND l.deleted_at IS NULL AND l.is_india
                       ORDER BY (india_city IS NULL), position LIMIT 1) l ON true
    WHERE r.closed_at IS NULL AND r.duplicate_of_role_id IS NULL
      -- Every job page Rolish reads, as the sign-in page counts them: not what is posted here or added by a person,
      -- nor a board whose jobs only a signed-in person may see.
      AND r.provider NOT IN (${notCounted}) AND r.india_fit IN ('india', 'remote_india')
    ORDER BY c.name, r.id) j`;
// psql, so that the address is never printed and a database elsewhere is only reached over an encrypted line.
const rows: Row[] = JSON.parse(
  execFileSync(
    "psql",
    ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql],
    {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        PGOPTIONS: "-c default_transaction_read_only=on",
        PGDATABASE: at.pathname.slice(1),
        ...(at.hostname && { PGHOST: at.hostname }),
        ...(at.port && { PGPORT: at.port }),
        ...(at.username && { PGUSER: decodeURIComponent(at.username) }),
        ...(at.password && { PGPASSWORD: decodeURIComponent(at.password) }),
        ...(isHere ? {} : { PGSSLMODE: "require" }),
      },
    },
  ),
);

const tally = (of: (row: Row) => string) => {
  const n = new Map<string, number>();
  rows.forEach((r) => n.set(of(r), (n.get(of(r)) ?? 0) + 1));
  return n;
};
const cities = tally((r) => r.city ?? "");
const place = (r: Row) =>
  r.city && cities.get(r.city)! >= LEAST
    ? r.city
    : !r.city && r.is_remote
      ? REMOTE
      : OTHER_PLACE;
const work = (r: Row) => {
  const kind = kindOf(r.title);
  return (
    FAMILIES.find(([, slugs]) => kind && slugs.includes(kind))?.[0] ??
    OTHER_WORK
  );
};
/** Most jobs first, and what is left over last. */
const ordered = (n: Map<string, number>, last: string) =>
  [...n.keys()].sort(
    (a, b) =>
      Number(a === last) - Number(b === last) ||
      n.get(b)! - n.get(a)! ||
      a.localeCompare(b),
  );
const places = ordered(tally(place), OTHER_PLACE),
  works = ordered(tally(work), OTHER_WORK),
  letter = (i: number) => String.fromCharCode(97 + i);
const names = tally((r) => r.name);
const byCompany = ordered(names, "").map((name) => ({
  name,
  jobs: names.get(name)!,
  // Two letters a job: its place, then its work. A capital first letter: posted in the week before the count.
  dots: rows
    .filter((r) => r.name === name)
    .map((r) => {
      const p = letter(places.indexOf(place(r)));
      return (r.is_new ? p.toUpperCase() : p) + letter(works.indexOf(work(r)));
    })
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .join(""),
}));
const counted = new Date(Date.now() + 5.5 * 3600_000)
  .toISOString()
  .slice(0, 10);
const out = {
  counted,
  jobs: rows.length,
  companies: byCompany.length,
  newThisWeek: rows.filter((r) => r.is_new).length,
  places,
  works,
  byCompany,
};
writeFileSync(
  // Each release counts again into a file of its own: see deploy/server/bin/prepare.
  process.env.ROLISH_JOBS_OUT ??
    resolve(process.cwd(), "../site/logic/jobs.json"),
  `${JSON.stringify(out, null, 1)}\n`,
);
console.log(
  out.jobs,
  "jobs,",
  out.companies,
  "companies,",
  out.newThisWeek,
  "new;",
  places
    .map((p) => `${p} ${rows.filter((r) => place(r) === p).length}`)
    .join(", "),
  ";",
  works
    .map((w) => `${w} ${rows.filter((r) => work(r) === w).length}`)
    .join(", "),
);
