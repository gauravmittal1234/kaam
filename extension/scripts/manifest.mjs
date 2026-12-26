/**
 * Checks the Rolish origin given at build time and writes it into the manifest.
 * Kept apart from build.mjs so the tests can check the real manifest without building.
 */

/** @param {string} origin */
export function checkOrigin(origin) {
  let url;
  try {
    url = new URL(origin);
  } catch {
    throw new Error(`ROLISH_ORIGIN is not an address: "${origin}"`);
  }
  if (url.origin !== origin || origin.includes('*')) {
    throw new Error(
      `ROLISH_ORIGIN must be a plain origin such as https://rolish.example, not "${origin}"`,
    );
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('ROLISH_ORIGIN must use https (http is allowed only for localhost).');
  }
  return origin;
}

/**
 * @param {string} template contents of static/manifest.template.json
 * @param {string} origin
 * @param {string} version
 * @returns {Record<string, unknown>}
 */
export function renderManifest(template, origin, version) {
  const safe = checkOrigin(origin);
  return JSON.parse(
    template.replaceAll('__ROLISH_ORIGIN__', safe).replaceAll('__VERSION__', version),
  );
}
