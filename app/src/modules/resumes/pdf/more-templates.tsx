import { Page, Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import {
  ACCENT_HEX,
  type ResumeDocSection,
  type ResumeDocument,
  type ResumeJob,
  type ResumeLook,
} from '../types';
import { SERIF_FONTS } from './fonts';
import {
  base,
  ContactRow,
  ContactText,
  Foot,
  INK,
  JobHead,
  MUTE,
  Point,
  ROOMY,
  Section,
  SOFT,
  T,
  TIGHT,
  TINT,
  type Draw,
} from './parts';

/**
 * The templates made for a kind of role or a way of telling a career. The same numbers are in
 * `components/sheet.module.css`, which draws them on the screen.
 */

interface Props {
  document: ResumeDocument;
  look: ResumeLook;
}
const accentOf = (look: ResumeLook) => ACCENT_HEX[look.accent];

function Sections({ sections, draw }: { sections: ResumeDocSection[]; draw: Draw }) {
  return sections.map((section, index) => <Section key={index} section={section} draw={draw} />);
}

/** Skills sorted into groups lead, type is tight, and a rule in full colour parts the sections. */
export function Engineer({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = {
    accent,
    sizes: {
      ...TIGHT,
      heading: 10,
      headingTop: 10,
      headingBottom: 4,
      title: 10,
      jobGap: 7,
      pointGap: 1.6,
    },
    hasRule: true,
    heading: 'caps',
  };
  return (
    <Page
      size="A4"
      style={[
        base.page,
        { paddingVertical: 34, paddingHorizontal: 40, fontSize: 9.5, lineHeight: 1.38 },
      ]}
    >
      <Text style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.2 }}>{T(document.name)}</Text>
      {document.headline ? (
        <Text style={{ fontSize: 11, fontWeight: 600, color: accent, marginTop: 1 }}>
          {T(document.headline)}
        </Text>
      ) : null}
      {document.contact.length > 0 ? (
        <View style={{ marginTop: 3 }}>
          <ContactRow items={document.contact} />
        </View>
      ) : null}
      <Sections sections={document.sections} draw={draw} />
      <Foot name={document.name} />
    </Page>
  );
}

/** Three large figures across the top. */
export function Metrics({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = { accent, sizes: ROOMY, hasRule: false };
  const [first, ...rest] = document.sections;
  const hasTiles = first?.kind === 'results' && first.items.every((item) => item.figure);
  return (
    <Page size="A4" style={[base.page, { paddingVertical: 40, paddingHorizontal: 44 }]}>
      <Text style={{ fontSize: 25, fontWeight: 700, lineHeight: 1.2 }}>{T(document.name)}</Text>
      {document.headline ? (
        <Text style={{ fontSize: 12, color: accent, fontWeight: 600, marginTop: 2 }}>
          {T(document.headline)}
        </Text>
      ) : null}
      {document.contact.length > 0 ? (
        <View style={{ marginTop: 4, fontSize: 9.5 }}>
          <ContactRow items={document.contact} />
        </View>
      ) : null}
      {hasTiles ? (
        <View style={{ marginTop: 4, marginBottom: 6 }}>
          <Section section={first} draw={draw} />
        </View>
      ) : null}
      <Sections sections={hasTiles ? rest : document.sections} draw={draw} />
      <Foot name={document.name} />
    </Page>
  );
}

const MARGIN = 104;

/** A very large name, and the title of each section in the margin beside it. */
export function Statement({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = { accent, sizes: ROOMY, hasRule: false, noHeadings: true };
  return (
    <Page size="A4" style={[base.page, { paddingVertical: 40, paddingHorizontal: 42 }]}>
      <View
        fixed
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 12,
          backgroundColor: accent,
        }}
      />
      <Text
        style={{
          fontSize: document.name.length > 22 ? 32 : 44,
          fontWeight: 700,
          color: accent,
          lineHeight: 1.05,
          marginTop: 4,
        }}
      >
        {T(document.name)}
      </Text>
      {document.headline ? (
        <Text style={{ fontSize: 14, marginTop: 6, lineHeight: 1.3 }}>{T(document.headline)}</Text>
      ) : null}
      {document.contact.length > 0 ? (
        <View style={{ marginTop: 5, fontSize: 9.5 }}>
          <ContactRow items={document.contact} />
        </View>
      ) : null}
      <View style={{ marginTop: 8 }}>
        {document.sections.map((section, index) => (
          <View key={index} style={{ flexDirection: 'row', marginTop: 14 }}>
            <Text
              style={{
                width: MARGIN,
                flexShrink: 0,
                fontSize: 10.5,
                fontWeight: 700,
                color: accent,
                paddingRight: 12,
              }}
            >
              {T(section.title)}
            </Text>
            <View style={base.grow}>
              <Section section={section} draw={draw} />
            </View>
          </View>
        ))}
      </View>
      <Foot name={document.name} />
    </Page>
  );
}

const STUDIO_SIDE = 186;
const ON_COLOUR = '#ffffff';

function StudioBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: 20 }}>
      <Text style={{ fontSize: 10.5, fontWeight: 700, marginBottom: 5 }}>{T(title)}</Text>
      {children}
    </View>
  );
}

/** A side in full colour holds the name, the contact lines and the skills. */
export function Studio({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = {
    accent,
    sizes: { ...ROOMY, heading: 12.5, headingTop: 0, headingBottom: 6 },
    hasRule: false,
  };
  const isSide = (section: ResumeDocSection) =>
    section.kind === 'skills' || section.kind === 'education' || section.title === 'Languages';
  const main = document.sections.filter((section) => !isSide(section));
  return (
    <Page size="A4" style={[base.page, { paddingVertical: 40, fontSize: 9.8 }]}>
      <View
        fixed
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: STUDIO_SIDE,
          backgroundColor: accent,
        }}
      />
      <View style={{ flexDirection: 'row' }}>
        <View
          style={{
            width: STUDIO_SIDE,
            paddingLeft: 26,
            paddingRight: 18,
            color: ON_COLOUR,
            fontSize: 9.3,
          }}
        >
          <Text
            style={{
              fontSize: document.name.length > 26 ? 19 : 25,
              fontWeight: 700,
              lineHeight: 1.12,
            }}
          >
            {T(document.name)}
          </Text>
          {document.headline ? (
            <Text style={{ fontSize: 11, marginTop: 7, lineHeight: 1.35 }}>
              {T(document.headline)}
            </Text>
          ) : null}
          {document.contact.length > 0 ? (
            <StudioBlock title="Contact">
              {document.contact.map((item, index) => (
                <View key={index} style={{ marginTop: index === 0 ? 0 : 3 }}>
                  <ContactText item={item} colour={ON_COLOUR} />
                </View>
              ))}
            </StudioBlock>
          ) : null}
          {document.sections.filter(isSide).map((section, index) => (
            <StudioBlock key={index} title={section.title}>
              {section.kind === 'skills'
                ? section.skills.map((name, at) => (
                    <Text key={at} style={{ marginTop: at === 0 ? 0 : 2 }}>
                      {T(name)}
                    </Text>
                  ))
                : section.kind === 'education'
                  ? section.entries.map((entry, at) => (
                      <View key={at} style={{ marginTop: at === 0 ? 0 : 8 }} wrap={false}>
                        <Text style={{ fontWeight: 600 }}>{T(entry.title)}</Text>
                        {[entry.place, entry.marks, entry.dates].map((text, line) =>
                          text ? <Text key={line}>{T(text)}</Text> : null,
                        )}
                      </View>
                    ))
                  : section.kind === 'text'
                    ? section.lines.map((text, at) => <Text key={at}>{T(text)}</Text>)
                    : null}
            </StudioBlock>
          ))}
        </View>
        <View style={[base.grow, { paddingLeft: 28, paddingRight: 36 }]}>
          {main.map((section, index) => (
            <View key={index} style={{ marginBottom: 17 }}>
              {section.kind === 'summary' ? (
                section.paragraphs.map((text, at) => (
                  <Text
                    key={at}
                    style={{ fontSize: 11.5, lineHeight: 1.5, marginTop: at === 0 ? 0 : 5 }}
                  >
                    {T(text)}
                  </Text>
                ))
              ) : (
                <Section section={section} draw={draw} />
              )}
            </View>
          ))}
        </View>
      </View>
      <Foot name={document.name} />
    </Page>
  );
}

/** One strict page in bookish letters: the employer leads, places and dates at the edge. */
export function Consulting({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = {
    accent,
    sizes: {
      ...ROOMY,
      heading: 10.5,
      headingTop: 11,
      headingBottom: 5,
      title: 10.8,
      jobGap: 8,
      pointGap: 1.8,
    },
    hasRule: true,
    heading: 'caps',
    job: 'employer',
  };
  return (
    <Page
      size="A4"
      style={[
        base.page,
        {
          fontFamily: SERIF_FONTS,
          paddingVertical: 38,
          paddingHorizontal: 46,
          fontSize: 10.2,
          lineHeight: 1.36,
        },
      ]}
    >
      <Text
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: accent,
          textAlign: 'center',
          lineHeight: 1.2,
        }}
      >
        {T(document.name)}
      </Text>
      {document.headline ? (
        <Text style={{ fontSize: 11, color: SOFT, textAlign: 'center', marginTop: 1 }}>
          {T(document.headline)}
        </Text>
      ) : null}
      {document.contact.length > 0 ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            marginTop: 3,
            fontSize: 9.6,
          }}
        >
          {document.contact.map((item, index) => (
            <View key={index} style={{ marginHorizontal: 6 }}>
              <ContactText item={item} />
            </View>
          ))}
        </View>
      ) : null}
      <Sections sections={document.sections} draw={draw} />
      <Foot name={document.name} />
    </Page>
  );
}

/** Opens with a statement in large type; results and career follow, with much air. */
export function Leader({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = {
    accent,
    sizes: { ...ROOMY, heading: 13, headingTop: 18, headingBottom: 6, title: 11.2, jobGap: 11 },
    hasRule: false,
  };
  const [first, ...rest] = document.sections;
  const opens = first?.kind === 'summary' ? first : null;
  return (
    <Page
      size="A4"
      style={[
        base.page,
        {
          fontFamily: SERIF_FONTS,
          paddingVertical: 48,
          paddingHorizontal: 56,
          fontSize: 10.4,
          lineHeight: 1.42,
        },
      ]}
    >
      <Text style={{ fontSize: 30, fontWeight: 400, lineHeight: 1.12, color: accent }}>
        {T(document.name)}
      </Text>
      {document.headline ? (
        <Text style={{ fontSize: 12.5, color: SOFT, marginTop: 4 }}>{T(document.headline)}</Text>
      ) : null}
      {document.contact.length > 0 ? (
        <View style={{ marginTop: 4, fontSize: 9.8 }}>
          <ContactRow items={document.contact} gap={14} />
        </View>
      ) : null}
      <View style={{ width: 54, height: 2, backgroundColor: accent, marginTop: 14 }} />
      {opens ? (
        <View style={{ marginTop: 12 }}>
          {opens.paragraphs.map((text, index) => (
            <Text
              key={index}
              style={{ fontSize: 13, lineHeight: 1.45, marginTop: index === 0 ? 0 : 5 }}
            >
              {T(text)}
            </Text>
          ))}
        </View>
      ) : null}
      <Sections sections={opens ? rest : document.sections} draw={draw} />
      <Foot name={document.name} />
    </Page>
  );
}

const DATES = 86;

/** One stop on the line: the dates at the left of it, the work at the right. */
function Stop({ job, draw, isLast }: { job: ResumeJob; draw: Draw; isLast: boolean }) {
  const { dates, ...rest } = job;
  return (
    <View style={{ flexDirection: 'row' }}>
      <Text
        style={{
          width: DATES,
          flexShrink: 0,
          paddingRight: 14,
          textAlign: 'right',
          fontSize: 9,
          color: MUTE,
          paddingTop: 1,
        }}
      >
        {T(dates ?? '')}
      </Text>
      <View
        style={[
          base.grow,
          {
            borderLeftWidth: 1.5,
            borderLeftColor: isLast ? '#ffffff' : '#c9cdd9',
            paddingLeft: 16,
            paddingBottom: isLast ? 0 : 13,
          },
        ]}
      >
        <View
          style={{
            position: 'absolute',
            left: -5.2,
            top: 3,
            width: 9,
            height: 9,
            borderRadius: 4.5,
            backgroundColor: draw.accent,
          }}
        />
        <View wrap={false}>
          <JobHead job={{ ...rest, dates: null }} draw={draw} />
          {job.points[0] !== undefined ? <Point text={job.points[0]} draw={draw} /> : null}
        </View>
        {job.points.slice(1).map((text, index) => (
          <Point key={index} text={text} draw={draw} />
        ))}
      </View>
    </View>
  );
}

/** The career down a line, with the dates at its left. */
export function Timeline({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = { accent, sizes: ROOMY, hasRule: false, noHeadings: true };
  const inset = DATES + 17.5;
  const title = (text: string) => (
    <Text
      style={{
        fontSize: 12,
        fontWeight: 700,
        color: accent,
        marginLeft: inset,
        marginTop: 16,
        marginBottom: 7,
      }}
    >
      {T(text)}
    </Text>
  );
  return (
    <Page size="A4" style={[base.page, { paddingVertical: 42, paddingRight: 44, paddingLeft: 26 }]}>
      <View style={{ marginLeft: inset }}>
        <Text style={{ fontSize: 25, fontWeight: 700, lineHeight: 1.15 }}>{T(document.name)}</Text>
        {document.headline ? (
          <Text style={{ fontSize: 12, color: accent, fontWeight: 600, marginTop: 2 }}>
            {T(document.headline)}
          </Text>
        ) : null}
        {document.contact.length > 0 ? (
          <View style={{ marginTop: 4, fontSize: 9.5 }}>
            <ContactRow items={document.contact} />
          </View>
        ) : null}
      </View>
      {document.sections.map((section, index) => {
        const stops: ResumeJob[] | null =
          section.kind === 'experience'
            ? section.jobs
            : section.kind === 'education'
              ? section.entries.map((entry) => ({
                  title: entry.title,
                  company: entry.place,
                  location: entry.marks ?? null,
                  dates: entry.dates,
                  points: [],
                }))
              : null;
        return stops ? (
          <View key={index}>
            {title(section.title)}
            {stops.map((job, at) => (
              <Stop key={at} job={job} draw={draw} isLast={at === stops.length - 1} />
            ))}
          </View>
        ) : (
          <View key={index}>
            {section.kind === 'summary' ? <View style={{ height: 12 }} /> : title(section.title)}
            <View style={{ marginLeft: inset }}>
              <Section section={section} draw={draw} />
            </View>
          </View>
        );
      })}
      <Foot name={document.name} />
    </Page>
  );
}

/** Each main skill with the work that shows it, before the jobs. */
export function SkillsFirst({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = {
    accent,
    sizes: { ...ROOMY, heading: 12, headingTop: 16 },
    hasRule: false,
    heading: 'band',
  };
  return (
    <Page size="A4" style={[base.page, { paddingVertical: 42, paddingHorizontal: 46 }]}>
      <Text style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, color: accent }}>
        {T(document.name)}
      </Text>
      {document.headline ? (
        <Text style={{ fontSize: 12, color: SOFT, marginTop: 2 }}>{T(document.headline)}</Text>
      ) : null}
      {document.contact.length > 0 ? (
        <View style={{ marginTop: 4, fontSize: 9.5 }}>
          <ContactRow items={document.contact} />
        </View>
      ) : null}
      <Sections sections={document.sections} draw={draw} />
      <Foot name={document.name} />
    </Page>
  );
}

/** Larger type and wide margins, so that a short history still looks finished. */
export function Starter({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = {
    accent,
    sizes: {
      ...ROOMY,
      heading: 13,
      headingTop: 19,
      headingBottom: 8,
      title: 11.5,
      jobGap: 11,
      pointGap: 3.5,
    },
    hasRule: false,
    heading: 'bar',
  };
  return (
    <Page
      size="A4"
      style={[
        base.page,
        { paddingVertical: 50, paddingHorizontal: 54, fontSize: 11, lineHeight: 1.45 },
      ]}
    >
      <Text style={{ fontSize: 31, fontWeight: 700, lineHeight: 1.12, color: INK }}>
        {T(document.name)}
      </Text>
      {document.headline ? (
        <Text style={{ fontSize: 13.5, color: accent, fontWeight: 600, marginTop: 4 }}>
          {T(document.headline)}
        </Text>
      ) : null}
      {document.contact.length > 0 ? (
        <View style={{ marginTop: 6, fontSize: 10.5 }}>
          <ContactRow items={document.contact} gap={14} />
        </View>
      ) : null}
      <Sections sections={document.sections} draw={draw} />
      <Foot name={document.name} />
    </Page>
  );
}

/** Four places on one line: what, where, marks, when. Text at fixed widths, not a table. */
function Marks({ section, draw }: { section: ResumeDocSection; draw: Draw }) {
  if (section.kind !== 'education') return null;
  const hasMarks = section.entries.some((entry) => entry.marks);
  return (
    <View>
      <CampusBand title={section.title} accent={draw.accent} />
      {section.entries.map((entry, index) => (
        <View
          key={index}
          wrap={false}
          style={{
            flexDirection: 'row',
            paddingVertical: 3.5,
            paddingHorizontal: 6,
            borderTopWidth: index === 0 ? 0 : 0.5,
            borderTopColor: '#c9cdd9',
          }}
        >
          <Text style={{ width: '34%', paddingRight: 8, fontWeight: 600 }}>{T(entry.title)}</Text>
          <Text style={{ width: hasMarks ? '34%' : '50%', paddingRight: 8 }}>
            {T(entry.place ?? '')}
          </Text>
          {hasMarks ? (
            <Text style={{ width: '16%', paddingRight: 8, fontWeight: 700 }}>
              {T(entry.marks ?? '')}
            </Text>
          ) : null}
          <Text style={{ width: '16%', textAlign: 'right', color: SOFT }}>
            {T(entry.dates ?? '')}
          </Text>
        </View>
      ))}
    </View>
  );
}

const CampusBand = ({ title, accent }: { title: string; accent: string }) => (
  <View
    style={{
      backgroundColor: TINT,
      marginTop: 9,
      marginBottom: 4,
      paddingVertical: 2.5,
      paddingHorizontal: 6,
    }}
  >
    <Text style={{ fontSize: 10, fontWeight: 700, color: accent }}>{T(title)}</Text>
  </View>
);

/** The shape college placement cells use: marks first, bands, dense lines. */
export function Campus({ document, look }: Props) {
  const accent = accentOf(look);
  const draw: Draw = {
    accent,
    sizes: {
      ...TIGHT,
      heading: 10,
      headingTop: 9,
      headingBottom: 4,
      title: 9.6,
      jobGap: 5,
      pointGap: 1.5,
    },
    hasRule: false,
    heading: 'band',
  };
  return (
    <Page
      size="A4"
      style={[
        base.page,
        { paddingVertical: 34, paddingHorizontal: 38, fontSize: 9.5, lineHeight: 1.38 },
      ]}
    >
      <View
        style={[
          base.row,
          {
            alignItems: 'flex-end',
            borderBottomWidth: 1.5,
            borderBottomColor: accent,
            paddingBottom: 6,
          },
        ]}
      >
        <View style={base.grow}>
          <Text style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.2 }}>{T(document.name)}</Text>
          {document.headline ? (
            <Text style={{ fontSize: 10.5, color: SOFT }}>{T(document.headline)}</Text>
          ) : null}
        </View>
        <View style={{ width: 190, marginLeft: 16, alignItems: 'flex-end', fontSize: 9 }}>
          {document.contact.map((item, index) => (
            <ContactText key={index} item={item} />
          ))}
        </View>
      </View>
      {document.sections.map((section, index) =>
        section.kind === 'education' ? (
          <Marks key={index} section={section} draw={draw} />
        ) : (
          <Section key={index} section={section} draw={draw} />
        ),
      )}
      <Foot name={document.name} />
    </Page>
  );
}
