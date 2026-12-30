/** Their own profile on Naukri, where the resume is that Naukri sends. */
export const PROFILE_URL = 'https://www.naukri.com/mnjuser/profile';
export const isProfile = (path: string): boolean => /^\/mnjuser\/profile(\/|$)/.test(path);
