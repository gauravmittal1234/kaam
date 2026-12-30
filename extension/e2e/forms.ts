/**
 * Small copies of the four sites' forms, for a company that does not exist. The names, ids and
 * classes are those of the public pages (30 December 2026). Naukri's are assumed: see
 * panel/apply/recipes/naukri.ts. They are served by the test under the sites' own addresses.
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
  /** Naukri only: the company takes applications on its own site. */
  'elsewhere',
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
};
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
  if (index === 0) drawer.innerHTML = '<div class="chatbot_Drawer" id="_xChatbotContainer"><ul></ul><div class="foot"></div></div>';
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

const FORMS: Record<RunnerSite, (variant: Variant) => string> = {
  ...{ greenhouse, lever, ashby, naukri },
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
  return FORMS[site](variant);
}
