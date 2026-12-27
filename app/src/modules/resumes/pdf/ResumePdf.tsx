import { Document, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import {
  ACCENT_HEX,
  type ContactItem,
  type ResumeDocSection,
  type ResumeDocument,
  type ResumeJob,
  type ResumeLook,
} from '../types';
import { FONTS, printable } from './fonts';

/**
 * The four formats as PDF pages. Everything is real text in reading order, so a machine that
 * reads resumes gets the same words a person sees. A heading never stands alone at the foot of a
 * page: it is kept with the first item under it, and a single line is never cut in two.
 */

const INK = '#1f2433';
const SOFT = '#3d4256';
const MUTE = '#5b6072';
const RULE = '#d9dce5';
const TINT = '#f3f4f8';
const SIDE = 176;

const base = StyleSheet.create({
  page: { fontFamily: FONTS, color: INK, fontSize: 10, lineHeight: 1.42 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  grow: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  mute: { color: MUTE },
  soft: { color: SOFT },
  link: { color: SOFT, textDecoration: 'none' },
  strong: { fontWeight: 600 },
  dates: { color: MUTE, marginLeft: 14, flexShrink: 0 },
  point: { flexDirection: 'row' },
  dot: { width: 11, flexShrink: 0 },
  contact: { flexDirection: 'row', flexWrap: 'wrap' },
  foot: {
    position: 'absolute',
    // From the top of an A4 page: text worked out per page is not drawn when set from the bottom.
    top: 818,
    left: 44,
    right: 44,
    fontSize: 8,
    lineHeight: 1,
    color: MUTE,
    textAlign: 'right',
  },
});

/** What differs between formats, in points. */
interface Sizes {
  heading: number;
  headingTop: number;
  headingBottom: number;
  title: number;
  jobGap: number;
  pointGap: number;
  /** Title, employer and place on one line. */
  isTight: boolean;
}
const ROOMY: Sizes = {
  heading: 11.5,
  headingTop: 14,
  headingBottom: 6,
  title: 10.5,
  jobGap: 9,
  pointGap: 2.5,
  isTight: false,
};
const TIGHT: Sizes = {
  heading: 9.6,
  headingTop: 7,
  headingBottom: 3,
  title: 9,
  jobGap: 4.5,
  pointGap: 1,
  isTight: true,
};

interface Draw {
  accent: string;
  sizes: Sizes;
  hasRule: boolean;
}

const T = printable;

function Heading({ children, draw }: { children: string; draw: Draw }) {
  const { sizes, accent, hasRule } = draw;
  return (
    <View
      style={{
        marginTop: sizes.headingTop,
        marginBottom: sizes.headingBottom,
        ...(hasRule
          ? {
              borderBottomWidth: 0.75,
              borderBottomColor: RULE,
              paddingBottom: sizes.isTight ? 1 : 3,
            }
          : {}),
      }}
    >
      <Text style={{ fontSize: sizes.heading, fontWeight: 700, color: accent, lineHeight: 1.25 }}>
        {children}
      </Text>
    </View>
  );
}

function Point({ text, draw }: { text: string; draw: Draw }) {
  return (
    <View style={[base.point, { marginTop: draw.sizes.pointGap }]} wrap={false}>
      <Text style={[base.dot, { color: draw.accent }]}>•</Text>
      <Text style={base.grow}>{T(text)}</Text>
    </View>
  );
}

function JobHead({ job, draw }: { job: ResumeJob; draw: Draw }) {
  const where = [job.company, job.location].filter(Boolean).join(' · ');
  const { sizes } = draw;
  return (
    <>
      <View style={base.row}>
        <Text style={base.grow}>
          <Text style={{ fontSize: sizes.title, fontWeight: 600 }}>{T(job.title)}</Text>
          {sizes.isTight && where ? <Text style={base.soft}>{`  ${T(where)}`}</Text> : null}
        </Text>
        {job.dates ? <Text style={base.dates}>{T(job.dates)}</Text> : null}
      </View>
      {!sizes.isTight && where ? <Text style={base.soft}>{T(where)}</Text> : null}
    </>
  );
}

/** A heading held to its first item, then the rest. */
function Block({
  title,
  first,
  children,
  draw,
}: {
  title: string;
  first: ReactNode;
  children?: ReactNode;
  draw: Draw;
}) {
  return (
    <View>
      <View wrap={false}>
        {title ? <Heading draw={draw}>{T(title)}</Heading> : null}
        {first}
      </View>
      {children}
    </View>
  );
}

function Section({ section, draw }: { section: ResumeDocSection; draw: Draw }) {
  const { sizes, accent } = draw;
  switch (section.kind) {
    case 'summary': {
      const [first = '', ...rest] = section.paragraphs;
      return (
        <Block title={section.title} draw={draw} first={<Text>{T(first)}</Text>}>
          {rest.map((text, index) => (
            <Text key={index} style={{ marginTop: 3 }}>
              {T(text)}
            </Text>
          ))}
        </Block>
      );
    }
    case 'text': {
      const [first = '', ...rest] = section.lines;
      return (
        <Block title={section.title} draw={draw} first={<Text>{T(first)}</Text>}>
          {rest.map((text, index) => (
            <Text key={index}>{T(text)}</Text>
          ))}
        </Block>
      );
    }
    case 'results':
      return (
        <View wrap={false}>
          <Heading draw={draw}>{section.title}</Heading>
          <View style={{ borderLeftWidth: 2.5, borderLeftColor: accent, paddingLeft: 12 }}>
            {section.items.map((item, index) => (
              <View key={index} style={{ marginTop: index === 0 ? 0 : 6 }}>
                <Text style={{ fontWeight: 600, fontSize: 10.5 }}>{T(item.text)}</Text>
                <Text style={[base.mute, { fontSize: 9 }]}>{T(item.from)}</Text>
              </View>
            ))}
          </View>
        </View>
      );
    case 'experience': {
      const entry = (job: ResumeJob, index: number) => (
        <View key={index} style={{ marginTop: index === 0 ? 0 : sizes.jobGap }}>
          <View wrap={false}>
            {index === 0 && section.title ? (
              <Heading draw={draw}>{T(section.title)}</Heading>
            ) : null}
            <JobHead job={job} draw={draw} />
            {job.points[0] !== undefined ? <Point text={job.points[0]} draw={draw} /> : null}
          </View>
          {job.points.slice(1).map((point, at) => (
            <Point key={at} text={point} draw={draw} />
          ))}
        </View>
      );
      return <View>{section.jobs.map(entry)}</View>;
    }
    case 'education': {
      const entry = (item: (typeof section.entries)[number], index: number) => (
        <View key={index} style={{ marginTop: index === 0 ? 0 : sizes.jobGap / 2 }} wrap={false}>
          <JobHead
            job={{
              title: item.title,
              company: item.place,
              location: null,
              dates: item.dates,
              points: [],
            }}
            draw={draw}
          />
        </View>
      );
      const [first, ...rest] = section.entries;
      return (
        <Block title={section.title} draw={draw} first={first ? entry(first, 0) : null}>
          {rest.map((item, index) => entry(item, index + 1))}
        </Block>
      );
    }
    case 'skills':
      return (
        <Block
          title={section.title}
          draw={draw}
          first={<Text>{T(section.skills.join(', '))}</Text>}
        />
      );
  }
}

function ContactText({ item }: { item: ContactItem }) {
  return item.href ? (
    <Link src={item.href} style={base.link}>
      {T(item.text)}
    </Link>
  ) : (
    <Text style={base.soft}>{T(item.text)}</Text>
  );
}

/** Contact lines side by side, each kept whole. */
function ContactRow({ items, gap = 12 }: { items: ContactItem[]; gap?: number }) {
  return (
    <View style={base.contact}>
      {items.map((item, index) => (
        <View key={index} style={{ marginRight: gap }}>
          <ContactText item={item} />
        </View>
      ))}
    </View>
  );
}

const Foot = ({ name }: { name: string }) => (
  <Text
    fixed
    style={base.foot}
    render={({ pageNumber, totalPages }) =>
      totalPages > 1 ? `${T(name)}, page ${pageNumber} of ${totalPages}` : ''
    }
  />
);

function OneColumn({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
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

function Compact({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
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

function SideHeading({ children, accent }: { children: string; accent: string }) {
  return (
    <Text
      style={{ fontSize: 11, fontWeight: 700, color: accent, marginBottom: 5, lineHeight: 1.25 }}
    >
      {T(children)}
    </Text>
  );
}

function SideSection({ section, accent }: { section: ResumeDocSection; accent: string }) {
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
          {entry.dates ? <Text style={base.mute}>{T(entry.dates)}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function Modern({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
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

/** No clock in the file: the same resume is the same bytes, today and on a second try tomorrow. */
export const NO_DATE = new Date(0);

export function ResumePdf({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
  const page =
    look.format === 'modern' ? (
      <Modern document={document} look={look} />
    ) : look.format === 'compact' ? (
      <Compact document={document} look={look} />
    ) : (
      <OneColumn document={document} look={look} />
    );
  return (
    <Document
      title={`${T(document.name)} - Resume`}
      author={T(document.name)}
      language="en-IN"
      creationDate={NO_DATE}
      modificationDate={NO_DATE}
    >
      {page}
    </Document>
  );
}
