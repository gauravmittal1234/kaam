import { Page, Text, View } from '@react-pdf/renderer';
import { ACCENT_HEX, type ResumeDocSection, type ResumeDocument, type ResumeLook } from '../types';
import {
  base,
  ContactRow,
  ContactText,
  Foot,
  ROOMY,
  Section,
  SIDE,
  SOFT,
  T,
  TIGHT,
  TINT,
  type Draw,
} from './parts';

/** Classic and Impact (one column), Compact, and Modern. */

export function OneColumn({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
  const accent = ACCENT_HEX[look.accent];
  const isImpact = look.format === 'impact';
  const draw: Draw = { accent, sizes: ROOMY, hasRule: !isImpact };
  return (
    <Page size="A4" style={[base.page, { paddingVertical: 42, paddingHorizontal: 44 }]}>
      <Text
        style={{ fontSize: isImpact ? 27 : 22, fontWeight: 700, color: accent, lineHeight: 1.2 }}
      >
        {T(document.name)}
      </Text>
      {document.headline ? (
        <Text style={{ fontSize: isImpact ? 12.5 : 11.5, color: SOFT, marginTop: 2 }}>
          {T(document.headline)}
        </Text>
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
  );
}

export function Compact({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
  const accent = ACCENT_HEX[look.accent];
  const draw: Draw = { accent, sizes: TIGHT, hasRule: true };
  return (
    <Page
      size="A4"
      style={[
        base.page,
        { paddingVertical: 28, paddingHorizontal: 32, fontSize: 8.8, lineHeight: 1.33 },
      ]}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' }}>
        <Text
          style={{ fontSize: 17, fontWeight: 700, color: accent, lineHeight: 1.2, marginRight: 9 }}
        >
          {T(document.name)}
        </Text>
        {document.headline ? (
          <Text style={{ fontSize: 10, color: SOFT }}>{T(document.headline)}</Text>
        ) : null}
      </View>
      {document.contact.length > 0 ? (
        <View style={{ marginTop: 2 }}>
          <ContactRow items={document.contact} gap={10} />
        </View>
      ) : null}
      {document.sections.map((section, index) => (
        <Section key={index} section={section} draw={draw} />
      ))}
      <Foot name={document.name} />
    </Page>
  );
}

export function SideHeading({ children, accent }: { children: string; accent: string }) {
  return (
    <Text
      style={{ fontSize: 11, fontWeight: 700, color: accent, marginBottom: 5, lineHeight: 1.25 }}
    >
      {T(children)}
    </Text>
  );
}

export function SideSection({ section, accent }: { section: ResumeDocSection; accent: string }) {
  if (section.kind === 'skills') {
    const [first, ...rest] = section.skills;
    return (
      <View style={{ marginBottom: 16 }}>
        <View wrap={false}>
          <SideHeading accent={accent}>{section.title}</SideHeading>
          <Text>{T(first ?? '')}</Text>
        </View>
        {rest.map((name, index) => (
          <Text key={index} style={{ marginTop: 2 }}>
            {T(name)}
          </Text>
        ))}
      </View>
    );
  }
  if (section.kind !== 'education') return null;
  return (
    <View style={{ marginBottom: 16 }}>
      {section.entries.map((entry, index) => (
        <View key={index} wrap={false} style={{ marginTop: index === 0 ? 0 : 8 }}>
          {index === 0 ? <SideHeading accent={accent}>{section.title}</SideHeading> : null}
          <Text style={base.strong}>{T(entry.title)}</Text>
          {entry.place ? <Text style={base.soft}>{T(entry.place)}</Text> : null}
          {entry.marks ? <Text style={base.soft}>{T(entry.marks)}</Text> : null}
          {entry.dates ? <Text style={base.mute}>{T(entry.dates)}</Text> : null}
        </View>
      ))}
    </View>
  );
}

export function Modern({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
  const accent = ACCENT_HEX[look.accent];
  const draw: Draw = {
    accent,
    sizes: { ...ROOMY, heading: 12, headingTop: 0, headingBottom: 5 },
    hasRule: false,
  };
  const isSide = (section: ResumeDocSection) =>
    section.kind === 'skills' || section.kind === 'education';
  const side = document.sections.filter(isSide);
  const main = document.sections.filter((section) => !isSide(section));
  const hasSide = side.length > 0 || document.contact.length > 0;
  return (
    <Page size="A4" style={[base.page, { paddingVertical: 36, fontSize: 9.8 }]}>
      {hasSide ? (
        <View
          fixed
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: 0,
            width: SIDE,
            backgroundColor: TINT,
          }}
        />
      ) : null}
      <View
        style={{
          marginTop: -36,
          marginBottom: 22,
          paddingTop: 30,
          paddingBottom: 24,
          paddingHorizontal: 40,
          backgroundColor: accent,
          color: '#ffffff',
        }}
      >
        <Text style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2 }}>{T(document.name)}</Text>
        {document.headline ? (
          <Text style={{ fontSize: 11.5, marginTop: 3 }}>{T(document.headline)}</Text>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row' }}>
        <View style={[base.grow, { paddingLeft: 40, paddingRight: hasSide ? 24 : 40 }]}>
          {main.map((section, index) => (
            <View key={index} style={{ marginBottom: 16 }}>
              <Section section={section} draw={draw} />
            </View>
          ))}
        </View>
        {hasSide ? (
          <View style={{ width: SIDE, paddingHorizontal: 18, fontSize: 9.3 }}>
            {document.contact.length > 0 ? (
              <View style={{ marginBottom: 16 }} wrap={false}>
                <SideHeading accent={accent}>Contact</SideHeading>
                {document.contact.map((item, index) => (
                  <View key={index} style={{ marginTop: index === 0 ? 0 : 2 }}>
                    <ContactText item={item} />
                  </View>
                ))}
              </View>
            ) : null}
            {side.map((section, index) => (
              <SideSection key={index} section={section} accent={accent} />
            ))}
          </View>
        ) : null}
      </View>
      <Foot name={document.name} />
    </Page>
  );
}
