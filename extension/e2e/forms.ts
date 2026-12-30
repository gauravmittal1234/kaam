/**
 * Small copies of the sites' forms, for a company that does not exist. The names, ids and
 * classes are those of the public pages (30 December 2026). Naukri's are assumed: see
 *  panel/apply/recipes/naukri.ts. Those of LinkedIn and
 * Indeed are put together from what open-source projects say of them: see RECIPES.md. They are served by the test under the sites' own addresses.
 */
import type { RunnerSite } from '../panel/apply/contract';

export const VARIANTS = [
  'ok',
  /** A required question that nobody has answered. */
  'question',
  'captcha',
  /** The check comes only after the button was pressed. */
  'late-captcha',
  'sign-in',
  /** The page is not built the way the recipe knows it. */
  'changed',
  /** It takes the application and says nothing. */
  'silent',
  'limit',
  /** Yes or no, as two buttons without any field, which must be pressed. */
  'buttons',
  /** A letter that has to be attached as a second file. */
  'second-file',
  /** They applied to it on another day. */
  'already',
  /** The company takes applications on its own site, which we do not know. */
  'elsewhere',
  /** The same, and it is one of ours: in the same tab, or in a new one. */
  'follow',
  'follow-tab',
  /** The site takes a press only from a hand. */
  'hand',
  /** The site refuses an answer of theirs, and says so. */
  'refused',
  /** LinkedIn only: the window is in the part of the page that is shut off. */
  'shadow',
  /** LinkedIn only: a reminder about unsafe jobs comes first. */
  'reminder',
  /** Naukri only: the chat names the resume that goes with it, and it is an older one. */
  'other-resume',
  /** The form asks for no resume. */
  'no-resume',
  /** On a site whose form we do not know: one press sends it, without any form. */
  'one-press',
  /** The same: a sign-in comes before the form. */
  'sign-in-first',
] as const;
export type Variant = (typeof VARIANTS)[number];

export const QUESTION = 'Which city would you work from?';
export const NIGHTS = 'Can you work nights?';
export const CITIES = ['Bengaluru office', 'Pune office'];

const PATHS: Record<RunnerSite, string> = {
  greenhouse: 'https://job-boards.greenhouse.io/brindlecart/jobs/4100',
  lever: 'https://jobs.lever.co/brindlecart/2f1c/apply',
  ashby: 'https://jobs.ashbyhq.com/brindlecart/77aa/application',
  naukri: 'https://www.naukri.com/job-listings-senior-product-manager-brindlecart-1',
  linkedin: 'https://www.linkedin.com/jobs/view/4100200300',
  indeed: 'https://in.indeed.com/viewjob',
  foundit: 'https://www.foundit.in/job/senior-product-manager-brindlecart-41002003',
  shine: 'https://www.shine.com/jobs/senior-product-manager/brindlecart/41002003',
  timesjobs: 'https://www.timesjobs.com/job-detail/senior-product-manager-41002003',
  instahyre: 'https://www.instahyre.com/job-410020-senior-product-manager-at-brindlecart',
  hirist: 'https://www.hirist.tech/j/senior-product-manager-1410020',
  iimjobs: 'https://www.iimjobs.com/j/senior-product-manager-1410020',
  cutshort: 'https://cutshort.io/job/Senior-Product-Manager-Bengaluru-Brindlecart-a1b2',
  apna: 'https://apna.co/job/bengaluru/senior-product-manager-41002003',
  internshala: 'https://internshala.com/job/detail/senior-product-manager-41002003',
  wellfound: 'https://wellfound.com/jobs/4100200-senior-product-manager',
  workindia: 'https://www.workindia.in/jobs/senior-product-manager-41002003',
  glassdoor: 'https://www.glassdoor.co.in/job-listing/senior-product-manager-brindlecart',
};
export const COMPANY = 'https://careers.brindlecart.example/jobs/9';
export const YEARS = 'How many years have you worked with SQL?';
export const addressOf = (site: RunnerSite, variant: Variant) => `${PATHS[site]}?v=${variant}`;

const page = (body: string, script = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Senior Product Manager</title>
<style>body{font:16px system-ui;max-width:640px;margin:72px auto;padding:0 16px}
.field-wrapper,.phone-input>div,li,.ashby-application-form-field-entry{display:block;margin:12px 0}
[hidden]{display:none}[aria-pressed=true]{background:#1d4ed8;color:#fff}</style></head><body><h1>Senior Product Manager</h1>
<p>Brindlecart sells kitchen things to small shops in eleven cities. You would own how orders are placed, paid for and returned, with one designer and five engineers. In the first months you would talk to shop owners, find out where orders go wrong, and fix the two things that cost them the most time. You have spotted unusual activity in payments before, dealt with an account that was blocked by mistake, and know what a one-time code is for. We work from the office three days a week.</p>
${body}<script>
const sent = (data) => fetch('/sent' + location.search, { method: 'POST', body: JSON.stringify(data) });
${script}</script></body></html>`;

const CHALLENGE = `<iframe title="check" src="https://newassets.hcaptcha.com/captcha" width="400" height="500"></iframe>`;
const late = (then: string) => `
  const box = document.createElement('div');
  box.innerHTML = ${JSON.stringify(CHALLENGE + '<button id="person">I am a person</button>')};
  document.body.append(box);
  box.querySelector('#person').onclick = () => { box.remove(); ${then} };`;

/** What each site does once its own button is pressed. */
const after = (variant: Variant, send: string, done: string) =>
  variant === 'late-captcha'
    ? late(`${send}.then(() => { ${done} })`)
    : `${send}.then(() => { ${variant === 'silent' ? '' : done} });`;

function greenhouse(variant: Variant): string {
  const text = (id: string, label: string, type = 'text') => `
    <div class="field-wrapper"><div class="input-wrapper"><label id="${id}-label" for="${id}" class="label">${label}<span aria-hidden="true">*</span></label>
    <input id="${id}" class="input input__single-line" aria-required="true" type="${type}" maxlength="255"></div></div>`;
  const select = (id: string, label: string, options: string[], outer: string) => `
    <div class="${outer}"><div class="select"><label id="${id}-label" for="${id}" class="label select__label">${label}<span aria-hidden="true">*</span></label>
    <div class="select__control" data-options='${JSON.stringify(options)}'><div class="select__value-container"><div class="select__placeholder">Select...</div>
    <input class="select__input" id="${id}" type="text" role="combobox" aria-required="true" aria-labelledby="${id}-label"></div></div>
    <input required tabindex="-1" aria-hidden="true" class="requiredInput" value="" style="opacity:0;width:4px"></div></div>`;
  const body = `<form id="application-form" class="application--form">
    ${text('first_name', 'First Name')}${text('last_name', 'Last Name')}${text('email', 'Email')}
    <fieldset class="phone-input">${select('country', 'Country', ['India +91', 'Nepal +977', 'United States +1', 'Canada +1'], 'phone-input__country')}
      <div class="phone-input__phone"><label id="phone-label" for="phone" class="label">Phone<span aria-hidden="true">*</span></label>
      <div class="iti"><input type="search" class="iti__search-input" role="combobox"><input id="phone" class="input" type="tel" aria-required="true"></div></div></fieldset>
    <div class="field-wrapper"><div role="group" aria-labelledby="upload-label-resume" aria-required="true" class="file-upload">
      <div id="upload-label-resume" class="label upload-label">Resume/CV<span class="required">*</span></div>
      <button type="button">Attach</button><input id="resume" type="file"><p class="name"></p></div></div>
    ${select('question_1', 'What is your notice period?', ['15 days', '30 days', '60 days'], 'field-wrapper')}
    <div class="field-wrapper"><label for="question_2" class="label">LinkedIn Profile</label><input id="question_2" type="text" aria-required="false"></div>
    ${select('gender', 'Gender', ['Woman', 'Man'], 'field-wrapper')
      .replaceAll('aria-required="true"', 'aria-required="false"')
      .replace(/<input required[^>]*>/, '')
      .replace('<span aria-hidden="true">*</span>', '')}
    ${variant === 'question' ? select('question_3', QUESTION, CITIES, 'field-wrapper') : ''}
    ${variant === 'buttons' ? `<div class="field-wrapper"><label class="label">${NIGHTS}<span aria-hidden="true">*</span></label><div><button type="button">Yes</button><button type="button">No</button></div></div>` : ''}
    ${variant === 'second-file' ? '<div class="field-wrapper"><div role="group" aria-required="true" class="file-upload"><div class="label upload-label">Cover Letter<span class="required">*</span></div><input id="cover_letter" type="file"></div></div>' : ''}
    ${variant === 'captcha' ? CHALLENGE : '<iframe title="badge" src="https://www.google.com/recaptcha/enterprise/anchor" width="256" height="60"></iframe>'}
    <div class="application--submit"><button type="submit">Submit application</button></div></form>`;
  return page(
    body,
    `
const form = document.querySelector('#application-form');
resume.onchange = () => setTimeout(() => { form.querySelector('.name').textContent = resume.files[0].name; }, 200);
for (const control of form.querySelectorAll('.select__control')) {
  const input = control.querySelector('input');
  const close = () => control.querySelector('.select__menu')?.remove();
  input.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape') close();
    if (key !== 'ArrowDown' || control.querySelector('.select__menu')) return;
    const menu = document.createElement('div');
    menu.className = 'select__menu';
    for (const name of JSON.parse(control.dataset.options)) {
      const option = document.createElement('div');
      option.className = 'select__option';
      option.setAttribute('role', 'option');
      option.textContent = name;
      option.onclick = () => {
        control.querySelector('.select__placeholder,.select__single-value').outerHTML =
          '<div class="select__single-value">' + name + '</div>';
        control.parentElement.querySelector('.requiredInput')?.remove();
        close();
      };
      menu.append(option);
    }
    control.append(menu);
  });
}
form.onsubmit = (event) => {
  event.preventDefault();
  const data = { file: resume.files[0]?.name, size: resume.files[0]?.size };
  for (const it of form.querySelectorAll('input[id]:not([type=file],[role=combobox])')) data[it.id] = it.value;
  for (const it of form.querySelectorAll('.select__control')) data[it.querySelector('input').id] = it.querySelector('.select__single-value')?.textContent ?? '';
  ${after(variant, 'sent(data)', "location.assign(location.pathname + '/confirmation')")}
};`,
  );
}

function lever(variant: Variant): string {
  const text = (name: string, label: string, isRequired = true, type = 'text') => `
    <li class="application-question"><label><div class="application-label">${label}${isRequired ? '<span class="required">✱</span>' : ''}</div>
    <div class="application-field"><input type="${type}" name="${name}" ${isRequired ? 'required' : ''}></div></label></li>`;
  const choice = (name: string, label: string, options: string[]) => `
    <li class="application-question custom-question"><div><div class="application-label full-width multiple-choice"><div class="text">${label}<span class="required">✱</span></div></div>
    <div class="application-field required-field"><ul>${options.map((it) => `<li><label><input type="radio" name="${name}" value="${it}" required><span class="application-answer-alternative">${it}</span></label></li>`).join('')}</ul></div></div></li>`;
  const body = `<form id="application-form"><ul>
    <li class="application-question awli-application-row"><div class="application-label">LinkedIn profile</div><button type="button">Apply with LinkedIn</button></li>
    <li class="application-question resume"><label><div class="application-label">Resume/CV<span class="required">✱</span></div>
      <input id="resume-upload-input" name="resume" type="file"><span class="resume-upload-working" hidden>Analyzing resume...</span></label>
      <span class="resume-upload-oversize" hidden>Too big</span></li>
    ${text('name', 'Full name')}${text('email', 'Email', true, 'email')}${text('phone', 'Phone ')}
    <li class="application-question"><label><div class="application-label">Current location</div><div class="application-field">
      <input class="location-input" id="location-input" type="text" name="location"><input id="selected-location" type="hidden" name="selectedLocation">
      <div class="dropdown-container"><div class="dropdown-results"></div></div></div></label></li>
    ${text('org', 'Current company ')}${text('urls[LinkedIn]', 'LinkedIn URL', false)}</ul>
    <ul>${choice('cards[0df5][field0]', 'What is your notice period?', ['15 days', '30 days', '60 days'])}
    ${variant === 'question' ? choice('cards[0df5][field1]', QUESTION, CITIES) : ''}
    ${variant === 'buttons' ? `<li class="application-question"><div class="application-label"><div class="text">${NIGHTS}<span class="required">✱</span></div></div><div class="application-field"><button type="button">Yes</button><button type="button">No</button></div></li>` : ''}
    ${variant === 'second-file' ? '<li class="application-question"><div class="application-label">Cover letter<span class="required">✱</span></div><input type="file" name="cover"></li>' : ''}</ul>
    ${variant === 'captcha' ? CHALLENGE : ''}
    <button id="btn-submit" type="button" data-qa="btn-submit">Submit application</button></form>`;
  return page(
    body,
    `
const form = document.querySelector('#application-form');
const working = form.querySelector('.resume-upload-working');
document.querySelector('#resume-upload-input').onchange = () => {
  working.hidden = false;
  // It reads the resume and fills in what it thinks it found.
  setTimeout(() => { form.elements.name.value = 'Curriculum Vitae'; working.hidden = true; }, 500);
};
const place = document.querySelector('#location-input');
place.addEventListener('keydown', () => setTimeout(() => {
  const results = form.querySelector('.dropdown-results');
  results.innerHTML = '';
  for (const name of ['Bengaluru, Karnataka, India', 'Bengal, India']) {
    const option = document.createElement('div');
    option.className = 'dropdown-location';
    option.textContent = name;
    option.onmousedown = () => { place.value = name; document.querySelector('#selected-location').value = name; results.innerHTML = ''; };
    results.append(option);
  }
}, 150));
document.querySelector('#btn-submit').onclick = () => {
  if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  data.file = data.resume.name; delete data.resume;
  ${after(variant, 'sent(data)', "location.assign('/brindlecart/2f1c/thanks')")}
};`,
  );
}

function ashby(variant: Variant): string {
  const A = 'ashby-application-form';
  const entry = (path: string, title: string, field: string, isRequired = true) => `
    <div class="_fieldEntry_1jx ${A}-field-entry" data-field-path="${path}"><label class="_heading_f7 ${isRequired ? '_required_f7' : ''} ${A}-question-title" for="${path}">${title}</label>${field}</div>`;
  const text = (path: string, title: string, type = 'text', isRequired = true) =>
    entry(
      path,
      title,
      `<input id="${path}" name="${path}" type="${type}" ${isRequired ? 'required' : ''}>`,
      isRequired,
    );
  const radio = (path: string, title: string, options: string[]) =>
    entry(
      path,
      title,
      `<div class="${A}-input-radio-group">${options.map((it, index) => `<div class="${A}-input-radio-group-option"><input type="radio" id="${path}-${index}" name="${path}" value="${it}" required><label for="${path}-${index}">${it}</label></div>`).join('')}</div>`,
    );
  const yesNo = (path: string, title: string) =>
    entry(
      path,
      title,
      `<div class="${A}-input-yesno"><button type="button" class="${A}-input-yesno-option" data-option="yes" aria-pressed="false">Yes</button><button type="button" class="${A}-input-yesno-option" data-option="no" aria-pressed="false">No</button></div>`,
    );
  const body = `<div class="${A}-autofill-pane"><h3>Autofill from resume</h3><input type="file" id="autofill"></div>
    <div class="${A}-container">
    ${text('_systemfield_name', 'Name')}${text('_systemfield_email', 'Email', 'email')}${text('6f9c', 'Phone number', 'tel')}
    ${entry('_systemfield_resume', 'Resume', `<div class="${A}-input-file"><input type="file" id="_systemfield_resume" required><p class="here"></p></div>`)}
    ${text('21ee', 'LinkedIn&nbsp; Url', 'text', false)}
    ${yesNo('9d3a', 'Are you willing to relocate?')}
    ${radio('aa01', 'What is your notice period?', ['15 days', '30 days', '60 days'])}
    ${variant === 'question' ? radio('aa02', QUESTION, CITIES) : ''}
    ${variant === 'buttons' ? yesNo('9d3b', NIGHTS) : ''}
    ${variant === 'second-file' ? entry('cc01', 'Cover letter', `<div class="${A}-input-file"><input type="file" id="cc01" required></div>`) : ''}
    ${variant === 'captcha' ? CHALLENGE : ''}
    <button class="${A}-submit-button"><span>Submit Application</span></button></div>`;
  return page(
    body,
    `
const box = document.querySelector('.${A}-container');
document.querySelector('#autofill').onchange = () => { document.querySelector('#_systemfield_name').value = 'Wrong box'; };
document.querySelector('#_systemfield_resume').onchange = ({ target }) => setTimeout(() => {
  box.querySelector('.here').innerHTML = '<span class="${A}-input-file-item-name">' + target.files[0].name + '</span><button type="button" class="${A}-input-file-item-delete">Delete</button>';
}, 300);
for (const option of box.querySelectorAll('.${A}-input-yesno-option')) option.onclick = () => {
  for (const it of option.parentElement.children) it.setAttribute('aria-pressed', String(it === option));
};
box.querySelector('.${A}-submit-button').onclick = () => {
  const data = { file: document.querySelector('#_systemfield_resume').files[0]?.name, relocate: box.querySelector('[aria-pressed=true]')?.dataset.option };
  for (const it of box.querySelectorAll('input:not([type=file])')) if (it.type !== 'radio' || it.checked) data[it.name] = it.value;
  ${after(variant, 'sent(data)', `box.outerHTML = '<div class="${A}-success-container"><h2>Success</h2><p>Your application was successfully submitted.</p></div>'`)}
};`,
  );
}

/** Assumed, not seen. */
function naukri(variant: Variant): string {
  if (variant === 'elsewhere') {
    return page('<button id="company-site-button">Apply on company site</button>');
  }
  if (variant === 'follow-tab') {
    return page(
      '<button id="company-site-button">Apply on company site</button>',
      `document.querySelector('#company-site-button').onclick = () => window.open(${JSON.stringify(addressOf('greenhouse', 'ok'))});`,
    );
  }
  if (variant === 'already') return page('<button id="already-applied" disabled>Applied</button>');
  const asked = [
    { question: 'What is your notice period?', options: ['15 days', '30 days', '60 days'] },
    { question: 'What is your current company?', options: [] },
    ...(variant === 'question' ? [{ question: QUESTION, options: CITIES }] : []),
  ];
  const body = `<div class="apply-button-container"><button id="apply-button">Apply</button></div>
    ${variant === 'captcha' ? CHALLENGE : ''}
    <section class="similar-jobs"><h2>Similar jobs</h2><button>Apply</button></section><div id="drawer"></div>`;
  return page(
    body,
    `
const asked = ${JSON.stringify(asked)};
const data = {};
const done = () => { document.querySelector('.apply-button-container').innerHTML =
  '<div class="apply-status-header"><span class="apply-message">You have successfully applied to Senior Product Manager</span></div>'; };
const finish = () => { drawer.innerHTML = ''; ${after(variant, 'sent(data)', 'done()')} };
const ask = (index) => {
  const it = asked[index];
  if (!it) return finish();
  if (index === 0) drawer.innerHTML = '<div class="chatbot_Drawer" id="_xChatbotContainer">${variant === 'other-resume' ? '<p>Meera_Old_CV.pdf</p>' : ''}<ul></ul><div class="foot"></div></div>';
  drawer.querySelector('ul').insertAdjacentHTML('beforeend', '<li class="chatbot_ListItem botItem"><div class="botMsg msg">' + it.question + '</div></li>');
  const foot = drawer.querySelector('.foot');
  foot.innerHTML = (it.options.length
    ? '<div class="singleselect-radiobutton-container">' + it.options.map((name, n) => '<input class="ssrc__radio" type="radio" name="r" id="r' + n + '" value="' + name + '"><label class="ssrc__label" for="r' + n + '">' + name + '</label>').join('') + '</div>'
    : '<div class="chatbot_InputContainer"><div class="textArea" contenteditable="true" style="min-height:24px;border:1px solid"></div></div>')
    + '<div class="send disabled"><div class="sendMsg" role="button">Save</div></div>';
  const send = foot.querySelector('.send');
  foot.oninput = () => { send.className = 'send'; };
  foot.querySelector('.sendMsg').onclick = () => {
    if (send.className !== 'send') return;
    data[it.question] = foot.querySelector('input:checked')?.value ?? foot.querySelector('.textArea').textContent;
    setTimeout(() => ask(index + 1), 200);
  };
};
document.querySelector('#apply-button').onclick = () => setTimeout(() => ask(0), 300);`,
  );
}

/** LinkedIn's Easy Apply. Put together from open-source projects, not seen by us. */
function linkedin(variant: Variant): string {
  const job = 'Senior Product Manager at Brindlecart';
  if (variant === 'elsewhere' || variant === 'follow') {
    const to = variant === 'follow' ? addressOf('greenhouse', 'ok') : COMPANY;
    return page(
      `<a href="${to}" aria-label="Apply to ${job} on company website"><span>Apply</span></a>`,
    );
  }
  if (variant === 'already') return page('<div><span>Applied 3 days ago</span></div>');
  const block = (inner: string) => `<div data-test-form-element>${inner}</div>`;
  const text = (id: string, label: string, value = '') =>
    block(
      `<label for="${id}">${label}</label><input id="${id}" type="text" value="${value}" required><div class="wrong"></div>`,
    );
  const radio = (id: string, label: string, options: string[]) =>
    block(
      `<fieldset data-test-form-builder-radio-button-form-component="true"><legend><span><span aria-hidden="true">${label}</span><span class="visually-hidden">${label}</span></span><span class="visually-hidden">Required</span></legend>${options
        .map(
          (it, n) =>
            `<div><input type="radio" id="${id}-${n}" name="${id}" value="${it}" required><label for="${id}-${n}">${it}</label></div>`,
        )
        .join('')}</fieldset>`,
    );
  const select = (id: string, label: string, options: string[], chosen = '') =>
    block(
      `<label for="${id}">${label}</label><select id="${id}" required><option value="Select an option">Select an option</option>${options
        .map((it) => `<option ${it === chosen ? 'selected' : ''}>${it}</option>`)
        .join('')}</select>`,
    );
  const steps = [
    `<h3>Contact info</h3>${select('email', 'Email address', ['meera@example.com', 'old@example.com'], 'old@example.com')}
     ${select('x-phoneNumber-country', 'Phone country code', ['British Indian Ocean Territory (+246)', 'India (+91)', 'United States (+1)'])}
     ${text('x-phoneNumber-nationalNumber', 'Mobile phone number')}`,
    ...(variant === 'no-resume'
      ? []
      : [
          `<h3>Resume</h3><div class="jobs-document-upload__container"><label for="jobs-document-upload-file-input-upload-resume">Upload resume</label>
     <input id="jobs-document-upload-file-input-upload-resume" name="file" type="file"></div>
     <div class="cards"><div class="jobs-document-upload-redesign-card__container jobs-document-upload-redesign-card__container--selected"><h3>Old-Resume.pdf</h3><input type="radio" name="resume" checked></div></div>`,
        ]),
    `<h3>Additional questions</h3>${radio('q1', 'What is your notice period?', ['15 days', '30 days', '60 days'])}
     ${text('years', YEARS, '4')}
     ${block(`<label for="city">City</label><input id="city" type="text" role="combobox" aria-autocomplete="list" aria-controls="places" required><div role="listbox" id="places"></div>`)}
     ${variant === 'question' ? radio('q2', QUESTION, CITIES) : ''}
     ${variant === 'buttons' ? `<div data-test-form-element><label>${NIGHTS}<span aria-hidden="true">*</span></label><button type="button">Yes</button><button type="button">No</button></div>` : ''}
     ${variant === 'second-file' ? '<div class="jobs-document-upload__container"><label for="cover">Cover letter</label><input id="cover" name="cover" type="file" required></div>' : ''}`,
    `<h3>Review your application</h3><p>The employer will also receive a copy of your profile.</p>
     <input id="follow-company-checkbox" type="checkbox" checked><label for="follow-company-checkbox">Follow Brindlecart</label>`,
  ];
  const body = `<button aria-label="Easy Apply filter.">Easy Apply</button>
    <button class="jobs-apply-button" aria-label="Easy Apply to ${job}"><span>Easy Apply</span></button>
    ${variant === 'captcha' ? CHALLENGE : ''}
    <aside><button aria-label="Easy Apply to Chef at Another Place">Easy Apply</button></aside><div id="interop-outlet"></div>`;
  return page(
    body,
    `
const steps = ${JSON.stringify(steps)};
const outlet = document.querySelector('#interop-outlet');
const root = ${variant === 'shadow'} ? outlet.attachShadow({ mode: 'open' }) : outlet;
const data = {};
const show = (html) => { root.innerHTML = html; };
const keep = () => {
  for (const it of root.querySelectorAll('input,select')) {
    if (it.type === 'file') { if (it.files[0]) data[it.id === 'cover' ? 'cover' : 'file'] = it.files[0].name; }
    else if (it.name === 'resume') { if (it.checked) data.chosen = it.parentElement.querySelector('h3').textContent; }
    else if (it.type === 'radio') { if (it.checked) data[it.name] = it.value; }
    else if (it.type === 'checkbox') data.follow = it.checked;
    else data[it.id] = it.value;
  }
};
const open = (index) => {
  const last = index === steps.length - 1;
  const [aria, words] = last ? ['Submit application', 'Submit application'] : index === steps.length - 2 ? ['Review your application', 'Review'] : ['Continue to next step', 'Next'];
  show('<style>.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden}dialog{position:static}</style><div role="dialog" aria-labelledby="t"><button aria-label="Dismiss">x</button><h2 id="t">Apply to Brindlecart</h2><progress max="100" value="' + index * 30 + '" aria-valuenow="' + index * 30 + '"></progress><form onsubmit="return false">' + steps[index] + '</form><button id="go" aria-label="' + aria + '"><span>' + words + '</span></button></div>');
  const file = root.querySelector('input[name=file]');
  if (file) file.onchange = () => setTimeout(() => {
    const cards = root.querySelector('.cards');
    for (const it of cards.children) it.classList.remove('jobs-document-upload-redesign-card__container--selected');
    cards.insertAdjacentHTML('afterbegin', '<div class="jobs-document-upload-redesign-card__container jobs-document-upload-redesign-card__container--selected"><h3></h3><input type="radio" name="resume" checked></div>');
    cards.querySelector('h3').textContent = file.files[0].name;
  }, 300);
  const city = root.querySelector('#city');
  if (city) city.oninput = () => setTimeout(() => {
    const places = root.querySelector('#places');
    places.innerHTML = '';
    for (const name of city.value ? ['Bengaluru, Karnataka, India', 'Bengaluru Rural, Karnataka, India'] : []) {
      const it = document.createElement('div');
      it.setAttribute('role', 'option');
      it.textContent = name;
      it.onclick = () => { city.value = name; places.innerHTML = ''; };
      places.append(it);
    }
  }, 150);
  root.querySelector('#go').onclick = (event) => {
    if (${variant === 'hand'} && !event.isTrusted) return;
    if (${variant === 'refused'} && root.querySelector('#years')) {
      root.querySelector('#years + .wrong').innerHTML = '<div class="artdeco-inline-feedback--error" role="alert">Enter a whole number between 5 and 99</div>';
      return;
    }
    keep();
    if (!last) return setTimeout(() => open(index + 1), 200);
    ${after(variant, 'sent(data)', `show('<div role="dialog"><h2>Application sent</h2><p>Your application was sent to Brindlecart!</p><button>Done</button></div>')`)}
  };
};
document.querySelector('.jobs-apply-button').onclick = () => setTimeout(() => {
  if (${variant !== 'reminder'}) return open(0);
  show('<div role="dialog"><h2>Job search safety reminder</h2><button>Continue applying</button></div>');
  root.querySelector('button').onclick = (event) => { if (event.isTrusted) open(0); };
}, 200);`,
  );
}

const INDEED = 'https://smartapply.indeed.com/beta/indeedapply/form';
/** The job on Indeed. Put together from open-source projects, not seen by us. */
function indeed(variant: Variant): string {
  if (variant === 'elsewhere') {
    return page(`<a href="${COMPANY}"><span>Apply on company site</span></a>`);
  }
  if (variant === 'follow') {
    return page(`<a href="${addressOf('lever', 'ok')}">Apply on company site</a>`);
  }
  if (variant === 'already') return page('<button disabled>Applied</button>');
  return page(
    `<button id="indeedApplyButton" data-testid="viewjob-indeed-apply">Apply now</button>${variant === 'captcha' ? CHALLENGE : ''}`,
    `document.querySelector('#indeedApplyButton').onclick = () => location.assign('${INDEED}/contact-info?v=${variant}');`,
  );
}
/** Its form: a page for each step. */
function indeedStep(url: URL): string | null {
  const variant = VARIANTS.find((it) => it === url.searchParams.get('v'));
  const here = url.pathname.split('/form/')[1] ?? '';
  if (!variant) return null;
  if (here === 'post-apply')
    return page('<main><h1>Your application has been submitted!</h1></main>');
  const text = (id: string, label: string, value = '') =>
    `<div><label for="${id}">${label} *</label><input id="${id}" name="${id}" value="${value}" required></div>`;
  const radio = (id: string, label: string, options: string[]) =>
    `<fieldset><legend>${label} *</legend>${options
      .map(
        (it) => `<label><input type="radio" name="${id}" value="${it}"><span>${it}</span></label>`,
      )
      .join('')}</fieldset>`;
  const steps: [string, string][] = [
    [
      'contact-info',
      `<h1>Add your contact information</h1>${text('first', 'First name', 'M')}${text('last', 'Last name')}${text('email', 'Email', 'meera@example.com')}${text('phone', 'Phone number')}`,
    ],
    ...(variant === 'no-resume'
      ? []
      : ([
          [
            'resume-selection',
            '<h1>Add a resume for the employer</h1><div class="cards"><div><input type="radio" name="resume" checked><span>Old-Resume.pdf</span></div></div><label>Upload a resume<input type="file" name="file"></label>',
          ],
        ] as [string, string][])),
    ['resume-module/profile-skills', '<h1>Add skills to your profile</h1><button>Skip</button>'],
    [
      'questions/1',
      `<h1>Answer these questions from the employer</h1>${radio('q1', 'What is your notice period?', ['15 days', '30 days', '60 days'])}
      ${text('years', YEARS, '4')}<div class="wrong"></div>
      ${variant === 'question' ? radio('q2', QUESTION, CITIES) : ''}
      ${variant === 'buttons' ? `<div><label>${NIGHTS}<span aria-hidden="true">*</span></label><button type="button">Yes</button><button type="button">No</button></div>` : ''}
      ${variant === 'second-file' ? '<div><label for="cover">Cover letter *</label><input id="cover" type="file" required></div>' : ''}`,
    ],
    ['review-module', '<h1>Please review your application</h1><p>Meera Sample</p>'],
  ];
  const index = steps.findIndex(([path]) => path === here);
  const step = steps[index];
  if (!step) return null;
  const isLast = index === steps.length - 1;
  const next = isLast
    ? '<button data-testid="submit-application-button">Submit your application</button>'
    : '<button data-testid="continue-button">Continue</button>';
  return page(
    `<main>${step[1]}<button data-testid="hp-continue-button-1" style="opacity:0;position:absolute;left:-9999px">Continue</button>${next}</main>`,
    `
const data = JSON.parse(sessionStorage.getItem('data') ?? '{}');
const go = (path) => location.assign('${INDEED}/' + path + '?v=${variant}');
document.querySelector('[data-testid^=hp-]').onclick = () => sent({ bot: true });
const file = document.querySelector('input[name=file]');
if (file) file.onchange = () => setTimeout(() => {
  document.querySelector('.cards').insertAdjacentHTML('afterbegin', '<div><input type="radio" name="resume"><span></span></div>');
  document.querySelector('.cards span').textContent = file.files[0].name;
}, 300);
const button = document.querySelector('[data-testid=continue-button],[data-testid=submit-application-button]');
button.onclick = (event) => {
  if (${variant === 'hand'} && !event.isTrusted) return;
  if (${isLast}) {
    if (!event.isTrusted) return sent({ byScript: true });
    ${after(variant, 'sent(data)', "go('post-apply')")}
    return;
  }
  if (${variant === 'refused'} && document.querySelector('#years')) {
    document.querySelector('#years').setAttribute('aria-invalid', 'true');
    document.querySelector('.wrong').textContent = 'Enter 5 or more';
    return;
  }
  for (const it of document.querySelectorAll('input:not([type=file])')) {
    if (it.name === 'resume') { if (it.checked) data.chosen = it.parentElement.textContent; }
    else if (it.type !== 'radio' || it.checked) data[it.name] = it.value;
  }
  sessionStorage.setItem('data', JSON.stringify(data));
  setTimeout(() => go('${steps[index + 1]?.[0] ?? ''}'), 200);
};
const skip = [...document.querySelectorAll('button')].find((it) => it.textContent === 'Skip');
if (skip) skip.onclick = () => go('${steps[index + 1]?.[0] ?? ''}');`,
  );
}

/**
 * A portal nobody has described to us. It is made up: a search box and a mail form that are not
 * for the job, then a window in two steps. It stands for all the sites that are only helped.
 */
const APPLY_WINDOW = `<div role="dialog" aria-modal="true"><form id="apply-form">
<div id="step-1">
<p><label>Full name <input name="who"></label></p>
<p><label>Email <input name="mail" type="email" value="account@example.com"></label></p>
<p><label for="mob">Mobile number</label> <span>+91</span> <input id="mob" name="mob" type="tel" maxlength="10"></p>
<p><label>Current location <input name="place"></label></p>
<p><label>Resume <input name="cv" type="file" accept=".pdf,.doc"></label></p>
<p><label>Photo <input name="photo" type="file" accept="image/*"></label></p>
<button type="button" id="next">Next</button></div>
<div id="step-2" hidden>
<p><label>Notice period <select name="notice"><option value="">Select</option><option>15 days</option><option>1 month</option><option>2 months</option></select></label></p>
<p><label>Current CTC (in lakhs) <input name="ctc"></label></p>
<p><label>Expected salary <input name="want"></label></p>
<p><label>Gender <select name="gender"><option value="">Select</option><option>Woman</option><option>Man</option></select></label></p>
<p><label>Cover letter <textarea name="letter"></textarea></label></p>
<button type="submit">Submit</button></div></form></div>`;
const APPLY_SCRIPT = `
const form = document.querySelector('#apply-form');
form.querySelector('#next').onclick = () => {
  form.querySelector('#step-1').hidden = true;
  form.querySelector('#step-2').hidden = false;
};
form.onsubmit = (event) => {
  event.preventDefault();
  const data = Object.fromEntries([...new FormData(form)].map(([key, it]) => [key, it instanceof File ? it.name : it]));
  sent({ ...data, isByHand: true });
  form.closest('[role=dialog]').remove();
};`;
export const HELP_FORM = '/apply-here';
function portal(variant: Variant): string {
  const acts: Partial<Record<Variant, string>> = {
    'one-press': 'sent({ isByHand: true }); event.target.remove();',
    'follow-tab': `window.open('${HELP_FORM}?v=ok');`,
    follow: `location.assign('${addressOf('greenhouse', 'ok')}');`,
    'sign-in-first': `document.querySelector('#window').innerHTML = '<form><h2>Sign in</h2><label>Email <input type="email" name="login"></label><label>Password <input type="password"></label><button type="button" id="in">Sign in</button></form>'; document.querySelector('#in').onclick = open;`,
  };
  return page(
    `<header><form role="search"><label>Location <input name="where"></label><button>Search</button></form></header>
<button id="apply">Apply now</button>
<form id="alerts"><p>Get job alerts by email</p><label>Email <input type="email" name="alert"></label><button type="button">Send me jobs</button></form>
<div id="window"></div><template id="form">${APPLY_WINDOW}</template>${variant === 'captcha' ? CHALLENGE : ''}`,
    `const open = () => {
  document.querySelector('#window').replaceChildren(document.querySelector('#form').content.cloneNode(true));
  ${APPLY_SCRIPT}
};
document.querySelector('#apply').onclick = (event) => { ${acts[variant] ?? 'open();'} };`,
  );
}

const FORMS: Partial<Record<RunnerSite, (variant: Variant) => string>> = {
  ...{ greenhouse, lever, ashby, naukri, linkedin, indeed },
};

/** The page at an address, or null when the copies have none there. */
export function pageAt(address: string): string | null {
  const url = new URL(address);
  if (url.pathname.endsWith('/confirmation')) {
    return page(
      '<div class="confirmation"><h2>Thank you for applying.</h2><p>Your application has been received.</p></div>',
    );
  }
  if (url.pathname.endsWith('/thanks')) {
    return page('<h3 data-qa="msg-submit-success">Application submitted!</h3>');
  }
  if (address === COMPANY) return page('<button>Apply here</button>');
  if (url.pathname === HELP_FORM) return page(APPLY_WINDOW, APPLY_SCRIPT);
  if (url.hostname === 'smartapply.indeed.com') return indeedStep(url);
  const site = (Object.keys(PATHS) as RunnerSite[]).find(
    (key) => PATHS[key] === `${url.origin}${url.pathname}`,
  );
  const variant = VARIANTS.find((it) => it === url.searchParams.get('v'));
  if (!site || !variant) return null;
  if (variant === 'sign-in') {
    return page(
      '<form><h2>Sign in</h2><label>Email <input type="email"></label><label>Password <input type="password"></label><button>Sign in</button></form>',
    );
  }
  if (variant === 'changed') {
    return page(
      '<form id="new-form"><label>Your name <input name="who"></label><button>Send it</button></form>',
    );
  }
  if (variant === 'limit') {
    return page('<div role="alert">Your daily quota has been expired. Come back tomorrow.</div>');
  }
  return (FORMS[site] ?? portal)(variant);
}
