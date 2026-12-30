/** Small pages with the structure that each kind of site uses, written for these tests. */
const long = (first: string) => `
<p>${first}</p>
<h3>What you will do</h3>
<ul><li>Own the roadmap for supply and work with sales every week.</li>
<li>Run experiments, read the numbers and write down what was learned.</li>
<li>Talk to ten customers a month.</li></ul>
<h3>Requirements</h3>
<ul><li>Strong SQL skills and experience with pricing.</li><li>Clear writing.</li></ul>`;
const page = (title: string, body: string, head = '') =>
  `<!doctype html><html><head><title>${title}</title>${head}</head><body>${body}</body></html>`;
const ld = (data: unknown, type = 'application/ld+json') =>
  `<script type="${type}">${JSON.stringify(data)}</script>`;
const posting = (more: object) => ({
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Senior Product Manager',
  hiringOrganization: { '@type': 'Organization', name: 'Brindlecart' },
  jobLocation: { '@type': 'Place', address: { addressLocality: 'Bengaluru' } },
  description: long('Brindlecart is hiring for its supply team.'),
  ...more,
});

export const PAGES = {
  naukri: {
    url: 'https://www.naukri.com/job-listings-senior-product-manager-brindlecart-bengaluru-5-to-8-years-301?src=x&sid=2',
    html: page(
      'Senior Product Manager - Bengaluru - Brindlecart - 5 to 8 years of experience',
      `<div class="styles_left-section-container__x"><header>
        <h1 class="styles_jd-header-title__r">Senior Product Manager</h1>
        <div class="styles_jd-header-comp-name__M"><a href="#">Brindlecart</a><span>4.1</span></div>
        <div class="styles_jhc__exp__k"><i></i><span>5 - 8 years</span></div>
        <div class="styles_jhc__salary__j"><span>30-45 Lacs P.A.</span></div>
        <div class="styles_jhc__loc___Du2H"><span><a href="#">Bengaluru</a></span></div></header>
        <section><h2>Job description</h2>
        <div class="styles_JDC__dang-inner-html__h">${long('Brindlecart is hiring for its supply team.')}</div></section>
        <aside><h2>Similar jobs</h2><a href="#">Product Lead</a></aside></div>`,
    ),
  },
  iimjobs: {
    url: 'https://www.iimjobs.com/j/brindlecart-senior-product-manager-supply-1500001?ref=cl',
    html: page(
      'Brindlecart - Senior Product Manager - Supply (5-8 yrs)',
      `<nav>Jobs Courses</nav><main><div class="a1"><h1>Brindlecart - Senior Product Manager - Supply (5-8 yrs)</h1>
        <div class="b2"><span>Location</span><span>Bangalore</span></div></div>
        <div class="c3"><h2>Job Description</h2><div>${long('We are hiring for our supply team.')}</div></div></main>
        <aside>Jobs you may like</aside>`,
      ld({ '@type': 'BreadcrumbList', itemListElement: [{ position: 1, item: { name: 'Jobs' } }] }),
    ),
  },
  careers: {
    url: 'https://careers.swiggy.com/roles/data-analyst?gh_jid=77&utm_source=x',
    html: page(
      'Data Analyst',
      '<h1>Data Analyst</h1><p>Open the full text below.</p>',
      ld(
        {
          '@graph': [
            { '@type': 'WebSite' },
            posting({
              title: 'Data Analyst',
              hiringOrganization: { name: 'Swiggy' },
              description:
                '&lt;p&gt;Work on delivery times.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Write SQL every day and explain it.&lt;/li&gt;&lt;/ul&gt;',
              baseSalary: {
                currency: 'INR',
                value: { minValue: 1800000, maxValue: 2500000, unitText: 'YEAR' },
              },
            }),
          ],
        },
        'application/ld&#x2B;json',
      ),
    ),
  },
  stale: {
    url: 'https://wellfound.com/jobs/900-designer',
    html: page(
      'Product Designer at Zepto',
      `<main><h1>Product Designer</h1><h2>About the job</h2><div>${long('Zepto needs a designer.')}</div></main>`,
      ld(posting({})),
    ),
  },
  list: {
    url: 'https://www.instahyre.com/search-jobs/',
    html: page(
      'Jobs in Bengaluru',
      '<h1>Jobs in Bengaluru</h1><h2>Senior Product Manager</h2><h2>Data Analyst</h2>',
      ld([posting({}), posting({ title: 'Data Analyst' })]),
    ),
  },
  linkedinJob: {
    url: 'https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4012345678&eBP=secret',
    html: page(
      '(3) Senior Product Manager | Brindlecart | LinkedIn',
      `<div class="list"><h3>Another job in the list</h3></div>
       <div class="jobs-search__job-details"><div class="job-details-jobs-unified-top-card__job-title"><h1>Senior Product Manager</h1></div>
       <div class="job-details-jobs-unified-top-card__company-name"><a href="/company/brindlecart">Brindlecart</a></div>
       <div class="job-details-jobs-unified-top-card__primary-description-container"><span class="tvm__text">Bengaluru, Karnataka, India</span><span class="tvm__text"> · 2 days ago</span></div>
       <div class="hirer-card__hirer-information"><a href="https://www.linkedin.com/in/Meera-Sample?mini=1"><span>Meera Sample</span></a><div>Head of Product at Brindlecart</div></div>
       <div id="job-details"><h2>About the job</h2>${long('Brindlecart is hiring for its supply team.')}</div></div>`,
    ),
  },
  // Its newer page, with no names on its parts and no h1. The list stands beside the job.
  linkedinNew: {
    url: 'https://www.linkedin.com/jobs/search-results/?currentJobId=4098765432&keywords=head%20of%20product',
    html: page(
      '(6) head of product Jobs | LinkedIn',
      `<main><div class="_a1"><div><a href="/jobs/view/4098765432/"><p>Head of Product, Lending</p></a><p>Brindlecart</p><p>Greater Delhi Area</p><p>Viewed</p></div>
        <div><a href="/jobs/view/4011111111/"><p>Product Lead</p></a><p>Zepto</p><p>Gurugram (On-site)</p><p>3 weeks ago · <span>Easy Apply</span></p></div></div>
       <div class="_b2"><div class="_c3"><div><a href="/company/brindlecart/life"><img alt=""></a><a href="/company/brindlecart/life">Brindlecart</a><button>More</button></div>
        <div><p><a href="/jobs/view/4098765432/">Head of Product, Lending</a><svg><title>Verified job</title></svg></p></div>
        <p><span>Greater Delhi Area</span> · <span>2 months ago</span> · <span>Over 100 people clicked apply</span></p><p>Responses managed off LinkedIn</p>
        <div><button><span>Remote</span></button><button><span>Full-time</span></button></div><a href="https://jobs.example/1">Apply</a></div>
        <div><h2>People you can reach out to</h2><p>Meera and others in your network</p></div>
        <div><h2>About the job</h2><p>${long('Brindlecart is hiring a leader for its lending team. 8+ years of experience.')}</p></div></div></main>`,
    ),
  },
  post: {
    url: 'https://www.linkedin.com/feed/update/urn:li:activity:7100000000000000001/?utm_source=share',
    html: page(
      'Meera Sample on LinkedIn',
      `<main><div data-urn="urn:li:activity:7100000000000000001">
        <a class="update-components-actor__meta-link" href="https://www.linkedin.com/in/meera-sample?mini=1">
          <span class="update-components-actor__title"><span aria-hidden="true">Meera Sample</span><span class="visually-hidden">Meera Sample</span></span></a>
        <span class="update-components-actor__description"><span aria-hidden="true">Head of Product at Brindlecart | Speaker</span></span>
        <div class="update-components-text">We are hiring a Senior Product Manager for supply in Bengaluru.<br><br>5-8 years, 30-45 LPA.<br>Send your resume to hiring@brindlecart.example with two lines on why.</div>
        <button>Like</button></div>
        <div class="comments">Interested! Please check my profile, I am a manager.</div></main>`,
    ),
  },
  feed: {
    url: 'https://www.linkedin.com/feed/',
    html: page(
      'Feed | LinkedIn',
      `<main><div data-id="urn:li:activity:7100000000000000005"><a href="https://www.linkedin.com/in/first-one">First One</a><p>A trip to Goa.</p></div>
        <div data-id="urn:li:activity:7100000000000000006"><a href="https://www.linkedin.com/in/second-one">Second One</a><p id="chosen">Looking for a Growth Manager at Zepto, Mumbai. DM me to apply.</p></div></main>`,
    ),
  },
  profile: {
    url: 'https://www.linkedin.com/in/Meera-Sample/?trk=secret',
    html: page(
      '(12) Meera Sample | LinkedIn',
      `<main><h1>Meera Sample</h1><div class="text-body-medium break-words">Head of Product at Brindlecart | Speaker</div>
        <button aria-label="Current company: Brindlecart. Click to skip to experience card">Brindlecart</button></main>`,
    ),
  },
  // The newer page: no h1, no names on its parts, and other people beside the profile.
  profileNew: {
    url: 'https://www.linkedin.com/in/meera-sample/',
    html: page(
      '(4) Meera Sample | LinkedIn',
      `<main><section><div><img alt=""></div><div class="_x"><div><h2>Meera Sample</h2><svg></svg><p>She/Her</p><p>· 2nd</p></div>
        <p>Management Trainee at Brindlecart</p><p>Shamli, Uttar Pradesh, India</p><p>·</p><p><a href="/in/meera-sample/overlay/contact-info/">Contact info</a></p>
        <p>441 connections</p><a href="/search"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">Harsh is a mutual connection</a><button>Accept</button></div>
        <div><button><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">Brindlecart</button><button><img alt="">A Sample Institute of Technology</button></div></section>
        <section><h2>Highlights</h2><p>Meera follows you</p></section></main>
       <aside><h2>More profiles for you</h2><p>Another One</p><p>Founder at Elsewhere Labs</p></aside>`,
    ),
  },
  // The line about them names no company: the job they have now does.
  profileJob: {
    url: 'https://www.linkedin.com/in/meera-sample/',
    html: page(
      'Meera Sample | LinkedIn',
      `<main><section><h2>Meera Sample</h2><p>Ex-PM at Elsewhere Labs | Building for small shops</p><p>Pune, India · <a href="#c">Contact info</a></p></section>
       <section><div><h2>Experience</h2></div><ul><li><p>Brindlecart</p><p>Full-time · 3 yrs 2 mos</p><ul><li><p>Group Product Manager</p><p>Jan 2025 - Present · 2 yrs</p></li><li><p>Product Manager</p><p>Nov 2023 - Jan 2025 · 1 yr 3 mos</p></li></ul></li></ul></section>
       <section><h2>Education</h2><p>A Sample Institute</p></section></main>`,
    ),
  },
  inbox: {
    url: 'https://mail.example.com/inbox?token=abc',
    html: page('Inbox', '<h1>Inbox</h1><p>Your bank statement is ready.</p>'),
  },
} as const;
