# Job pages for search engines

Pages about real open jobs at `rolish.in/open-jobs`, for people who search on Google. Decisions 850 to 861. How to switch them on: `docs/SERVER.md`. Code: `app/src/modules/job-pages`.

## What there is

| Address                                | What it is                                                     | When it exists                             |
| -------------------------------------- | -------------------------------------------------------------- | ------------------------------------------ |
| `/open-jobs`                           | All open jobs by kind of work, city and company, with a search | Always                                     |
| `/open-jobs/product-manager`           | One kind of work across India                                  | 10 jobs, 3 companies, none with over 75%   |
| `/open-jobs/in/bengaluru`              | One city                                                       | The same                                   |
| `/open-jobs/product-manager/bengaluru` | Both                                                           | The same, and under 85% of the kind's jobs |
| `/open-jobs/companies/meesho`          | One company                                                    | 5 jobs in India, reviewed by us            |
| `/open-jobs/job/12-title`              | One role posted on Rolish                                      | The company agreed, and it is open         |
| `/open-jobs/report/2026-12`            | The month in numbers, with a CSV                               | 300 jobs at 20 companies                   |
| `/open-jobs/search`                    | Results of the search                                          | Always, never for search engines           |
| `/open-jobs/sitemap.xml`               | All of the above but search                                    | Always                                     |

On 30 December 2026, from a copy of the local data: 1,171 open jobs at 39 companies; 20 kinds, 5 cities, 28 pairs and 38 companies had a page.

## What each list says that a job board does not

When its jobs opened, who hires most, years and skills asked for with counts, how many state pay, how many are remote, how long they have been open, and what the companies say of themselves, linked to where they say it. All of it is counted from the jobs on the page, by fixed rules. No sentence is written to fill space.

## Google's rules, and what we do about them

Read on 30 December 2026. Read them again before changing anything here.

| Rule                                                                                                                                                                                                             | What we do                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [JobPosting](https://developers.google.com/search/docs/appearance/structured-data/job-posting): only on a page for one job, everything in it visible, a way to apply, no login to read, the employer's authority | Only roles posted on Rolish, with the company's agreement. Never on lists                                    |
| The same: title, description, datePosted, hiringOrganization and jobLocation with country are required; validThrough when it ends; TELECOMMUTE only when all of it is remote                                     | Tested in `job-pages.test.ts`. `directApply` is left out, because people sign in first                       |
| The same: expired postings must go                                                                                                                                                                               | 410 at once; 60 days at most                                                                                 |
| [Spam policies](https://developers.google.com/search/docs/essentials/spam-policies): doorways, scaled content, scraping without added value                                                                      | The thresholds above; no page that differs by a name; counts nobody else has; every job links to the company |
| [Carousels](https://developers.google.com/search/docs/appearance/structured-data/carousel): jobs are not among the types                                                                                         | No ItemList                                                                                                  |
| [Breadcrumbs](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb) and [datasets](https://developers.google.com/search/docs/appearance/structured-data/dataset)                      | On every page; on the report                                                                                 |
| [Sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap): `lastmod` only when true                                                                                         | The day a job came or closed, never today's date                                                             |
| [Crawling](https://developers.google.com/crawling/docs/crawl-budget) and [filters](https://developers.google.com/crawling/docs/faceted-navigation)                                                               | Search is closed in robots.txt; 304 for unchanged pages; 429 for whoever asks without end                    |
| [Helpful content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)                                                                                                               | Method and limits stand on every page                                                                        |

## Samples are never public

A company or role whose name says "fictional", or that stands at an address nobody can own (`.example`, `.test`, `example.com` and the like), is left out by the database query every page, count, report, sitemap and picture is made from: `app/src/modules/job-pages/fictional.ts`. The tests "sample companies and roles" hold it.

## What is weak

- 39 companies is a small part of the market, and 5 cities. The way to more pages is more job boards, not lower thresholds.
- Google may still see lists of other companies' jobs as thin. Watch "Crawled, currently not indexed" in Search Console. If most pairs end there, take the pairs away and keep kinds, cities and companies.
- Kinds of work and skills are read by rules and are sometimes wrong. "Python" in a line about the company counts as asked for.
- No job has closed in our records yet, so pages say how long jobs have been open and not how long they take to fill. That sentence appears by itself once 10 have closed.
- Google's Indexing API would tell it at once about roles that open and close. It needs a Google project and a person's yes. Not built.
