import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { writeZip } from '@/lib/zip';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { descriptionLines, readLinkedInExport } from './linkedin';
import { getOnboardingState, readResumeFile, submitLinkedInExport } from './resume';

/** Shaped like the export LinkedIn gives, about a person who does not exist. */
const PROFILE = `First Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location,Twitter Handles,Websites,Instant Messengers
Asha,Sample,,"12 Secret Street, Bengaluru",Mar 4,"Product manager, payments","Eight years in payments.
I like ""simple"" things.",Software,560001,"Bengaluru, India",,,`;
const POSITIONS = `Company Name,Title,Description,Location,Started On,Finished On
Lantern Labs,Senior Product Manager,"• Cut drop-off from 31% to 22%
• Led 9 people",Bengaluru,Mar 2022,
Paper Boat,Analyst,,Pune,2016,May 2019
,No company,,,2015,2016`;
const EDUCATION = `School Name,Start Date,End Date,Notes,Degree Name,Activities
College of Example,2012,2016,,"B.E., Computers",Chess`;
const SKILLS = `Name
SQL
Payments
sql`;
const bytes = (text: string) => new TextEncoder().encode(text);
const EXPORT = new Uint8Array(
  writeZip([
    { name: 'Basic_Export/Profile.csv', content: PROFILE },
    { name: 'Positions.csv', content: `\ufeff${POSITIONS}` },
    { name: 'Education.csv', content: EDUCATION },
    { name: 'Skills.csv', content: SKILLS },
    { name: 'messages.csv', content: 'FROM,TO,CONTENT\nBen,Asha,a private word' },
    { name: 'Connections.csv', content: 'First Name,Last Name\nBen,Someone' },
  ]),
);

let llm: FakeLlm;
let storage: MemoryStorage;
let asha: number;
beforeEach(async () => {
  await resetDatabase();
  ({ llm, storage } = useTestPorts());
  asha = await createTestUser('asha');
});
afterEach(() => {
  resetPorts();
  delete process.env.LLM_ADAPTER;
  resetConfig();
});
afterAll(() => closeDb());

describe('a LinkedIn export', () => {
  it('becomes a draft to check, by rules alone, with the AI switched off', async () => {
    process.env.LLM_ADAPTER = 'off';
    resetConfig();
    const { resumeFileId } = await submitLinkedInExport(asha, [EXPORT]);
    const state = await getOnboardingState(asha);
    if (state.stage !== 'review') throw new Error(state.stage);
    expect(state.resumeFileId).toBe(resumeFileId);
    expect(state.draft).toMatchObject({
      fullName: { value: 'Asha Sample', source: 'Asha Sample' },
      headline: { value: 'Product manager, payments' },
      location: { value: 'Bengaluru, India' },
      summary: { value: 'Eight years in payments.\nI like "simple" things.' },
      experience: [
        {
          company: 'Lantern Labs',
          title: 'Senior Product Manager',
          startYear: 2022,
          startMonth: 3,
          endYear: null,
          isCurrent: true,
          highlights: [
            { text: 'Cut drop-off from 31% to 22%', source: 'Cut drop-off from 31% to 22%' },
            { text: 'Led 9 people' },
          ],
        },
        { company: 'Paper Boat', startYear: 2016, startMonth: null, endYear: 2019, endMonth: 5 },
      ],
      education: [{ institution: 'College of Example', degree: 'B.E., Computers', endYear: 2016 }],
      skills: [{ name: 'SQL' }, { name: 'Payments' }],
    });
    expect(state.draft.experience).toHaveLength(2);
    expect(llm.requests).toHaveLength(0);
    expect((await getPool().query('SELECT 1 FROM jobs')).rows).toEqual([]);
  });

  it('is not kept: only the lines that were read, and never the birth date, address or messages', async () => {
    const { resumeFileId } = await submitLinkedInExport(asha, [EXPORT]);
    const kept = await readResumeFile(asha, resumeFileId);
    const text = new TextDecoder().decode(kept?.bytes);
    expect(text).toContain('Cut drop-off');
    expect(text).not.toMatch(/Secret|Mar 4|560001|private word|Someone|Chess/);
    expect(storage.files.size).toBe(1);
    const { rows } = await getPool().query(
      'SELECT source, parsed_draft::text AS d FROM resume_files',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe('linkedin');
    expect(rows[0].d).not.toMatch(/Secret|Mar 4|560001/);
    // And it is nobody else's.
    expect(await readResumeFile(await createTestUser('ben'), resumeFileId)).toBeNull();
  });

  it('can be the CSV files on their own, in any order and under any name', () => {
    const { reading } = readLinkedInExport([bytes(SKILLS), bytes(POSITIONS)]);
    expect(reading.fullName).toBeNull();
    expect(reading.experience).toHaveLength(2);
    expect(reading.skills).toHaveLength(3);
  });

  it('counts towards the day’s limit like any resume', async () => {
    for (let n = 0; n < 10; n += 1) await submitLinkedInExport(asha, [EXPORT]);
    await expect(submitLinkedInExport(asha, [EXPORT])).rejects.toMatchObject({
      code: 'rate_limited',
    });
  });

  it('is refused with a sentence when it is something else', async () => {
    for (const [files, message] of [
      [[], /Choose the file/],
      [[bytes('hello')], /no profile in that file/],
      [[bytes('First Name,Last Name\nBen,Someone')], /no profile in that file/],
      [[new Uint8Array(writeZip([{ name: 'x.txt', content: 'x' }]))], /no profile in that file/],
      [[EXPORT.subarray(0, 200)], /could not be opened/],
      [[bytes('Name\n"never closed')], /cut short/],
      // Far larger unpacked than any profile: not unpacked.
      [
        [new Uint8Array(writeZip([{ name: 'Skills.csv', content: `Name\n${'x'.repeat(3e6)}` }]))],
        /no profile in that file/,
      ],
    ] as [Uint8Array[], RegExp][]) {
      await expect(submitLinkedInExport(asha, files)).rejects.toThrow(message);
    }
    expect(storage.files.size).toBe(0);
  });

  it('splits a description into lines', () => {
    expect(descriptionLines('- One\n* Two\n\n3. Three • Four')).toEqual([
      'One',
      'Two',
      'Three',
      'Four',
    ]);
    expect(descriptionLines(`${'a'.repeat(200)}. ${'B'.repeat(150)}.`)).toHaveLength(2);
    expect(descriptionLines(' \n•\n')).toEqual([]);
  });
});
