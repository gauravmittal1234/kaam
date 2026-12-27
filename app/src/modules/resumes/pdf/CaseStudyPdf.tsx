import { Document, Page, Text, View } from '@react-pdf/renderer';
import type { CaseStudyDocument } from '../pitch-document';
import { FONTS, printable as T } from './fonts';
import { NO_DATE } from './ResumePdf';

/** An approved case study as a page to read. */
export function CaseStudyPdf({ study }: { study: CaseStudyDocument }) {
  const heading = (text: string) => (
    <Text style={{ fontSize: 12.5, fontWeight: 700, marginTop: 14, lineHeight: 1.3 }}>
      {T(text)}
    </Text>
  );
  const paragraph = (text: string) => (
    <Text style={{ marginTop: 6 }} orphans={2} widows={2}>
      {T(text)}
    </Text>
  );
  return (
    <Document
      title={`${T(study.author)} - Case study`}
      author={T(study.author)}
      language="en-IN"
      creationDate={NO_DATE}
      modificationDate={NO_DATE}
    >
      <Page
        size="A4"
        style={{
          fontFamily: FONTS,
          fontSize: 10.5,
          lineHeight: 1.55,
          color: '#1f2433',
          paddingVertical: 52,
          paddingHorizontal: 64,
        }}
      >
        {study.title ? (
          <Text style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>{T(study.title)}</Text>
        ) : null}
        <Text style={{ color: '#5b6072', marginTop: study.title ? 6 : 0, marginBottom: 8 }}>
          {T(study.author)}
        </Text>
        {study.blocks.map((block, index) => {
          if (block.kind === 'paragraph') {
            const isHeld = study.blocks[index - 1]?.kind === 'heading';
            return isHeld ? null : <View key={index}>{paragraph(block.text)}</View>;
          }
          // A heading is kept on the page of the paragraph it is for.
          const next = study.blocks[index + 1];
          return (
            <View key={index} wrap={false}>
              {heading(block.text)}
              {next?.kind === 'paragraph' ? paragraph(next.text) : null}
            </View>
          );
        })}
      </Page>
    </Document>
  );
}
