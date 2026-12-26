import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_CONNECTION_ROWS } from './constants';
import { parseConnectionsFile, toCsvCell } from './parse';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(path.resolve(process.cwd(), 'src/test/fixtures', name)));
const bytes = (text: string) => new TextEncoder().encode(text);
const message = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  return 'did not throw';
};

describe('reading a LinkedIn connections file', () => {
  it('reads an older export: notes above the header, CRLF, quoted commas and line breaks', () => {
    const file = parseConnectionsFile(fixture('connections-old-format.csv'));
    expect(file.format).toBe('with_company');
    expect(file.hadEmailColumn).toBe(true);
    expect(file.skipped).toBe(0);
    expect(file.rows).toHaveLength(6);
    expect(file.rows[1]).toEqual({
      firstName: 'Dev',
      lastName: 'Malhotra',
      profileUrl: 'https://www.linkedin.com/in/dev-malhotra-fictional',
      connectedOn: '2021-03-03',
      company: 'Tidewater Pay (fictional)',
      position: 'Staff Engineer, Payments',
      matchKey: 'https://www.linkedin.com/in/dev-malhotra-fictional',
    });
    // A line break inside a quoted cell becomes a space.
    expect(file.rows[3]?.position).toBe('Co-founder and CEO');
    expect(file.rows[3]?.company).toBe('Quill & Lantern, Inc.');
    // Empty cells stay empty: nothing is invented.
    expect(file.rows[4]).toMatchObject({ company: null, position: null });
  });

  it('never returns an email address, whatever the file holds', () => {
    const file = parseConnectionsFile(fixture('connections-old-format.csv'));
    expect(JSON.stringify(file)).not.toContain('example.org');
    expect(JSON.stringify(file)).not.toMatch(/@/);
  });

  it('reads a newer export that has only name, address and date', () => {
    const file = parseConnectionsFile(fixture('connections-new-format.csv'));
    expect(file.format).toBe('names_only');
    expect(file.hadEmailColumn).toBe(false);
    expect(file.rows).toHaveLength(3);
    expect(file.rows[2]).toMatchObject({
      firstName: 'Tara',
      lastName: 'Menon',
      connectedOn: '2026-12-20',
      company: null,
      position: null,
    });
  });

  it('takes the columns in any order and copes with missing ones', () => {
    const file = parseConnectionsFile(
      bytes('Connected On,Last Name,Company,First Name\n2023-05-04,Rao,Fernhill Labs,Anil\n'),
    );
    expect(file.format).toBe('with_company');
    expect(file.rows[0]).toEqual({
      firstName: 'Anil',
      lastName: 'Rao',
      profileUrl: null,
      connectedOn: '2023-05-04',
      company: 'Fernhill Labs',
      position: null,
      matchKey: 'name:anil rao|2023-05-04',
    });
  });

  it('keeps a profile address only when it is an https linkedin.com profile', () => {
    const file = parseConnectionsFile(
      bytes(
        [
          'First Name,Last Name,URL,Connected On',
          'A,One,http://www.linkedin.com/in/a-one,01 Jan 2020',
          'B,Two,https://linkedin.com.evil.example/in/b-two,01 Jan 2020',
          'C,Three,javascript:alert(1),01 Jan 2020',
          'D,Four,https://in.linkedin.com/in/D-Four/?utm=x,01 Jan 2020',
        ].join('\n'),
      ),
    );
    expect(file.rows.map((row) => row.profileUrl)).toEqual([
      null,
      null,
      null,
      'https://www.linkedin.com/in/d-four',
    ]);
  });

  it('skips rows with no name and repeated people, and counts them', () => {
    const file = parseConnectionsFile(
      bytes(
        [
          'First Name,Last Name,URL,Connected On',
          ',,https://www.linkedin.com/in/nobody,01 Jan 2020',
          'A,One,https://www.linkedin.com/in/a-one,01 Jan 2020',
          'A,One,https://www.linkedin.com/in/a-one,01 Jan 2020',
          '',
        ].join('\n'),
      ),
    );
    expect(file.rows).toHaveLength(1);
    expect(file.skipped).toBe(2);
  });

  it('leaves a date it cannot read empty rather than guessing', () => {
    const file = parseConnectionsFile(
      bytes('First Name,Last Name,Connected On\nA,One,sometime last year\nB,Two,31 Feb 2020\n'),
    );
    expect(file.rows.map((row) => row.connectedOn)).toEqual([null, null]);
  });

  it('removes control characters and cuts over-long cells', () => {
    const file = parseConnectionsFile(
      bytes(`First Name,Last Name,Company\nA\u0007\u200b,One,${'x'.repeat(500)}\n`),
    );
    expect(file.rows[0]?.firstName).toBe('A');
    expect(file.rows[0]?.company).toHaveLength(200);
  });

  it('refuses files that are not a connections CSV, in plain words', () => {
    expect(message(() => parseConnectionsFile(bytes('')))).toMatch(/empty/i);
    expect(
      message(() => parseConnectionsFile(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]))),
    ).toMatch(/zip/i);
    expect(message(() => parseConnectionsFile(bytes('%PDF-1.7 something')))).toMatch(/CSV/);
    expect(
      message(() => parseConnectionsFile(new Uint8Array([0x41, 0x00, 0x42, 0xff, 0xfe]))),
    ).toMatch(/CSV/);
    expect(message(() => parseConnectionsFile(bytes('just,some,table\n1,2,3\n')))).toMatch(
      /First Name/,
    );
    expect(
      message(() => parseConnectionsFile(bytes('First Name,Last Name,Connected On\n'))),
    ).toMatch(/no connections/i);
  });

  it('drops an address typed into any other cell', () => {
    const { rows } = parseConnectionsFile(
      bytes(
        [
          'First Name,Last Name,Company,Position,Connected On',
          'Uma uma.rao@example.org,Rao,Fernhill (hr@fernhill.example),"Buyer, write to <uma@example.org>",',
          'vik@example.org,,Fernhill,Buyer,',
          'Wim,Roy,@Fernhill Labs,Buyer @ Fernhill,',
        ].join('\n'),
      ),
    );
    expect(JSON.stringify(rows)).not.toMatch(/example/);
    expect(rows[0]).toMatchObject({
      firstName: 'Uma',
      lastName: 'Rao',
      position: 'Buyer, write to',
    });
    // Nothing is left of the second person's name; the third has no address in it.
    expect(rows.map((row) => row.lastName)).toEqual(['Rao', 'Roy']);
    expect(rows[1]).toMatchObject({ company: '@Fernhill Labs', position: 'Buyer @ Fernhill' });
  });

  it('refuses a file that ends inside a quoted cell, rather than lose the people in it', () => {
    expect(
      message(() =>
        parseConnectionsFile(
          bytes('First Name,Last Name,Company\nUma,Rao,"Fernhill\nVik,Das,Fernhill\nWim,Roy,x'),
        ),
      ),
    ).toMatch(/cut short/);
  });

  it('refuses a file with more rows than the cap', () => {
    const rows = Array.from({ length: MAX_CONNECTION_ROWS + 1 }, (_, n) => `A${n},B`);
    expect(
      message(() => parseConnectionsFile(bytes(`First Name,Last Name\n${rows.join('\n')}\n`))),
    ).toMatch(/too many/i);
  });
});

describe('writing a cell to a later export', () => {
  it('makes a cell that starts like a formula into plain text', () => {
    for (const start of ['=', '+', '-', '@', '\t=', ' =']) {
      expect(toCsvCell(`${start}SUM(A1)`)).toMatch(/^"?'/);
    }
    expect(toCsvCell('Design Lead')).toBe('Design Lead');
    expect(toCsvCell('Quill, "Lantern"')).toBe('"Quill, ""Lantern"""');
  });
});
