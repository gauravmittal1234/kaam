import { Document, Page, renderToBuffer, Text, View } from '@react-pdf/renderer';
import { FONTS, NO_DATE, printable as T, registerFonts } from '@/modules/resumes/pdf/fonts';
import type { NotesCopy } from './copy';

function CopyPdf({ copy }: { copy: NotesCopy }) {
  return (
    <Document
      title={T(copy.title)}
      language="en-IN"
      creationDate={NO_DATE}
      modificationDate={NO_DATE}
    >
      <Page
        size="A4"
        style={{
          fontFamily: FONTS,
          fontSize: 10,
          lineHeight: 1.5,
          color: '#12142b',
          paddingVertical: 52,
          paddingHorizontal: 60,
        }}
      >
        <Text style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.25 }}>{T(copy.title)}</Text>
        <Text style={{ marginTop: 4, color: '#5a5e72', fontSize: 9 }}>{T(copy.about)}</Text>
        {copy.sections.map((section) => (
          <View key={section.title} style={{ marginTop: 18 }}>
            <Text style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }} minPresenceAhead={40}>
              {section.title}
            </Text>
            {section.lines.map((line, index) => (
              <View key={index} style={{ flexDirection: 'row', marginBottom: 6 }}>
                <Text style={{ width: 46, color: '#5a5e72' }}>{line.lead ?? ''}</Text>
                <View style={{ flex: 1 }}>
                  <Text>{T(line.text)}</Text>
                  {line.under ? <Text style={{ color: '#3a3d55' }}>{T(line.under)}</Text> : null}
                </View>
              </View>
            ))}
          </View>
        ))}
        <Text
          fixed
          style={{ position: 'absolute', bottom: 28, right: 60, fontSize: 8, color: '#5a5e72' }}
          render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
        />
      </Page>
    </Document>
  );
}

export async function copyAsPdf(copy: NotesCopy): Promise<Uint8Array<ArrayBuffer>> {
  registerFonts();
  return new Uint8Array(await renderToBuffer(<CopyPdf copy={copy} />));
}
