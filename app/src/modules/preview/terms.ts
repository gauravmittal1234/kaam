import { namesSkillUnkept } from '@/modules/matching';

/**
 * What a posting and a resume can both speak of: names of tools, and kinds of work narrow enough
 * that both lines naming one means something. Words every posting has ("customers", "team",
 * "communication") are left out on purpose: they would join lines that have nothing in common.
 *
 * Other names for the same thing follow after a "|". A leading "=" is a name that is also an
 * everyday word ("Excel", "React"): it counts only as it is written, and not where it could be
 * the first word of a sentence.
 */
const TERMS = `
SQL|MySQL|PostgreSQL|Postgres|SQL Server
Python
Java
JavaScript|JS
TypeScript
Golang|=Go
=Rust
C++
C#
Ruby|Ruby on Rails
PHP|Laravel
Kotlin
=Swift
Scala
MongoDB
Redis
Kafka
=Spark|PySpark
Airflow
dbt
Snowflake
BigQuery
Redshift
Tableau
Power BI|PowerBI
=Looker
=Excel|MS Excel|Microsoft Excel
AWS|Amazon Web Services
Azure
GCP|Google Cloud
Docker
Kubernetes|K8s
Terraform
Jenkins
Linux
=React|React.js|ReactJS|React Native
=Angular|AngularJS
Vue|Vue.js
Node.js|NodeJS|=Node
Django
Flask
Spring Boot
.NET
GraphQL
REST APIs|REST API|RESTful APIs
microservices|micro-services|microservice
CI/CD|continuous integration
machine learning
deep learning
NLP
PyTorch
TensorFlow
recommendation systems|recommender systems|recommendation engine
data pipelines|data pipeline|ETL
data models|data modelling|data modeling|data model
dashboards|dashboard
A/B tests|A/B testing|A/B test|AB testing|split testing
unit tests|unit testing
test automation|automated tests|automation testing
code reviews|code review
on-call
Selenium
Cypress
Appium
Android
iOS
Figma
design system|design systems
user research|user interviews
usability testing|usability tests
wireframes|wireframing|wireframe
prototypes|prototyping|prototype
accessibility
pricing
checkout
payments|payment gateway|payment gateways
UPI
fraud
lending|loans|loan origination
credit risk|underwriting
KYC
insurance claims|claims processing
onboarding
retention|churn
activation
conversion|conversion rate|conversions
funnel|funnels
product roadmap|roadmap|roadmaps
go-to-market|GTM
PRDs|PRD|product requirements
Mixpanel
=Amplitude
Google Analytics|GA4
SEO|search engine optimisation|search engine optimization
SEM|Google Ads|paid search
Meta Ads|Facebook Ads
performance marketing|paid campaigns
email marketing|email campaigns
content calendar|content marketing|blog posts
social media
influencers|influencer marketing|influencer
media buying|media planning
brand campaigns|brand campaign
event management|trade shows
lead generation|lead gen
cold calling|cold calls|cold calling
inside sales
enterprise sales|enterprise accounts|enterprise clients
key accounts|key account|key account management
channel partners|channel partner|distributors|dealers
renewals|renewal
upselling|upsell|cross-sell|cross-selling
sales pipeline|sales pipelines
sales targets|sales quota|quota
RFPs|RFP|tenders
Salesforce
HubSpot
Zoho|Zoho CRM
CRM
Zendesk
Freshdesk
=Intercom
CSAT|customer satisfaction score
NPS
SLAs|SLA
support tickets|support ticket
escalations|escalation
knowledge base|help centre|help center
quality audits|call audits
inventory
warehouse|warehouses|warehousing
last-mile|last mile
fleet
logistics
supply chain
procurement|purchase orders|strategic sourcing
vendor management|vendor negotiation|supplier negotiation
SOPs|SOP|standard operating procedures
process improvement|=Lean|Six Sigma
store operations|retail operations
=Tally
SAP
GST
TDS
Ind AS|IFRS
month-end close|month-end|monthly close|month end closing
reconciliation|reconciliations|reconciled
accounts payable
accounts receivable
financial models|financial modelling|financial modeling|financial model
forecasts|forecasting|forecast
budgets|budgeting|budget
statutory audit|statutory audits|internal audit|internal audits
MIS|MIS reports
treasury
payroll
hiring|recruitment|recruiting|recruited|hired
sourcing candidates|candidate sourcing
campus hiring|campus recruitment
employee engagement
performance reviews|performance appraisal|performance appraisals
HRMS|HRIS
labour laws|labour law|POSH
compensation|benefits administration
contracts|contract drafting
NDAs|NDA
litigation
compliance|regulatory compliance
data privacy|DPDP|GDPR
RBI
SEBI
trademarks|trademark|intellectual property
`;

export interface Term {
  name: string;
  isIn: (line: string) => boolean;
  /** The very words that name it in this line. */
  wordsIn: (line: string) => string | null;
  /** One of its names is an everyday word too. */
  isEveryday: boolean;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BEFORE = '(?<![A-Za-z0-9+#.])';
const AFTER = '(?![A-Za-z0-9+#])';
/** What may follow a name that opens a line, so that "Excel in your work" is not the program. */
const NAME_GOES_ON = String.raw`(?=\s*(?:[,/&():.;]|$|(?:and|or|with|experience|skills?|developer)\b))`;

/** Writing the page that shows prices is not setting them. */
const NOT_THE_WORK: Record<string, string> = { pricing: String.raw`(?!\s+(?:pages?|tables?)\b)` };

function patternOf(name: string): RegExp {
  if (!name.startsWith('='))
    return new RegExp(`${BEFORE}${escape(name)}${AFTER}${NOT_THE_WORK[name] ?? ''}`, 'i');
  const word = escape(name.slice(1));
  return new RegExp(`(?<=\\S\\s*)${BEFORE}${word}${AFTER}|^${word}${AFTER}${NAME_GOES_ON}`);
}

function termOf(names: string[]): Term {
  const patterns = names.map(patternOf);
  const wordsIn = (line: string) => {
    for (const pattern of patterns) {
      const found = pattern.exec(line);
      if (found) return found[0];
    }
    return null;
  };
  return {
    name: (names[0] as string).replace(/^=/, ''),
    isIn: (line) => wordsIn(line) !== null,
    wordsIn,
    isEveryday: names.some((name) => name.startsWith('=')),
  };
}

export const KNOWN_TERMS: Term[] = TERMS.trim()
  .split('\n')
  .map((line) => termOf(line.split('|')));

/** Named on nearly every resume and in nearly every posting. */
const EMPTY =
  /\b(?:communication|leadership|team ?work|team player|teams?|management|managing|problem|critical thinking|time|collaboration|adaptability|creativity|interpersonal|presentation|organi[sz]ation(?:al)?|analytical|analysis|strategy|planning|english|hindi|computers?|internet|ms office|microsoft office|word|powerpoint|typing|quick learner|hard ?working|multitasking|decision making|research|reporting|documentation|execution|operations|business|sales|marketing|design|development|testing|software|engineering|product|data|customers?|clients?|users?|technology|skills?|work|experience|growth|quality|training)\b/i;

/** "Tools: SQL, Figma" */
const LABEL = /^[^:]{2,30}:\s*/;

/** Names from the person's own list of skills that we do not know. Not kept after the request. */
export function termsFrom(lists: string[]): Term[] {
  const names = new Set<string>();
  for (const list of lists)
    for (const part of list.replace(LABEL, '').split(/[,;|/•·()]/)) {
      const name = part.trim().replace(/[.\s]+$/, '');
      const isName = name.length >= 3 && name.length <= 30 && name.split(' ').length <= 3;
      if (isName && !EMPTY.test(name) && !KNOWN_TERMS.some((term) => term.isIn(name)))
        // One plain word could be anything: it has to be written with its capital.
        names.add(/^[A-Z][a-z]+$/.test(name) ? `=${name}` : name);
      if (names.size >= 60) return [...names].map((each) => termOf([each]));
    }
  return [...names].map((name) => termOf([name]));
}

/**
 * The person's own list of skills, each compared as the matches compare the skills of a profile.
 * Not kept after the request. An everyday word that is also a tool ("Excel") is read with care.
 */
export function listedSkills(lists: string[]): { name: string; isIn: (line: string) => boolean }[] {
  const names = new Map<string, string>();
  for (const list of lists)
    for (const part of list.replace(LABEL, '').split(/[,;|•·()]|\s\/\s/)) {
      const name = part.trim().replace(/[.\s]+$/, '');
      const isName = name.length >= 2 && name.length <= 40 && name.split(' ').length <= 4;
      if (isName && EMPTY.exec(name)?.[0] !== name) names.set(name.toLowerCase(), name);
      if (names.size >= 60) break;
    }
  return [...names.values()].map((name) => ({
    name,
    isIn:
      KNOWN_TERMS.find((term) => term.isEveryday && term.wordsIn(name) === name)?.isIn ??
      ((line) => namesSkillUnkept(line, name)),
  }));
}
