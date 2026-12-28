import type { ResumeSource } from '../types';

/**
 * Names of tools and skills that can be found in a sentence. Only names that are hard to
 * mistake: an everyday word is looked for exactly as the tool writes it ("Excel", not "excel").
 */

/** Looked for in any letter case. */
const PLAIN =
  'Python|Java|JavaScript|TypeScript|Golang|C++|C#|Ruby on Rails|PHP|Laravel|Kotlin|Scala|SQL|NoSQL|PostgreSQL|MySQL|MongoDB|Redis|Kafka|RabbitMQ|Hadoop|Airflow|dbt|Snowflake|BigQuery|Redshift|Tableau|Power BI|Looker|Metabase|AWS|Azure|GCP|Docker|Kubernetes|Terraform|Jenkins|Linux|GitHub|React Native|Next.js|Node.js|Express.js|Vue.js|Django|FastAPI|Spring Boot|.NET|GraphQL|REST APIs|Microservices|Machine learning|Deep learning|NLP|PyTorch|TensorFlow|Pandas|NumPy|scikit-learn|Selenium|Postman|Playwright|Appium|JMeter|Firebase|Elasticsearch|CI/CD|Data modelling|ETL|A/B testing|User research|Usability testing|Wireframing|Prototyping|Photoshop|Illustrator|After Effects|Premiere Pro|InDesign|Webflow|Framer|Canva|Jira|Confluence|Mixpanel|Amplitude|Google Analytics|Google Ads|Meta Ads|Facebook Ads|LinkedIn Ads|SEO|SEM|Google Search Console|Ahrefs|SEMrush|HubSpot|Mailchimp|WordPress|Shopify|Salesforce|Zoho CRM|Freshdesk|Zendesk|Tally|TallyPrime|SAP|QuickBooks|GST|TDS|Financial modelling|Bank reconciliation|Google Sheets|VLOOKUP|Pivot tables|Six Sigma|Lean manufacturing|Inventory management|Vendor management|Payroll|Workday|Darwinbox|Keka|Naukri RMS|Scrum|Kanban|Figma|HTML|CSS|Tailwind|Bootstrap|jQuery|Android|Swift UI|Arduino|MATLAB|AutoCAD|SolidWorks|UPI';
/** Also everyday words, or parts of them: only as written here. */
const AS_WRITTEN =
  'Excel|React|Angular|Flutter|Spark|Git|Go|Rust|Swift|Ruby|Sketch|Notion|Flask|Express|Vue|Hive|Zapier|Slack|iOS|R';

/** Different names for one thing. Having any is having the skill. */
const SAME: string[][] = [
  ['a/b testing', 'ab testing', 'a/b tests', 'a/b test', 'experiment design', 'experimentation'],
  ['golang', 'go'],
  ['javascript', 'js'],
  ['typescript', 'ts'],
  ['postgresql', 'postgres'],
  ['kubernetes', 'k8s'],
  ['aws', 'amazon web services'],
  ['gcp', 'google cloud', 'google cloud platform'],
  ['ci/cd', 'continuous integration'],
  ['machine learning', 'ml'],
  ['excel', 'ms excel', 'microsoft excel', 'advanced excel'],
  ['react', 'react.js', 'reactjs'],
  ['node.js', 'nodejs', 'node'],
  ['next.js', 'nextjs'],
  ['vue.js', 'vue', 'vuejs'],
  ['express.js', 'express'],
  ['meta ads', 'facebook ads'],
  ['tally', 'tallyprime', 'tally erp', 'tally erp 9'],
  ['data modelling', 'data modeling'],
  ['financial modelling', 'financial modeling'],
  ['rest apis', 'rest api', 'restful apis'],
  ['photoshop', 'adobe photoshop'],
  ['illustrator', 'adobe illustrator'],
  ['google sheets', 'gsheets'],
  ['pivot tables', 'pivot table'],
  ['git', 'github'],
  ['zoho crm', 'zoho'],
];
const namesOf = (name: string): string[] => {
  const own = name.trim().toLowerCase();
  return SAME.find((group) => group.includes(own)) ?? [own];
};

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = new Map<string, RegExp>();
/** Whole words only. A name of one or two letters is looked for as it is written. */
function pattern(name: string, isExact: boolean): RegExp {
  const key = `${isExact}${name}`;
  let found = PATTERNS.get(key);
  if (!found) {
    found = new RegExp(
      `(?<![\\p{L}\\d+#.&-])${escaped(name)}(?![\\p{L}\\d+#&]|[.-]\\p{L})`,
      isExact ? 'u' : 'iu',
    );
    if (PATTERNS.size > 2000) PATTERNS.clear();
    PATTERNS.set(key, found);
  }
  return found;
}

const VOCABULARY = [
  ...PLAIN.split('|').map((name) => ({ name, isExact: false })),
  ...AS_WRITTEN.split('|').map((name) => ({ name, isExact: true })),
];
/** Capital words that also open a sentence are not a tool there: "Express delivery…". */
const OPENERS = new Set(['Express', 'Go', 'Excel', 'Sketch', 'Spark', 'Notion', 'React', 'Swift']);

/** The tools and skills a text names, each once, in the order of the text. */
export function skillsNamed(text: string): string[] {
  const found: { name: string; at: number }[] = [];
  for (const { name, isExact } of VOCABULARY) {
    const at = text.search(pattern(name, isExact));
    if (at < 0 || (at === 0 && OPENERS.has(name))) continue;
    // "R" is a name only beside another language: "Python and R".
    if (name === 'R' && !/(?:Python|SQL|SAS|and|,|in|using)\s+R\b/.test(text)) continue;
    found.push({ name, at });
  }
  return found
    .sort((a, b) => a.at - b.at || b.name.length - a.name.length)
    .filter(
      ({ name, at }, _, all) =>
        // "React" inside "React Native", "SQL" inside "PostgreSQL".
        !all.some(
          (other) =>
            other.name.length > name.length && other.at <= at && at < other.at + other.name.length,
        ),
    )
    .filter(({ name }, index, all) => all.findIndex((other) => isSame(other.name, name)) === index)
    .map(({ name }) => name);
}

export const isSame = (a: string, b: string) => {
  const names = namesOf(a);
  return namesOf(b).some((name) => names.includes(name));
};
/** Whether a text speaks of a skill, under any of its names. */
export const speaksOf = (text: string, skill: string) =>
  namesOf(skill).some((name) =>
    name.length <= 2
      ? pattern(skill.trim(), true).test(text)
      : AS_WRITTEN.split('|').some((word) => word.toLowerCase() === name)
        ? pattern(
            AS_WRITTEN.split('|').find((word) => word.toLowerCase() === name) as string,
            true,
          ).test(text)
        : pattern(name, false).test(text),
  );
/** Whether one of the listed skills is this one, or names it: "Advanced SQL" for "SQL". */
export const isListed = (skill: string, listed: string[]) =>
  listed.some(
    (own) =>
      isSame(own, skill) ||
      namesOf(skill).some((name) => name.length > 2 && pattern(name, false).test(own)),
  );

/** Skills that lines speak of and the list leaves out, each with the first such line. */
export function unlistedSkills(
  lines: string[],
  listed: string[],
): { name: string; from: string }[] {
  const found = new Map<string, string>();
  for (const line of lines) {
    for (const name of skillsNamed(line)) {
      if (!isListed(name, listed) && ![...found.keys()].some((other) => isSame(other, name))) {
        found.set(name, line);
      }
    }
  }
  return [...found].map(([name, from]) => ({ name, from }));
}

/** What a posting asks for: the tools it names, and the person's own skills it speaks of. */
export function askedSkills(posting: string, own: string[], most = 14): string[] {
  const all = [
    ...own.filter((name) => name.length > 2 && speaksOf(posting, name)),
    ...skillsNamed(posting),
  ];
  return all
    .filter((name, index) => all.findIndex((other) => isSame(other, name)) === index)
    .slice(0, most);
}

export interface AimView {
  listed: string[];
  /** In a line of theirs, but not in their skills. */
  inLines: { name: string; from: string }[];
  absent: string[];
  /** The lines that speak of what is asked for, most first. */
  lines: { job: number; line: number; text: string; names: string[] }[];
}

/** One job's asked-for skills held against the resume. */
export function aimAt(asks: string[], source: ResumeSource): AimView {
  const view: AimView = { listed: [], inLines: [], absent: [], lines: [] };
  const all = source.experience.flatMap((job, at) =>
    job.highlights.map((text, line) => ({ job: at, line, text })),
  );
  for (const name of asks) {
    if (isListed(name, source.skills)) {
      view.listed.push(name);
      continue;
    }
    const line = all.find(({ text }) => speaksOf(text, name));
    if (line) view.inLines.push({ name, from: line.text });
    else view.absent.push(name);
  }
  view.lines = all
    .map((item) => ({ ...item, names: asks.filter((name) => speaksOf(item.text, name)) }))
    .filter((item) => item.names.length > 0)
    .sort((a, b) => b.names.length - a.names.length || a.job - b.job || a.line - b.line)
    .slice(0, 4);
  return view;
}
