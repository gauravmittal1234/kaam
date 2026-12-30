/**
 * The kinds of work the public pages are made for. Each open job is in one kind at most, the
 * first whose words its title has, so that no two pages count the same job as different work and
 * the numbers of a table add up. Matching has wider families of its own; a page needs the words
 * people search with.
 */
export interface Kind {
  slug: string;
  /** "Product manager": before "jobs". */
  name: string;
  /** "product managers": who is meant, in a sentence. */
  people: string;
}

const KINDS: (Kind & { titles: RegExp })[] = [
  {
    slug: 'engineering-manager',
    name: 'Engineering manager',
    people: 'engineering managers',
    titles:
      /\bengineering manager\b|\bmanager,? (software )?engineering\b|\b(director|head|vp|vice president),? (of )?(software )?engineering\b/,
  },
  {
    slug: 'program-manager',
    name: 'Program and project manager',
    people: 'program and project managers',
    titles: /\b(program(me)?|project) (manager|management|lead|coordinator)\b/,
  },
  {
    slug: 'loan-collections',
    name: 'Loan collections',
    people: 'collections managers',
    titles: /\bcollections? manager\b|\blending collections\b/,
  },
  {
    slug: 'product-manager',
    name: 'Product manager',
    people: 'product managers',
    titles:
      /\bproduct (manager|management|owner|lead)\b|\b(head|director|vp|chief) (of )?product\b(?! (security|marketing))/,
  },
  {
    slug: 'solutions-engineer',
    name: 'Solutions engineer and architect',
    people: 'solutions engineers and architects',
    titles:
      /\bsolutions? (architect|engineer|consultant|advisor|architecture)|\btechnical solutions\b|\b(sales|value) engineer\b|\bpre-?sales\b|\bforward[- ]deployed\b|\bdeployment strategist\b|\bprofessional services\b|\bimplementation (consultant|engineer|manager)\b|\btechnical consultant\b|\bfde\b/,
  },
  {
    slug: 'recruiter-and-hr',
    name: 'Recruiter and HR',
    people: 'recruiters and people teams',
    titles:
      /\b(recruiter|recruiting|recruitment|talent|hrbp|hr|people (partner|operations|ops|support|experience|technology)|employee (relations|experience)|compensation (&|and) benefits|benefits operations|sourcer|industrial relations)\b/,
  },
  {
    slug: 'sales',
    name: 'Sales',
    people: 'salespeople',
    titles:
      /\b(account executive|account director|sales (manager|development|representative|specialist|executive|director|leader|lead)|(inbound|inside|field|channel|technical|insurance|ads?|corporate) sales|sales -|business development|account development|sdr|bdr|key account|kam|regional director)\b/,
  },
  {
    slug: 'devops-and-sre',
    name: 'DevOps and site reliability',
    people: 'DevOps and site reliability engineers',
    titles:
      /\b(dev ?ops|sre|site reliability|reliability engineer|production engineer(ing)?|(cloud|infrastructure|platform|systems) engineer|systems? administrator)\b/,
  },
  {
    slug: 'technical-support',
    name: 'Technical and customer support',
    people: 'support engineers and associates',
    titles:
      /\b((technical|customer|product|platform|cloud|assigned|premier( technical)?) support|support (engineer|specialist|associate|operations|delivery|account)|technical services|tse|escalations?|cst)\b/,
  },
  {
    slug: 'security-engineer',
    name: 'Security engineer',
    people: 'security engineers and analysts',
    titles:
      /\b(information|cloud|product|application|network|corporate|global|infrastructure|offensive|it|ai) security\b|\bsecurity (engineer|analyst|architect|operations|and automation)|\b(infosec|appsec|soc|threat|malware)\b|engineer, security\b/,
  },
  {
    slug: 'qa-and-test-engineer',
    name: 'QA and test engineer',
    people: 'QA and test engineers',
    titles:
      /\b(qa|sdet|quality engineer(ing)?|test(ing)? engineer|engineer in test|automation (lead )?engineer|tester)\b/,
  },
  {
    slug: 'data-scientist-and-ml-engineer',
    name: 'Data scientist and machine learning engineer',
    people: 'data scientists and machine learning engineers',
    titles:
      /\b(data scien\w*|decision science|machine learning|ml|ai[ /](ml )?(ops |ml ops )?(software )?engineer\w*|ai\/ml|(applied|research) (scientist|engineer|ai)|deep learning|llm)\b/,
  },
  {
    slug: 'data-engineer',
    name: 'Data engineer',
    people: 'data engineers',
    titles: /\b(data engineer\w*|analytics engineer|database (administrator|engineer)|etl)\b/,
  },
  {
    slug: 'designer',
    name: 'Designer',
    people: 'designers',
    titles: /\b(designer|product design|ux|ui\/ux)\b/,
  },
  {
    slug: 'software-engineer',
    name: 'Software engineer',
    people: 'software engineers',
    titles:
      /\b(software|back-?end|front-?end|full-?stack|sde|swe|developer|member of technical staff|mts|engineers?|architect|programmer|engineering lead|tech(nical)? lead)\b/,
  },
  {
    slug: 'marketing',
    name: 'Marketing',
    people: 'marketers',
    titles:
      /\b(marketing|marketer|brand|branding|content creator|copy ?writer|lead copy|seo|communications|demand gen\w*|paid (social|search)|campaign)\b/,
  },
  {
    slug: 'customer-success',
    name: 'Customer success and account manager',
    people: 'customer success and account managers',
    titles:
      /\b(customer success|csm|technical success|account manage(r|ment)|engagement manager|client representative|customer trainer)\b/,
  },
  {
    slug: 'finance-and-accounting',
    name: 'Finance and accounting',
    people: 'finance and accounting teams',
    titles:
      /\b(financ\w*(?! literacy)|account(ant|ing|s)|payroll|tax(ation)?|treasury|audit(or)?|ledger|fp&a|controller|record-to-report|equity reporting)\b/,
  },
  {
    slug: 'legal-risk-and-compliance',
    name: 'Legal, risk and compliance',
    people: 'legal, risk and compliance teams',
    titles:
      /\b(legal|counsel|compliance|risk|fraud|aml|fincrime|privacy|governance|vigilance|investigations?|forensics?)\b/,
  },
  {
    slug: 'data-and-business-analyst',
    name: 'Data and business analyst',
    people: 'data and business analysts',
    titles: /\b(analyst|analytics|business intelligence|data insights)\b/,
  },
  {
    slug: 'operations',
    name: 'Operations',
    people: 'operations teams',
    titles: /\b(operations?|ops|fulfilment|control tower|procurement|purchase|buyer|workplace)\b/,
  },
];

export const ALL_KINDS: readonly Kind[] = KINDS;

const bySlug = new Map(KINDS.map((kind) => [kind.slug, kind]));
export const kindOfSlug = (slug: string): Kind | null => bySlug.get(slug) ?? null;

/** Null: a job that has no page of its kind. It is still in the hub, its city and its company. */
export function kindOf(title: string): string | null {
  const words = title.toLowerCase();
  return KINDS.find((kind) => kind.titles.test(words))?.slug ?? null;
}
