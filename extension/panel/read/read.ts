/**
 * Reads the page in front of the person, once, when they click the Rolish icon on it. It only
 * looks: it changes nothing, clicks nothing, opens nothing and asks no server for anything.
 */
import { READS_LINKEDIN } from '../switches';
import type { JobDraft } from '../contract';
import {
  companyInHeadline,
  currentJobIn,
  emailIn,
  experienceIn,
  isBoard,
  isOn,
  isPastInHeadline,
  jobFromPost,
  kindByAddress,
  modeIn,
  payInText,
  payOrNone,
  plainAddress,
  postAddress,
  postingsIn,
  profileOf,
  readPosting,
  siteName,
  splitBoardTitle,
  tidy,
  tidyText,
  titleInHeadline,
  typeIn,
  type PageReading,
  type PersonRead,
} from './rules';

const MOST_TEXT = 30_000;
const BLOCKS =
  /^(address|article|aside|blockquote|dd|div|dl|dt|figure|footer|form|h[1-6]|header|li|main|ol|p|pre|section|table|tr|ul)$/;
const NOT_WORDS =
  'script,style,noscript,svg,button,nav,form,template,iframe,select,[hidden],.visually-hidden,.sr-only';

/** The words of a part of the page, with its paragraphs and lists. */
function textOf(root: Node | null | undefined, max = MOST_TEXT): string {
  if (!root) return '';
  let out = '';
  const walk = (node: Node) => {
    if (out.length > max * 2) return;
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.nodeValue ?? '').replace(/\s+/g, ' ');
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE && (node as Element).matches(NOT_WORDS)) return;
    const tag = node.nodeName.toLowerCase();
    if (tag === 'br') out += '\n';
    const isBlock = BLOCKS.test(tag);
    if (isBlock) out += '\n';
    if (tag === 'li') out += '• ';
    node.childNodes.forEach(walk);
    if (isBlock) out += tag === 'p' || /^h\d$/.test(tag) ? '\n\n' : '\n';
  };
  walk(root);
  return tidyText(out, max);
}

/** The same words, one line of the page at a time. */
const linesOf = (root: Element, max: number): string[] =>
  textOf(root, max)
    .split('\n')
    .map((item) => tidy(item.replace(/^•\s*/, ''), 300))
    .filter(Boolean);

/** HTML inside structured data, sometimes escaped twice. Parsed apart from the page: nothing runs. */
function textOfHtml(html: string): string {
  const parse = (source: string) =>
    new DOMParser().parseFromString(source.slice(0, 300_000), 'text/html').body;
  const body = parse(html);
  const isEscaped =
    body.childElementCount === 0 &&
    /<\/?(p|br|li|ul|div|b|strong|h\d)\b/i.test(body.textContent ?? '');
  const root = isEscaped ? parse(body.textContent ?? '') : body;
  return /<\w/.test(html) || isEscaped
    ? textOf(root)
    : tidyText(root.textContent ?? html, MOST_TEXT);
}

const isShown = (element: Element) => {
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};
/** The first of these on the page that is shown and says something. */
function pick(root: ParentNode, selectors: string | undefined, max: number): string {
  if (!selectors) return '';
  for (const selector of selectors.split(' | ')) {
    for (const element of root.querySelectorAll(selector)) {
      const words = isShown(element) ? tidy(textOf(element, max * 2), max) : '';
      if (words) return words;
    }
  }
  return '';
}

interface Spots {
  title?: string;
  company?: string;
  places?: string;
  pay?: string;
  experience?: string;
  description?: string;
}
/** Where each site puts what, best first. When a site moves them, the general reader takes over. */
const SITES: [string, Spots][] = [
  [
    'linkedin.com',
    {
      title:
        '.job-details-jobs-unified-top-card__job-title | .jobs-unified-top-card__job-title | .top-card-layout__title',
      company:
        '.job-details-jobs-unified-top-card__company-name | .jobs-unified-top-card__company-name | .topcard__org-name-link | main a[href*="/company/"]',
      places:
        '.job-details-jobs-unified-top-card__primary-description-container .tvm__text | .jobs-unified-top-card__bullet | .topcard__flavor--bullet',
      pay: '.job-details-jobs-unified-top-card__job-insight--highlight | .compensation__salary | .salary',
      description:
        '#job-details | .jobs-description__content | .show-more-less-html__markup | .description__text',
    },
  ],
  [
    'naukri.com',
    {
      title: '[class*="jd-header-title"] | .jd-header-title',
      company: '[class*="jd-header-comp-name"] a | .jd-header-comp-name a',
      places: '[class*="jhc__location"] | [class*="jhc__loc"] | .location',
      pay: '[class*="jhc__salary"] | .salary',
      experience: '[class*="jhc__exp"] | .exp',
      description: '[class*="JDC__dang-inner-html"] | [class*="job-desc-container"] | .job-desc',
    },
  ],
  [
    'instahyre.com',
    {
      title: '.profile-title | .job-title | h1',
      company: '.company-name',
      places: '.job-locations | .locations',
      description: '#job-description | .job-description',
    },
  ],
  [
    'foundit.in',
    {
      title: '.job-tittle | [class*="jobTitle"] | h1',
      company: '.company-name | [class*="companyName"]',
      places: '.loc | [class*="location"]',
      experience: '.exp | [class*="experience"]',
      pay: '.package | [class*="salary"]',
      description: '#jobDescription | .job-description',
    },
  ],
  [
    'indeed.com',
    {
      title: '[data-testid="jobsearch-JobInfoHeader-title"] | .jobsearch-JobInfoHeader-title',
      company: '[data-testid="inlineHeader-companyName"]',
      places: '[data-testid="inlineHeader-companyLocation"] | [data-testid="job-location"]',
      pay: '#salaryInfoAndJobType',
      description: '#jobDescriptionText',
    },
  ],
  [
    'greenhouse.io',
    {
      title: '.job__title h1 | .app-title',
      company: '.company-name',
      places: '.job__location | .location',
      description: '.job__description | #content',
    },
  ],
  [
    'lever.co',
    {
      title: '.posting-headline h2',
      places: '.posting-categories .location',
      description: '.content [data-qa="job-description"] | .section-wrapper.page-full-width',
    },
  ],
  [
    'myworkdayjobs.com',
    {
      title: '[data-automation-id="jobPostingHeader"]',
      places: '[data-automation-id="locations"] dd',
      description: '[data-automation-id="jobPostingDescription"]',
    },
  ],
  [
    'smartrecruiters.com',
    {
      title: '.job-title',
      places: '.job-detail',
      description: '[itemprop="description"] | .job-sections',
    },
  ],
];

const LABEL = {
  company: /^(company|company name|organi[sz]ation|employer)\s*:?$/i,
  places: /^(job )?locations?\s*:?$/i,
  pay: /^(salary|ctc|pay|compensation|package|salary range|stipend)\s*:?$/i,
  experience: /^(work |total )?experience( required| level)?\s*:?$/i,
} as const;
/** "Experience" in one box and "5 to 8 years" in the next, as most job pages lay it out. */
function besideLabel(root: ParentNode, label: RegExp, max: number): string {
  for (const element of root.querySelectorAll('dt,th,strong,b,span,p,div,label,h3,h4,h5,h6')) {
    if (element.childElementCount > 1) continue;
    const words = element.textContent?.trim() ?? '';
    if (words.length > 24 || !label.test(words) || !isShown(element)) continue;
    const next = element.nextElementSibling ?? element.parentElement?.nextElementSibling;
    const value = next ? tidy(textOf(next, 400), 400) : '';
    if (value && value.length <= max) return value;
  }
  return '';
}

const ABOUT_JOB =
  /^(about (the |this )?(job|role|position|opportunity)|(full )?job description|job details|description|role overview|the role|what you(’|')?ll do|what you will do|(key )?responsibilities|roles (and|&) responsibilities)\s*:?$/i;
/** The part of the page that holds the posting: from the heading over it, or the densest part. */
function postingText(): string {
  const main = document.querySelector('main,[role="main"],article') ?? document.body;
  for (const heading of main.querySelectorAll('h1,h2,h3,h4,h5,strong,b')) {
    if (!ABOUT_JOB.test(heading.textContent?.trim() ?? '') || !isShown(heading)) continue;
    let part: Element | null = heading;
    // Up to the smallest part around the heading that has real text in it.
    for (let step = 0; part && part !== main && step < 6; step += 1) {
      const words = textOf(part);
      if (words.length >= 300) return words;
      part = part.parentElement;
    }
  }
  const words = textOf(main);
  return words.length >= 200 ? words : '';
}

const WORK_WORDS =
  /\b(responsibilit|requirement|qualification|experience|apply|what you.?ll do|skills|job description|about the (job|role)|years of)/gi;
const looksLikeJob = (text: string) =>
  text.length >= 300 &&
  new Set((text.match(WORK_WORDS) ?? []).map((w) => w.toLowerCase())).size >= 3;

const selected = (): string => tidyText(window.getSelection()?.toString() ?? '', MOST_TEXT);
const sameWords = (one: string, other: string) => {
  const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const [a, b] = [plain(one), plain(other)];
  return a !== '' && b !== '' && (a.includes(b) || b.includes(a));
};

/** The structured data of this job. Null: there is none, or it is of another page or a list. */
function structured(): { draft: ReturnType<typeof readPosting> } | 'list' | null {
  const found = [...document.querySelectorAll('script')]
    .filter((script) => /^application\/ld(\+|&#x2b;)json$/i.test(script.type.trim()))
    .slice(0, 30)
    .flatMap((script) => {
      try {
        return postingsIn(JSON.parse(script.textContent ?? ''));
      } catch {
        return [];
      }
    });
  if (found.length === 0) return null;
  const headings = [
    document.title,
    ...[...document.querySelectorAll('h1,h2')].slice(0, 12).map((h) => h.textContent ?? ''),
  ];
  // Sites that change pages without loading leave the data of the job before this one.
  const own = found.filter((item) =>
    headings.some((words) => sameWords(words, String(item.title ?? ''))),
  );
  if (own.length > 1 && new Set(own.map((item) => String(item.title))).size > 1) return 'list';
  const posting = own[0];
  if (!posting) return found.length > 1 ? 'list' : null;
  return { draft: readPosting(posting) };
}

/** "Greater Delhi Area · 2 months ago · Over 100 people clicked apply": the line under the title. */
const UNDER_TITLE =
  /^([^·]{2,120}?)\s*·\s*(?:reposted\s+)?(?:\d+|an?)\s+(?:second|minute|hour|day|week|month|year)s?\s+ago\b/i;
const CHIP = /^(remote|hybrid|on-?site|full-time|part-time|contract|internship|temporary)$/i;
interface JobHead {
  title: string;
  company: string;
  places: string;
  chips: string;
}
/**
 * LinkedIn's newer job page has no names on its parts, and they change. So the top of the job is
 * read by its order, as a person does: the company, the title, and the line with place and day.
 * The cards in the list have no such line.
 */
function linkedInHead(): JobHead | null {
  const words = (element: Element) => tidy(element.textContent ?? '', 300);
  const line = [...document.querySelectorAll('p,div,span')].find(
    (element) =>
      (element.textContent?.length ?? 0) < 300 &&
      UNDER_TITLE.test(words(element)) &&
      isShown(element) &&
      ![...element.children].some((child) => UNDER_TITLE.test(words(child))),
  );
  if (!line) return null;
  const places = UNDER_TITLE.exec(words(line))?.[1] ?? '';
  const companyOf = (part: Element) =>
    [...part.querySelectorAll('a[href*="/company/"]')].map(words).find(Boolean) ?? '';
  let part: Element | null = line.parentElement;
  for (let step = 0; part && step < 8 && !companyOf(part); step += 1) part = part.parentElement;
  if (!part) return null;
  const company = companyOf(part);
  const lines = linesOf(part, 4000);
  const at = lines.findIndex((item) => UNDER_TITLE.test(item));
  const above = (lines[at - 1] ?? '').replace(/\s*(with verification|,?\s*verified( job)?)$/i, '');
  const title = above === company ? '' : tidy(above, 200);
  // "Remote" and "Full-time" stand under it, sometimes as buttons.
  let chips = '';
  for (let step = 0, box: Element | null = part; box && step < 4 && !chips; step += 1) {
    chips = [...box.querySelectorAll('*')]
      .filter((item) => item.childElementCount === 0 && CHIP.test(words(item)))
      .slice(0, 4)
      .map(words)
      .join(' ');
    box = box.parentElement;
  }
  return { title, company, places, chips };
}

/** "Head of Product | Tide | LinkedIn", when the page is named after the job that is open. */
function titleOfTab(company: string): string {
  const [title = '', by = ''] = document.title.replace(/^\(\d+\+?\)\s*/, '').split(/\s+\|\s+/);
  return company && by.toLowerCase() === company.toLowerCase() ? tidy(title, 200) : '';
}

function jobPage(url: URL): JobDraft | 'list' | null {
  const spots = SITES.find(([end]) => isOn(url, end))?.[1] ?? {};
  const data = structured();
  if (data === 'list') return 'list';
  const stated = data?.draft;
  // On a page with a list beside the job, only the job itself is read.
  const root =
    document.querySelector('.jobs-search__job-details,.job-view-layout,[class*="jd-container"]') ??
    document;
  const top = isOn(url, 'linkedin.com') ? linkedInHead() : null;
  const heading =
    pick(root, spots.title, 200) ||
    top?.title ||
    titleOfTab(top?.company || pick(root, spots.company, 120)) ||
    pick(document, 'main h1 | h1', 200);
  const isTitled = isOn(url, 'iimjobs.com') || isOn(url, 'hirist.tech') || isOn(url, 'hirist.com');
  const split = isTitled ? splitBoardTitle(stated?.title || heading) : null;
  const chosen = selected();
  const own = [...(spots.description?.split(' | ') ?? [])]
    .map((selector) => textOf(root.querySelector(selector)))
    .find((words) => words.length >= 100);
  const description =
    (chosen.length >= 200 ? chosen : '') ||
    (stated?.description ? textOfHtml(stated.description) : '') ||
    own ||
    postingText();
  const isJobAddress = kindByAddress(url) === 'job';
  if (!stated && !own && !isJobAddress && !looksLikeJob(description)) return null;
  const siteTitle = document
    .querySelector('meta[property="og:site_name"]')
    ?.getAttribute('content');
  const pay =
    stated?.pay || payOrNone(pick(root, spots.pay, 80) || besideLabel(root, LABEL.pay, 80));
  const experience =
    stated?.experience ||
    split?.experience ||
    experienceIn(pick(root, spots.experience, 80) || besideLabel(root, LABEL.experience, 80));
  const address = plainAddress(url);
  return {
    title: split?.title || stated?.title || heading,
    company:
      stated?.company ||
      top?.company ||
      pick(root, spots.company, 120) ||
      split?.company ||
      besideLabel(root, LABEL.company, 120) ||
      companyInTitle(url) ||
      (isBoard(url) ? '' : tidy((siteTitle ?? '').replace(/\s*(careers|jobs)\s*$/i, ''), 120)),
    places: (
      stated?.places ||
      top?.places ||
      pick(root, spots.places, 200) ||
      besideLabel(root, LABEL.places, 200)
    ).slice(0, 400),
    workMode:
      stated && stated.workMode !== 'unstated'
        ? stated.workMode
        : modeIn(
            `${heading} ${stated?.places ?? pick(root, spots.places, 200)} ${top?.chips ?? ''}`,
          ),
    jobType:
      stated && stated.jobType !== 'unstated'
        ? stated.jobType
        : typeIn(`${heading} ${top?.chips ?? ''}`),
    pay: pay || payInText(description.slice(0, 6000)),
    experience: experience || experienceIn(description.slice(0, 6000)),
    description,
    link: address,
    source: { site: siteName(url), url: address, isPost: false, howToApply: '' },
  };
}

/** "Senior Designer at Zepto", as the title of a career page often says. */
function companyInTitle(url: URL): string {
  // "Meesho - Manager, Risk": how Lever names its pages.
  const said = isOn(url, 'lever.co')
    ? tidy(document.title.split(' - ')[0] ?? '', 120)
    : companyInHeadline(document.title);
  return sameWords(said, siteName(url)) && isBoard(url) ? '' : said;
}

const nameIn = (text: string) =>
  tidy(
    text
      .replace(/\b(1st|2nd|3rd\+?)\b.*$/, '')
      .replace(/\bView\b.*\bprofile\b.*$/i, '')
      .replace(/[^\p{L}\p{M} .'’-]+/gu, ' '),
    120,
  );

/** The hiring team that some job pages show: the first of them, for the person to check. */
function hirer(): PersonRead | null {
  const card =
    document.querySelector('.hirer-card__hirer-information,.message-the-recruiter') ??
    [...document.querySelectorAll('h2,h3')].find((heading) =>
      /^meet the hiring team$|^job poster$/i.test(heading.textContent?.trim() ?? ''),
    )?.parentElement;
  const link = [...(card?.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]') ?? [])].find(
    (item) => nameIn(item.textContent ?? '').length >= 2,
  );
  if (!card || !link) return null;
  const name = nameIn(link.textContent ?? '');
  const headline =
    textOf(card, 1000)
      .split('\n')
      .map((part) => part.trim())
      .find(
        (part) =>
          part.length > 5 &&
          !part.includes(name) &&
          !/^(1st|2nd|3rd|job poster|meet the)/i.test(part),
      ) ?? '';
  return {
    name,
    title: titleInHeadline(headline),
    company: companyInHeadline(headline),
    profileUrl: profileOf(link.href),
    email: '',
  };
}

const POST = '[data-urn*="urn:li:activity"],[data-id*="urn:li:activity"],[data-activity-urn]';
/** The post that is open, or the one on the feed that the person selected words of. */
function openPost(url: URL): Element | null {
  const at = window.getSelection()?.anchorNode;
  const picked = (at instanceof Element ? at : at?.parentElement)?.closest(
    `${POST},[role="article"],article`,
  );
  if (picked && selected()) return picked;
  if (kindByAddress(url) !== 'post') return null;
  const main = document.querySelector('main') ?? document.body;
  return main.querySelector(`${POST},[role="article"],article`) ?? main;
}

function postPage(url: URL): PageReading | null {
  const post = openPost(url);
  if (!post) return null;
  const urn = [post, ...post.querySelectorAll(POST)]
    .flatMap((item) =>
      ['data-urn', 'data-id', 'data-activity-urn'].map((name) => item.getAttribute(name) ?? ''),
    )
    .map((value) => /activity:(\d{10,})/.exec(value)?.[1])
    .find(Boolean);
  const author = [...post.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]')].find(
    (link) => nameIn(link.textContent ?? '').length >= 2,
  );
  // A name is often there twice: once to see, once for a screen reader.
  const shown = author?.querySelector('[aria-hidden="true"]')?.textContent;
  const name = nameIn(
    pick(post, '.update-components-actor__title [aria-hidden="true"]', 120) ||
      shown ||
      author?.textContent ||
      '',
  );
  const headline = pick(
    post,
    '.update-components-actor__description [aria-hidden="true"] | .update-components-actor__description | .base-main-feed-card__entity-lockup p',
    300,
  );
  const words = [
    ...post.querySelectorAll(
      '.update-components-text,.feed-shared-update-v2__description,.attributed-text-segment-list__content,[data-test-id="main-feed-activity-card__commentary"]',
    ),
  ]
    .map((part) => textOf(part))
    .find((text) => text.length > 0);
  const chosen = selected();
  const text = (chosen.length >= 80 ? chosen : words) || textOf(post);
  if (text.length < 20) return null;
  const site = siteName(url);
  const address = urn ? postAddress(urn) : plainAddress(url);
  const outside = [...post.querySelectorAll<HTMLAnchorElement>('a[href^="https://"]')]
    .map((link) => new URL(link.href))
    .find((link) => !isOn(link, 'linkedin.com') || /^\/jobs\/view\//.test(link.pathname));
  const profileUrl = author ? profileOf(author.href) : '';
  return {
    kind: 'post',
    site,
    url: address,
    job: jobFromPost({
      text,
      headline,
      site,
      url: address,
      link: outside ? plainAddress(outside) : '',
    }),
    person: name
      ? {
          name,
          title: titleInHeadline(headline),
          company: companyInHeadline(headline),
          profileUrl,
          email: emailIn(text),
        }
      : null,
  };
}

const PRONOUNS_OR_DEGREE =
  /^·?\s*(?:·|(?:he|she|they|him|her)\b.*|(?:1st|2nd|3rd\+?)\b.*|verified.*)?$/i;
const SCHOOL = /\b(university|institute|college|school|academy|vidyalaya|iit|iim|nit|bits)\b/i;
/**
 * The top of a profile, read by its order: the name, the line about them, and the place beside
 * "Contact info". The newer page has no names on its parts.
 */
function profileHead(name: string): { headline: string; company: string } {
  const main = document.querySelector('main') ?? document.body;
  const words = (element: Element) => tidy(element.textContent ?? '', 300);
  const contact = [...main.querySelectorAll('a,button,span')].find((item) =>
    /^contact info$/i.test(words(item)),
  );
  const isName = (item: string) => name !== '' && item.toLowerCase().startsWith(name.toLowerCase());
  let card: Element | null = contact ?? null;
  let lines: string[] = [];
  for (let step = 0; card && step < 12; step += 1, card = card.parentElement) {
    lines = linesOf(card, 4000);
    if (lines.some(isName)) break;
    if (card === main) return { headline: '', company: '' };
  }
  if (!card || !lines.some(isName)) return { headline: '', company: '' };
  const after = lines.slice(lines.findIndex(isName) + 1);
  const at = after.findIndex((item) => !isName(item) && !PRONOUNS_OR_DEGREE.test(item));
  const isPlace = (item = '') => /\bcontact info$/i.test(item);
  const headline = isPlace(after[at]) || isPlace(after[at + 1]) ? '' : (after[at] ?? '');
  // Beside the name: where they work, then where they studied, each with its logo.
  let beside = '';
  for (let step = 0, box: Element | null = card; box && box !== main && step < 3; step += 1) {
    beside ||=
      [...box.querySelectorAll('a,button,li,[role="button"]')]
        .filter((item) => item.querySelector('img') && isShown(item))
        .map(words)
        .find(
          (item) => item && !isName(item) && !/\b(mutual|connections?|followers?)\b/i.test(item),
        ) ?? '';
    // Never into the parts under the top, which name other people and places.
    if (box.tagName === 'SECTION') break;
    box = box.parentElement;
  }
  return {
    headline: tidy(headline, 300),
    company: beside && beside.length <= 120 && !SCHOOL.test(beside) ? beside : '',
  };
}

/** The lines under "Experience". Empty when that part of the profile has not loaded yet. */
function experienceLines(): string[] {
  const main = document.querySelector('main') ?? document.body;
  const heading = [...main.querySelectorAll('h2,h3')].find((item) =>
    /^experience$/i.test(textOf(item, 100).trim()),
  );
  let part: Element | null = heading ?? null;
  for (let step = 0; part && part !== main && step < 6; step += 1, part = part.parentElement) {
    const lines = linesOf(part, 6000);
    if (lines.length < 4) continue;
    const under = lines.slice(lines.findIndex((item) => /^experience$/i.test(item)) + 1);
    const end = under.findIndex((item) => /^education$/i.test(item));
    return end === -1 ? under : under.slice(0, end);
  }
  return [];
}

function profilePage(url: URL): PageReading {
  const site = siteName(url);
  const address = profileOf(url.href);
  const titled = document.title.replace(/^\(\d+\+?\)\s*/, '').split(/\s+[|–-]\s+/);
  const name = nameIn(pick(document, 'main h1 | h1', 120) || (titled[0] ?? ''));
  const head = profileHead(name);
  const headline =
    pick(
      document,
      'main .text-body-medium.break-words | .top-card-layout__headline | main [data-generated-suggestion-target]',
      300,
    ) || head.headline;
  const [, employer = ''] =
    /^Current company:\s*(.+?)(?:\.\s|$)/i.exec(
      document.querySelector('[aria-label^="Current company"]')?.getAttribute('aria-label') ?? '',
    ) ?? [];
  const now = currentJobIn(experienceLines());
  const said = isPastInHeadline(headline) ? '' : companyInHeadline(headline);
  const company = tidy(employer, 120) || said || now.company || head.company;
  return {
    kind: 'profile',
    site,
    url: address,
    job: null,
    person: {
      name,
      title:
        (sameWords(now.company, company) && now.title) ||
        (isPastInHeadline(headline) ? '' : titleInHeadline(headline)),
      company,
      profileUrl: address,
      email: '',
    },
  };
}

export function readPage(address: string = location.href): PageReading {
  const url = new URL(address);
  const site = siteName(url);
  const nothing = (kind: 'unknown' | 'list' | 'off'): PageReading => ({
    ...{ kind, site, url: plainAddress(url), job: null, person: null },
  });
  // Before anything on the page is looked at.
  if (!READS_LINKEDIN && isOn(url, 'linkedin.com')) return nothing('off');
  const kind = kindByAddress(url);
  if (kind === 'profile') return profilePage(url);
  if (isOn(url, 'linkedin.com') && kind !== 'job') {
    return postPage(url) ?? nothing(kind === 'list' ? 'list' : 'unknown');
  }
  const job = jobPage(url);
  if (job === 'list') return nothing('list');
  if (!job) return nothing('unknown');
  return { kind: 'job', site, url: job.source.url, job, person: hirer() };
}
export type { PageReading } from './rules';
