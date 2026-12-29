import { Document, Page, Text, View } from '@react-pdf/renderer';
import { ACCENT_HEX, type ResumeDocument, type ResumeLook } from '../types';
import { NO_DATE } from './fonts';
import { base, ContactRow, Foot, ROOMY, Section, SOFT, T, type Draw } from './parts';

/**
 * The resume that goes with a pitch. It is drawn from the words a person approved and nothing
 * else, so it stays as it is whatever happens to the templates of their own resume.
 */
export function PitchResumePdf({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
  const accent = ACCENT_HEX[look.accent];
  const draw: Draw = { accent, sizes: ROOMY, hasRule: true };
  return (
    <Document
      title={`${T(document.name)} - Resume`}
      author={T(document.name)}
      language="en-IN"
      creationDate={NO_DATE}
      modificationDate={NO_DATE}
    >
      <Page size="A4" style={[base.page, { paddingVertical: 42, paddingHorizontal: 44 }]}>
        <Text style={{ fontSize: 22, fontWeight: 700, color: accent, lineHeight: 1.2 }}>
          {T(document.name)}
        </Text>
        {document.headline ? (
          <Text style={{ fontSize: 11.5, color: SOFT, marginTop: 2 }}>{T(document.headline)}</Text>
        ) : null}
        {document.contact.length > 0 ? (
          <View style={{ marginTop: 4, fontSize: 9.5 }}>
            <ContactRow items={document.contact} />
          </View>
        ) : null}
        {document.sections.map((section, index) => (
          <Section key={index} section={section} draw={draw} />
        ))}
        <Foot name={document.name} />
      </Page>
    </Document>
  );
}
