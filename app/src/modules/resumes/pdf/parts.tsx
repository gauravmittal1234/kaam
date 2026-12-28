import { Link, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import type { ContactItem, ResumeDocSection, ResumeJob } from '../types';
import { FONTS, printable } from './fonts';

/**
 * What every template is made of, as PDF. Everything is real text in reading order, so a machine that
 * reads resumes gets the same words a person sees. A heading never stands alone at the foot of a
 * page: it is kept with the first item under it, and a single line is never cut in two.
 */

export const INK = '#1f2433';
export const SOFT = '#3d4256';
export const MUTE = '#5b6072';
export const RULE = '#d9dce5';
export const TINT = '#f3f4f8';
export const SIDE = 176;

export const base = StyleSheet.create({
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

/** What differs between templates, in points. */
export interface Sizes {
  heading: number;
  headingTop: number;
  headingBottom: number;
  title: number;
  jobGap: number;
  pointGap: number;
  /** Title, employer and place on one line. */
  isTight: boolean;
}
export const ROOMY: Sizes = {
  heading: 11.5,
  headingTop: 14,
  headingBottom: 6,
  title: 10.5,
  jobGap: 9,
  pointGap: 2.5,
  isTight: false,
};
export const TIGHT: Sizes = {
  heading: 9.6,
  headingTop: 7,
  headingBottom: 3,
  title: 9,
  jobGap: 4.5,
  pointGap: 1,
  isTight: true,
};

export interface Draw {
  accent: string;
  sizes: Sizes;
  hasRule: boolean;
  /** plain: as written. caps: in capitals, never spaced apart: that breaks reading by machine. */
  heading?: 'plain' | 'caps' | 'centre' | 'band' | 'bar';
  /** Whose name leads a job: its title, or the employer with the place at the edge. */
  job?: 'title' | 'employer';
  /** Section titles stand elsewhere, in the margin. */
  noHeadings?: boolean;
}

export const T = printable;

export function Heading({ children, draw }: { children: string; draw: Draw }) {
  const { sizes, accent, hasRule, heading = 'plain', noHeadings } = draw;
  if (noHeadings) return null;
  const isCaps = heading === 'caps' || heading === 'centre';
  return (
    <View
      style={{
        marginTop: sizes.headingTop,
        marginBottom: sizes.headingBottom,
        ...(hasRule
          ? {
              borderBottomWidth: isCaps ? 1 : 0.75,
              borderBottomColor: isCaps ? accent : RULE,
              paddingBottom: sizes.isTight ? 1 : isCaps ? 2 : 3,
            }
          : {}),
        ...(heading === 'band'
          ? { backgroundColor: TINT, paddingVertical: 2.5, paddingHorizontal: 6 }
          : {}),
        ...(heading === 'bar'
          ? { borderLeftWidth: 4, borderLeftColor: accent, paddingLeft: 8 }
          : {}),
      }}
    >
      <Text
        style={{
          fontSize: sizes.heading,
          fontWeight: 700,
          color: accent,
          lineHeight: 1.25,
          textAlign: heading === 'centre' ? 'center' : 'left',
        }}
      >
        {isCaps ? children.toLocaleUpperCase('en-IN') : children}
      </Text>
    </View>
  );
}

export function Point({ text, draw }: { text: string; draw: Draw }) {
  return (
    <View style={[base.point, { marginTop: draw.sizes.pointGap }]} wrap={false}>
      <Text style={[base.dot, { color: draw.accent }]}>•</Text>
      <Text style={base.grow}>{T(text)}</Text>
    </View>
  );
}

export function JobHead({ job, draw }: { job: ResumeJob; draw: Draw }) {
  const { sizes } = draw;
  const link = job.link ? (
    <Link src={job.link.href} style={[base.link, { color: draw.accent }]}>
      {T(job.link.text)}
    </Link>
  ) : null;
  if (draw.job === 'employer' && job.company) {
    return (
      <>
        <View style={base.row}>
          <Text style={[base.grow, { fontSize: sizes.title, fontWeight: 700 }]}>
            {T(job.company)}
          </Text>
          {job.location ? <Text style={base.dates}>{T(job.location)}</Text> : null}
        </View>
        <View style={base.row}>
          <Text style={[base.grow, base.soft]}>{T(job.title)}</Text>
          {job.dates ? <Text style={base.dates}>{T(job.dates)}</Text> : null}
        </View>
        {link}
      </>
    );
  }
  const where = [job.company, job.location].filter(Boolean).join(' · ');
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
      {link}
    </>
  );
}

/** Large figures side by side, each over the whole line it was taken from. */
export function Tiles({
  items,
  accent,
  size = 19,
}: {
  items: { text: string; from: string; figure?: string | undefined }[];
  accent: string;
  size?: number;
}) {
  return (
    <View style={{ flexDirection: 'row' }} wrap={false}>
      {items.map((item, index) => (
        <View
          key={index}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            marginLeft: index === 0 ? 0 : 12,
            borderTopWidth: 2,
            borderTopColor: accent,
            paddingTop: 7,
          }}
        >
          <Text style={{ fontSize: size, fontWeight: 700, color: accent, lineHeight: 1.15 }}>
            {T(item.figure ?? '')}
          </Text>
          <Text style={{ fontSize: 9, marginTop: 4, lineHeight: 1.38 }}>{T(item.text)}</Text>
          <Text style={[base.mute, { fontSize: 8.5, marginTop: 2 }]}>{T(item.from)}</Text>
        </View>
      ))}
    </View>
  );
}

/** A line of work under the skill it shows, with where it was done. */
function Proof({ item, draw }: { item: { text: string; from: string }; draw: Draw }) {
  return (
    <View style={[base.point, { marginTop: draw.sizes.pointGap }]} wrap={false}>
      <Text style={[base.dot, { color: draw.accent }]}>•</Text>
      <Text style={base.grow}>
        {T(item.text)} <Text style={base.mute}>{T(item.from)}</Text>
      </Text>
    </View>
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

export function Section({ section, draw }: { section: ResumeDocSection; draw: Draw }) {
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
      if (section.isList) {
        return (
          <Block title={section.title} draw={draw} first={<Point text={first} draw={draw} />}>
            {rest.map((text, index) => (
              <Point key={index} text={text} draw={draw} />
            ))}
          </Block>
        );
      }
      return (
        <Block title={section.title} draw={draw} first={<Text>{T(first)}</Text>}>
          {rest.map((text, index) => (
            <Text key={index}>{T(text)}</Text>
          ))}
        </Block>
      );
    }
    case 'results':
      if (section.items.every((item) => item.figure)) {
        return (
          <View wrap={false}>
            <Heading draw={draw}>{section.title}</Heading>
            <Tiles items={section.items} accent={accent} />
          </View>
        );
      }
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
    case 'proof':
      return (
        <View>
          {section.skills.map((skill, index) => (
            <View key={skill.name} style={{ marginTop: index === 0 ? 0 : 7 }}>
              <View wrap={false}>
                {index === 0 ? <Heading draw={draw}>{section.title}</Heading> : null}
                <Text style={{ fontSize: sizes.title, fontWeight: 600, color: accent }}>
                  {T(skill.name)}
                </Text>
                {skill.points[0] ? <Proof item={skill.points[0]} draw={draw} /> : null}
              </View>
              {skill.points.slice(1).map((item, at) => (
                <Proof key={at} item={item} draw={draw} />
              ))}
            </View>
          ))}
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
              location: item.marks ?? null,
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
    case 'skills': {
      const [group, ...more] = section.groups ?? [];
      const row = ({ title, skills }: { title: string; skills: string[] }, at: number) => (
        <View
          key={title}
          style={{ flexDirection: 'row', marginTop: at === 0 ? 0 : 2 }}
          wrap={false}
        >
          <Text style={{ width: 128, flexShrink: 0, fontWeight: 600 }}>{title}</Text>
          <Text style={base.grow}>{T(skills.join(', '))}</Text>
        </View>
      );
      if (group) {
        return (
          <Block title={section.title} draw={draw} first={row(group, 0)}>
            {more.map((item, index) => row(item, index + 1))}
          </Block>
        );
      }
      return (
        <Block
          title={section.title}
          draw={draw}
          first={<Text>{T(section.skills.join(', '))}</Text>}
        />
      );
    }
  }
}

export function ContactText({ item, colour = SOFT }: { item: ContactItem; colour?: string }) {
  return item.href ? (
    <Link src={item.href} style={[base.link, { color: colour }]}>
      {T(item.text)}
    </Link>
  ) : (
    <Text style={{ color: colour }}>{T(item.text)}</Text>
  );
}

/** Contact lines side by side, each kept whole. */
export function ContactRow({ items, gap = 12 }: { items: ContactItem[]; gap?: number }) {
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

export const Foot = ({ name }: { name: string }) => (
  <Text
    fixed
    style={base.foot}
    render={({ pageNumber, totalPages }) =>
      totalPages > 1 ? `${T(name)}, page ${pageNumber} of ${totalPages}` : ''
    }
  />
);
