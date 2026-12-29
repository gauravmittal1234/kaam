import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { ANSWER_LINE } from './share-rules';

/**
 * The share picture of a role, 1200 by 630, drawn here with our own letters. Nothing is asked of
 * another server: a sign our letters do not have is left out, or the drawing would look for one
 * on the internet.
 */
export const PICTURE = { width: 1200, height: 630 } as const;

const FOLDER = path.join(process.cwd(), 'src/modules/resumes/fonts');
const FILES = [
  ['Inter', 'Inter-Regular.ttf', 400],
  ['Inter', 'Inter-SemiBold.ttf', 600],
  ['Deva', 'NotoSansDevanagari-SemiBold.ttf', 600],
] as const;
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 600; style: 'normal' }[]> | null =
  null;
const loadFonts = () =>
  (fonts ??= Promise.all(
    FILES.map(async ([name, file, weight]) => ({
      name,
      weight,
      style: 'normal' as const,
      data: await readFile(path.join(FOLDER, file)),
    })),
  ));

/** Latin with its accents, the usual signs of text, the rupee, and Devanagari. */
const NOT_OURS =
  /[^\u0020-\u007e\u00a0-\u024f\u0900-\u097f\u2013\u2014\u2018-\u201d\u2022\u2026\u20b9]/gu;
export const drawable = (text: string, limit: number): string => {
  const clean = text.normalize('NFC').replace(NOT_OURS, ' ').replace(/\s+/g, ' ').trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1).trimEnd()}…` : clean;
};

export interface PictureOf {
  title: string;
  companyName: string;
  place: string;
  /** They apply on Rolish. Otherwise the line about an idea would not be true. */
  isOnRolish: boolean;
}

const KEPT = 60;
const drawn = new Map<string, Buffer>();

export async function drawRolePicture(role: PictureOf): Promise<Buffer> {
  const facts = [role.title, role.companyName, role.place, role.isOnRolish];
  const key = createHash('sha256').update(JSON.stringify(facts)).digest('hex');
  const known = drawn.get(key);
  if (known) return known;
  const picture = Buffer.from(
    await new ImageResponse(<Picture {...role} />, {
      ...PICTURE,
      fonts: await loadFonts(),
    }).arrayBuffer(),
  );
  if (drawn.size >= KEPT) drawn.delete(drawn.keys().next().value as string);
  drawn.set(key, picture);
  return picture;
}

/** With a friend's invite: the same for everybody. */
export async function drawInvitePicture(): Promise<Buffer> {
  const known = drawn.get('invite');
  if (known) return known;
  const picture = Buffer.from(
    await new ImageResponse(
      <Sheet
        top="You are invited"
        title={`Answer the next job with an idea`}
        line="Written from your own work. Sent by you."
      />,
      { ...PICTURE, fonts: await loadFonts() },
    ).arrayBuffer(),
  );
  drawn.set('invite', picture);
  return picture;
}

const INK = '#12142b';
const IND = '#3b3fd8';
const DEEP = '#20238a';
const MAR = '#ffb020';

/** Styles are written on the parts: this is drawn on the server and never sent as a page. */
function Picture({ title: full, companyName, place, isOnRolish }: PictureOf) {
  const title = drawable(full, 90);
  const at = [drawable(companyName, 44), drawable(place, 40)].filter(Boolean).join(', ');
  return (
    <Sheet
      top="Hiring now"
      at={at}
      title={title}
      line={isOnRolish ? ANSWER_LINE : 'Read the whole job, with no account'}
    />
  );
}

function Sheet({
  top,
  at,
  title,
  line,
}: {
  top: string;
  at?: string;
  title: string;
  line: string;
}) {
  const size = title.length <= 20 ? 116 : title.length <= 34 ? 94 : title.length <= 56 ? 76 : 60;
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'relative',
        padding: '64px 72px 0',
        background: IND,
        color: '#fff',
        fontFamily: 'Inter, Deva',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: -190,
          right: -170,
          width: 640,
          height: 640,
          borderRadius: 640,
          background: DEEP,
        }}
      />
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 32, fontWeight: 600 }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            height: 52,
            padding: '0 24px',
            borderRadius: 52,
            background: '#fff',
            color: INK,
            fontSize: 26,
          }}
        >
          {top}
        </div>
        <div style={{ display: 'flex' }}>{at}</div>
      </div>
      <div
        style={{
          display: 'flex',
          maxWidth: 1010,
          marginBottom: 20,
          fontSize: size,
          fontWeight: 600,
          lineHeight: 1.04,
          letterSpacing: '-0.04em',
        }}
      >
        {title}
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          margin: '0 -72px',
          padding: '0 72px',
          height: 140,
          background: MAR,
          color: INK,
          fontSize: 38,
          fontWeight: 600,
          letterSpacing: '-0.02em',
        }}
      >
        <div style={{ display: 'flex' }}>{line}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 34 }}>
          <svg width="46" height="46" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="15" fill={IND} />
            <path d="M17.12 15.44h19.2a8.96 8.96 0 0 1 0 17.92h-6.4v15.36h-12.8z" fill="#fff" />
            <path d="M32.48 35.92h.64a13.44 13.44 0 0 1 13.44 12.8H32.48z" fill={MAR} />
          </svg>
          Rolish
        </div>
      </div>
    </div>
  );
}
