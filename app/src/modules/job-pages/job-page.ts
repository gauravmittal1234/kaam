import { workText } from '@/lib/engagement';
import { moneyInWords } from '@/lib/rupees';
import { getConfig } from '@/lib/config';
import { nameOf as countryName } from '@/modules/roles/abroad';
import { html, longDay } from './html';
import { pathOf, ROOT, type Pages } from './pages';
import { caseStudyUrl, mark } from './parts';
import { descriptionHtml, jobPosting, type PostedJob } from './posted';
import { crumbData, crumbs, type PageOf } from './shell';
import type { Snapshot } from './snapshot';

/** "Remote in India", with the city where one is named. */
function remoteIn({ place, places }: PostedJob): string {
  const countries = [
    ...new Set(places.flatMap(({ country }) => (country ? countryName(country) : []))),
  ];
  if (countries.length === 0) return `Remote (${place})`;
  const where = `Remote in ${countries.join(' or ')}`;
  return places.some(({ town }) => town) ? `${where} (${place})` : where;
}

/** One role a company posted on Rolish, as it wrote it. */
export function jobPage(job: PostedJob, snapshot: Snapshot, pages: Pages): PageOf {
  const company = snapshot.companies.get(job.companyId);
  const logo = company?.logo ?? null;
  const path = pathOf.job(job.id, job.title);
  const trail: [string, string][] = [
    [ROOT, 'Open jobs'],
    [path, `${job.title}, ${job.companyName}`],
  ];
  const facts: [string, string | null][] = [
    ['Where', job.workMode === 'remote' ? remoteIn(job) : job.place],
    ['Work', workText(job)],
    ['Pay', job.pay ? moneyInWords(job.pay as never) : 'The company does not say'],
    ['Experience', job.experience],
    ['Skills', job.skills.join(', ')],
    ['Posted', longDay(job.postedAt.getTime())],
    ['Open until', `${longDay(job.validThrough.getTime())}, or until the company closes it`],
  ];
  const at = company && pages.all.has(pathOf.company(company)) ? pathOf.company(company) : null;
  const isPrivate = getConfig().invitedEmails !== null;
  const apply = html`<p class="oj-go">
    <a
      class="btn"
      href="${job.applyLink ?? caseStudyUrl(job.id)}"
      ${job.applyLink && html` rel="noopener nofollow"`}
      >${job.applyLink ? 'Apply at the company' : 'Apply on Rolish'}</a
    ><a class="oj-study" href="${caseStudyUrl(job.id)}" rel="nofollow"
      >Write a case study for this job</a
    >
  </p>`;
  const body = html`<article class="oj oj-one">
    <header class="oj-top">
      <div class="wrap">
        ${crumbs(trail)}
        <div class="oj-title">
          ${mark(company ?? { name: job.companyName, logo }, 56)}
          <h1>${job.title}</h1>
        </div>
        <p class="lede">
          ${at ? html`<a href="${at}">${job.companyName}</a>` : job.companyName}, ${job.place}
        </p>
        ${apply}
        <aside class="oj-card" aria-label="The job in short">
          <dl class="oj-known">
            ${facts.map(
              ([name, value]) =>
                value &&
                html`<div>
                  <dt>${name}</dt>
                  <dd>${value}</dd>
                </div>`,
            )}
          </dl>
        </aside>
      </div>
    </header>
    <div class="wrap oj-main">
      <section class="oj-words prose">
        <h2>About the job</h2>
        ${descriptionHtml(job.description)}
      </section>
      <p class="oj-plain">
        ${job.companyName} posted this job on Rolish itself, from a checked work
        email.${isPrivate && !job.applyLink && ' Rolish is in private testing, so you need an invite to sign in.'}
      </p>
    </div>
  </article>`;
  const data = jobPosting(job, logo);
  return {
    title: `${job.title} at ${job.companyName}, ${job.places[0]?.town ?? job.place} | Rolish`,
    description: `${job.companyName} is hiring: ${job.title}, ${[workText(job), job.place].filter(Boolean).join(', ')}.${job.pay ? ` Pay: ${moneyInWords(job.pay as never)}.` : ''} Posted by the company on Rolish.`,
    path,
    isListed: true,
    picture: `${ROOT}/files/share/job/${job.id}.png`,
    structured: [...(data ? [data] : []), crumbData(trail)],
    body,
  };
}
