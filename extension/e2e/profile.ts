/**
 * Our own copy of the resume part of a Naukri profile. NOT SEEN: the ids and classes are those that
 * public projects name (see RECIPES.md), the words around them are ours. The site under test keeps
 * what is on the profile, so that loading the page again shows what was really kept.
 */
import type { Route } from '@playwright/test';
import { PROFILE_URL } from '../panel/apply/resume-page';

export type ProfileKind =
  /** Takes the file, says so, and keeps it. */
  | 'ok'
  /** Keeps it and says nothing. */
  | 'quiet'
  /** Says nothing, and shows the old one still. */
  | 'ignores'
  /** Says that it took it, and shows the old one after loading again. */
  | 'forgets'
  | 'refuses'
  | 'sign-in'
  | 'code'
  | 'warning'
  /** No field that we know. */
  | 'changed'
  /** Built without the ids: only words and what stands together. */
  | 'words-only';
export interface Profile {
  kind: ProfileKind;
  fileName: string;
  date: string;
  /** Every file that was given to it, in order. */
  uploads: { name: string; size: number }[];
  /** Called when it has been given a file. */
  given?: () => void;
  /** What was asked of anything else on the profile. It has to stay empty. */
  touched: string[];
}
export const today = () =>
  new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export const newProfile = (kind: ProfileKind = 'ok'): Profile => ({
  ...{ kind, fileName: 'Meera_CV_2024.pdf', date: 'Sep 14, 2025', uploads: [], touched: [] },
});

const html = ({ kind, fileName, date }: Profile): string => {
  if (kind === 'sign-in') {
    return '<h1>Login</h1><form><input type="text" placeholder="Email"><input type="password"></form>';
  }
  if (kind === 'code') return '<h1>Check</h1><label>OTP <input name="otp"></label>';
  if (kind === 'warning') return '<div role="alert">Unusual activity on your account</div>';
  const isPlain = kind === 'words-only';
  const field =
    kind === 'changed'
      ? '<button type="button">Manage documents</button>'
      : isPlain
        ? '<input type="button" value="Update resume"><input type="file" hidden>'
        : '<input type="button" value="Update resume" class="dummyUpload"><input type="file" id="attachCV" class="fileUpload" hidden>';
  return `<style>body{font:15px/1.5 system-ui;margin:32px;max-width:760px}section{border:1px solid #ddd;border-radius:12px;padding:16px;margin:12px 0}[hidden]{display:none}</style>
<header><h1>Meera Sample</h1><p>Profile last updated - Today</p>
<label>Photo <input type="file" id="photo" accept="image/*"></label></header>
<section class="headline"><h2>Resume headline</h2><p>Six years in payments</p><button type="button" class="edit" data-what="headline">Edit</button></section>
<section class="cv"><div class="widgetHead"><span class="widgetTitle">Resume</span></div>
<div class="attachCV"><div class="resume-name-inline"><div class="truncate exten">${fileName}</div></div>
<div class="updateOn">Uploaded on ${date}</div><button type="button" class="edit" data-what="delete">Delete</button></div>
<div class="uploadBtn">${field}</div></section>
<section><h2>Projects</h2><p>Checkout report.docx, Mar 2, 2024</p><button type="button" class="edit" data-what="project">Edit</button></section>
<div class="messages"></div>
<script>
for (const it of document.querySelectorAll('.edit,#photo')) it.addEventListener('click', () => fetch('/touched', { method: 'POST', body: JSON.stringify({ what: it.dataset.what ?? it.id }) }));
const input = document.querySelector('.uploadBtn input[type=file]');
if (input) input.onchange = async () => {
  const [file] = input.files;
  await fetch('/profile-upload', { method: 'POST', body: JSON.stringify({ name: file.name, size: file.size }) });
  setTimeout(() => {
    const kind = ${JSON.stringify(kind)};
    if (['ok', 'words-only', 'forgets'].includes(kind)) {
      document.querySelector('.messages').textContent = 'Resume has been successfully uploaded.';
      document.querySelector('.truncate').textContent = file.name;
      document.querySelector('.updateOn').textContent = 'Uploaded on ${today()}';
    }
    if (kind === 'refuses') document.querySelector('.messages').textContent = 'File size should be less than 2 MB. Please try again.';
  }, 300);
};
</script>`;
};

/** False: not something of the profile. */
export async function answerProfile(route: Route, profile: Profile): Promise<boolean> {
  const request = route.request();
  const { origin, pathname } = new URL(request.url());
  if (pathname === '/profile-upload') {
    const file = request.postDataJSON() as { name: string; size: number };
    profile.uploads.push(file);
    profile.given?.();
    if (['ok', 'quiet', 'words-only'].includes(profile.kind)) {
      Object.assign(profile, { fileName: file.name, date: today() });
    }
    await route.fulfill({ body: 'ok' });
    return true;
  }
  if (pathname === '/touched') {
    profile.touched.push((request.postDataJSON() as { what: string }).what);
    await route.fulfill({ body: 'ok' });
    return true;
  }
  if (`${origin}${pathname}` !== PROFILE_URL) return false;
  await route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><meta charset="utf-8"><title>Profile</title>${html(profile)}`,
  });
  return true;
}
