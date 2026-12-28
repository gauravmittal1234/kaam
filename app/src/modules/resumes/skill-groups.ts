/**
 * Sorting skills into the groups a technical reader looks for. A plain list of well-known names: a
 * skill it does not know is kept, in a last group, and nothing is guessed. Safe for the browser.
 */

const GROUPS: [title: string, names: string][] = [
  [
    'Languages',
    'java|javascript|typescript|python|go|golang|rust|c|c++|c#|ruby|php|kotlin|swift|scala|r|sql|html|css|html5|css3|dart|perl|bash|shell|shell scripting|matlab|objective-c|solidity|elixir|haskell|sass|vba|abap|apex|graphql',
  ],
  [
    'Frameworks and libraries',
    'react|react.js|reactjs|react native|next.js|nextjs|angular|angularjs|vue|vue.js|svelte|node|node.js|nodejs|express|express.js|nestjs|nest.js|django|flask|fastapi|spring|spring boot|spring mvc|hibernate|rails|ruby on rails|laravel|.net|asp.net|.net core|flutter|redux|jquery|bootstrap|tailwind|tailwind css|pandas|numpy|scikit-learn|tensorflow|pytorch|keras|langchain|gin|fiber|junit|jest|cypress|playwright|selenium|pytest|testng|appium|rest assured|jetpack compose|swiftui|webpack|vite|grpc|opencv|hugging face|transformers|llamaindex',
  ],
  [
    'Data',
    'postgresql|postgres|mysql|mongodb|redis|cassandra|dynamodb|oracle|sql server|elasticsearch|kafka|apache kafka|rabbitmq|spark|apache spark|pyspark|hadoop|hive|airflow|apache airflow|dbt|snowflake|bigquery|redshift|databricks|tableau|power bi|looker|metabase|clickhouse|sqlite|neo4j|etl|data warehousing|excel|superset|flink|presto|trino|pinecone',
  ],
  [
    'Cloud and tools',
    'aws|amazon web services|azure|gcp|google cloud|docker|kubernetes|k8s|terraform|ansible|jenkins|ci/cd|github actions|gitlab ci|git|github|gitlab|bitbucket|linux|unix|nginx|prometheus|grafana|datadog|new relic|sentry|helm|argocd|argo cd|cloudformation|serverless|lambda|ec2|s3|jira|confluence|postman|maven|gradle|npm|splunk|elk|istio|vercel|firebase|supabase|figma|cloudflare|openshift',
  ],
];
const PLACE = new Map(
  GROUPS.flatMap(([, names], index) => names.split('|').map((name) => [name, index] as const)),
);

export interface SkillGroup {
  title: string;
  skills: string[];
}

/** Null when too few are known for groups to help: then one list reads better. */
export function groupSkills(skills: string[]): SkillGroup[] | null {
  const groups: SkillGroup[] = [...GROUPS.map(([title]) => title), 'Also'].map((title) => ({
    title,
    skills: [],
  }));
  let known = 0;
  for (const skill of skills) {
    const at = PLACE.get(skill.trim().toLowerCase());
    if (at !== undefined) known += 1;
    groups[at ?? GROUPS.length]?.skills.push(skill);
  }
  const filled = groups.filter((group) => group.skills.length > 0);
  return known >= 4 && known * 2 >= skills.length && filled.length > 1 ? filled : null;
}
