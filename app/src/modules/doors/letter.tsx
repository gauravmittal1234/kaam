import { Document, Page, renderToBuffer, Text, View } from '@react-pdf/renderer';
import { toDocx } from '@/modules/resumes/docx';
import { DOCX_TYPE, fileNameFor, PDF_TYPE } from '@/modules/resumes/files';
import type { MadeFile } from '@/modules/resumes';
import { FONTS, printable as T, registerFonts, SERIF_FONTS } from '@/modules/resumes/pdf/fonts';
import { NO_DATE } from '@/modules/resumes/pdf/ResumePdf';
import { ACCENT_HEX, type ResumeLook } from '@/modules/resumes/types';

export interface Letter {
  name: string;
  contact: string[];
  body: string;
}
const WHAT = 'Cover letter';
const isSerif = (look: ResumeLook) => look.format === 'consulting' || look.format === 'leader';

/** One page, headed like their resume: the name in its colour and the same contact line. */
function LetterPdf({ letter, look }: { letter: Letter; look: ResumeLook }) {
  return (
    <Document
      title={`${T(letter.name)} - ${WHAT}`}
      author={T(letter.name)}
      language="en-IN"
      creationDate={NO_DATE}
      modificationDate={NO_DATE}
    >
      <Page
        size="A4"
        style={{
          fontFamily: isSerif(look) ? SERIF_FONTS : FONTS,
          fontSize: 10.5,
          lineHeight: 1.55,
          color: '#1f2433',
          paddingVertical: 56,
          paddingHorizontal: 68,
        }}
      >
        <Text
          style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2, color: ACCENT_HEX[look.accent] }}
        >
          {T(letter.name)}
        </Text>
        {letter.contact.length > 0 ? (
          <Text style={{ marginTop: 4, color: '#3d4256', fontSize: 9.5 }}>
            {T(letter.contact.join('   |   '))}
          </Text>
        ) : null}
        <View
          style={{
            marginTop: 14,
            marginBottom: 20,
            height: 1,
            backgroundColor: ACCENT_HEX[look.accent],
          }}
        />
        {letter.body.split(/\n{2,}/).map((paragraph, index) => (
          <Text key={index} style={{ marginBottom: 10 }} orphans={2} widows={2}>
            {paragraph.split('\n').map(T).join('\n')}
          </Text>
        ))}
      </Page>
    </Document>
  );
}

export async function letterFile(
  letter: Letter,
  look: ResumeLook,
  kind: 'pdf' | 'docx',
): Promise<MadeFile> {
  const name = fileNameFor(letter.name, WHAT, kind);
  if (kind === 'docx') {
    const bytes = toDocx(
      {
        name: letter.name,
        headline: null,
        contact: letter.contact.map((text) => ({ kind: 'link', text, href: null })),
        sections: [
          { kind: 'text', title: '', lines: ['', ...letter.body.split('\n')], isList: false },
        ],
      },
      look,
      WHAT,
    );
    return { name, type: DOCX_TYPE, bytes: new Uint8Array(bytes) };
  }
  registerFonts();
  const bytes = await renderToBuffer(<LetterPdf letter={letter} look={look} />);
  return { name, type: PDF_TYPE, bytes: new Uint8Array(bytes) };
}
