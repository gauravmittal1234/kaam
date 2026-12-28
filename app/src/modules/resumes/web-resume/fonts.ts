import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * The letters of the web resume's designs, served from our own address and nobody else's. Each
 * file carries a number that goes up when it changes, so a browser may keep it for good.
 */
const folder = () => path.join(process.cwd(), 'src/modules/resumes/web-resume/fonts');

let names: Set<string> | null = null;

export function webFont(name: string): Uint8Array<ArrayBuffer> | null {
  names ??= new Set(readdirSync(folder()).filter((file) => file.endsWith('.woff2')));
  // Only a name on the list is read, so an address can never lead anywhere else.
  return names.has(name) ? new Uint8Array(readFileSync(path.join(folder(), name))) : null;
}
