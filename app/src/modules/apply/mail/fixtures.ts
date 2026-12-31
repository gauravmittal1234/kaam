/**
 * Job emails written for our own tests, with companies that do not exist. They follow the general
 * shape of these emails as we know it. NONE IS A COPY OF A REAL ONE, and the parser has not been
 * tried on a real one yet.
 */

export const LINKEDIN_ALERT = `Your job alert for product manager in Bengaluru
30+ new jobs match your preferences.

Senior Product Manager
Tidewater Example
Bengaluru, Karnataka, India
This company is actively hiring
View job: https://www.linkedin.com/comm/jobs/view/3712345678/?trackingId=abc%3D%3D&refId=xyz&midToken=AQ-secret&trk=eml-job_alert

---------------------------------------------------------

Product Manager, Payments
Lantern Example Labs
Pune, Maharashtra, India
12 school alumni
View job: https://www.linkedin.com/comm/jobs/view/3712345679/?trackingId=def&midToken=AQ-secret

---------------------------------------------------------

See all jobs on LinkedIn: https://www.linkedin.com/comm/jobs/search?keywords=product&midToken=AQ-secret
Unsubscribe: https://www.linkedin.com/comm/psettings/email-unsubscribe?midToken=AQ-secret`;

export const NAUKRI_ALERT_HTML = `<html><head><style>.a{color:red}</style><title>Jobs</title></head><body>
<img src="https://track.example.test/open.gif" width="1" height="1">
<div>Hi Asha, 3 new jobs matching your profile</div>
<table><tr><td>
<a href="https://www.naukri.com/job-listings-senior-product-manager-tidewater-example-bengaluru-5-to-8-years-301226500123?src=jobalert&amp;sid=PERSON&amp;utm_source=mail"><b>Senior Product Manager</b></a>
<div>Tidewater Example</div><div>4.1 (120 Reviews)</div>
<span>5-8 Yrs</span><br><span>₹ 25-40 Lacs PA</span><br><span>Bengaluru</span>
<a href="https://www.naukri.com/job-listings-senior-product-manager-tidewater-example-bengaluru-5-to-8-years-301226500123?src=btn">Apply Now</a>
</td></tr><tr><td>
<a href="https://click.mailer.example/ls/click?url=https%3A%2F%2Fwww.naukri.com%2Fjob-listings-growth-manager-paperboat-example-mumbai-3-to-6-years-301226500124%3Fsid%3DPERSON">Growth Manager</a>
<div>Paperboat Example</div><div>3-6 Yrs</div><div>Not disclosed</div><div>Mumbai, Pune</div>
</td></tr><tr><td>
<a href="https://naukri.com.evil.example/job-listings-data-lead-bad-company-pune-3-to-6-years-301226500125">Data Lead</a>
<div>Bad Company</div><div>Pune</div>
</td></tr></table>
<a href="https://www.naukri.com/mnjuser/unsubscribe?u=PERSON">Unsubscribe</a>
<script>steal()</script></body></html>`;

export const INDEED_ALERT = `2 new product manager jobs in Bengaluru

Product Manager <https://in.indeed.com/rc/clk/dl?jk=0a1b2c3d4e5f6071&from=ja&qd=PERSON&tk=PERSON>
Tidewater Example - Bengaluru, Karnataka
₹20,00,000 - ₹30,00,000 a year
Just posted

Associate Product Manager <https://in.indeed.com/rc/clk/dl?jk=0a1b2c3d4e5f6072&from=ja&tk=PERSON>
Paperboat Example - Remote
Easily apply
3 days ago`;

/** No shape is known for this one: the general rules read it. */
export const OTHER_ALERT = `New jobs for you on Hirist

Backend Engineer
Lantern Example Labs
Hyderabad
3 - 6 yrs
https://www.hirist.tech/j/lantern-example-labs-backend-engineer-java-3-6-yrs-1412345?ref=alert

Platform Engineer
Tidewater Example
Remote
https://www.hirist.tech/j/tidewater-example-platform-engineer-4-8-yrs-1412346?ref=alert`;

/** Copied as plain text: the links are gone. */
export const NO_LINKS = `Instahyre
Opportunities picked for you

Product Designer
Paperboat Example
Bengaluru

Design Lead
Tidewater Example
Work from home

Warm regards,
Team Instahyre`;

export const LINKEDIN_RECEIPT = `Your application was sent to Tidewater Example

Senior Product Manager <https://www.linkedin.com/comm/jobs/view/3712345678/?midToken=AQ-secret>
Tidewater Example
Bengaluru, Karnataka, India
Applied on December 30, 2026

Jobs like this one
Product Lead <https://www.linkedin.com/comm/jobs/view/3712345999/?midToken=AQ-secret>
Another Example
Pune, Maharashtra, India`;

export const NAUKRI_RECEIPT = `Hi Asha,
Your application for Growth Manager at Paperboat Example has been successfully submitted.
Track it on Naukri: https://www.naukri.com/mnjuser/applyhistory`;
