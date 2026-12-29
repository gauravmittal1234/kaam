import { Document, Page, Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import {
  factsOf,
  itemsOf,
  minutesToRead,
  stepsOf,
  textOf,
  textsOf,
  weeksText,
  type Study,
  type StudyItem,
  type StudySection,
  type StudyStep,
} from '@/modules/study/grammar';
import type { ContactItem } from '../types';
import { FONTS, printable as T, SERIF_FONTS } from './fonts';
import { NO_DATE } from './ResumePdf';

/**
 * A structured case study as a document to send: a cover band, the whole of it in three lines,
 * then the parts, with the plan drawn on its weeks. Two to four pages. Nothing is cut: a longer
 * text takes more pages, and a heading never stands at the foot of one without what it is for.
 */

const INK = '#12142b';
const SOFT = '#3a3d55';
const MUTE = '#5a5e72';
const LINE = '#d9dce6';
const TINT = '#f5f6fa';
const MAR = '#ffb020';
const MAR_SOFT = '#fff4de';

const SIDE = 46;
const WIDTH = 595.28 - SIDE * 2;
const TOP = 26;
const SIZE = 9.5;
const LEAD = 1.48;
/** Reading text is held to this, so that a line is not lost on the way back. */
const READ = 372;

/** From the top of an A4 page, 842 points high. */
const FOOT = {
  position: 'absolute',
  top: 803,
  left: SIDE,
  right: SIDE,
  fontSize: 8,
  lineHeight: 1.4,
  color: MUTE,
} as const;

const serif = { fontFamily: SERIF_FONTS, fontWeight: 600 } as const;
const label = { fontSize: 8, fontWeight: 600, color: MUTE, lineHeight: 1.4 } as const;

export interface StudyPaper {
  title: string | null;
  author: string;
  contact: ContactItem[];
  study: Study;
}

/** What fits beside the page number. */
const oneLine = (text: string) =>
  text.length > 90 ? `${text.slice(0, 88).replace(/\s+\S*$/, '')}…` : text;

export function StudyPdf({ title, author, contact, study }: StudyPaper) {
  const name = T(author);
  return (
    <Document
      title={`${name} - Case study`}
      author={name}
      language="en-IN"
      creationDate={NO_DATE}
      modificationDate={NO_DATE}
    >
      <Page
        size="A4"
        style={{
          fontFamily: FONTS,
          fontSize: SIZE,
          lineHeight: LEAD,
          color: SOFT,
          paddingTop: TOP,
          paddingBottom: 45,
          paddingHorizontal: SIDE,
        }}
      >
        <View fixed style={{ ...FOOT, borderTop: `0.75pt solid ${LINE}`, height: 1 }} />
        <Text fixed style={{ ...FOOT, top: FOOT.top + 7, right: 90 }}>
          {oneLine([name, title ? T(title) : null].filter(Boolean).join('  ·  '))}
        </Text>
        <Text
          fixed
          style={{ ...FOOT, top: FOOT.top + 7, left: 400, textAlign: 'right' }}
          render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`}
        />
        <Cover title={title} name={name} contact={contact} study={study} />
        {study.sections.map((section, index) => {
          // What is asked for and what is asked stand side by side.
          const [before, after] = [study.sections[index - 1], study.sections[index + 1]];
          if (section.kind === 'questions' && before?.kind === 'needs') return null;
          return section.kind === 'needs' && after?.kind === 'questions' ? (
            <View key={index} wrap={false} style={{ flexDirection: 'row', columnGap: 22 }}>
              <Points section={section} columns={1} />
              <Points section={after} columns={1} />
            </View>
          ) : (
            <Part key={index} section={section} />
          );
        })}
      </Page>
    </Document>
  );
}

function Cover({
  title,
  name,
  contact,
  study,
}: {
  title: string | null;
  name: string;
  contact: ContactItem[];
  study: Study;
}) {
  const minutes = minutesToRead(study);
  const size = !title || title.length <= 50 ? 31 : title.length <= 90 ? 25 : 20;
  return (
    <View
      style={{
        marginTop: -TOP,
        marginHorizontal: -SIDE - 1,
        paddingTop: 34,
        paddingBottom: 20,
        paddingHorizontal: SIDE + 1,
        backgroundColor: INK,
        color: '#ffffff',
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', fontSize: 9 }}>
        <Text style={{ maxWidth: WIDTH - 120, color: MAR, fontWeight: 600 }}>
          {study.madeFor ? `For ${T(study.madeFor)}` : 'Case study'}
        </Text>
        <Text style={{ color: '#c9cbd8' }}>{`${minutes} minute read`}</Text>
      </View>
      {title ? (
        <Text
          style={{
            ...serif,
            fontSize: size,
            lineHeight: 1.14,
            marginTop: 24,
            maxWidth: WIDTH - 40,
          }}
        >
          {T(title)}
        </Text>
      ) : null}
      <View
        style={{
          marginTop: 22,
          paddingTop: 11,
          borderTop: '0.75pt solid #4a4d66',
          flexDirection: 'row',
          flexWrap: 'wrap',
          columnGap: 16,
          rowGap: 2,
          fontSize: 9,
        }}
      >
        <Text style={{ fontWeight: 600, fontSize: 10 }}>{name}</Text>
        {contact.map((item, index) => (
          <Text key={index} style={{ color: '#c9cbd8', paddingTop: 0.8 }}>
            {T(item.text)}
          </Text>
        ))}
      </View>
    </View>
  );
}

const Body = ({ children, isRead = false }: { children: ReactNode; isRead?: boolean }) => (
  <Text style={{ maxWidth: isRead ? READ : undefined }} orphans={2} widows={2}>
    {children}
  </Text>
);

/** The headline over its words, and at the end of the line what part of the study it is. */
function Head({ section }: { section: StudySection }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
      <Text style={{ ...serif, flex: 1, fontSize: 15.5, lineHeight: 1.22, color: INK }}>
        {T(section.headline ?? section.name)}
      </Text>
      {section.headline ? (
        <Text style={{ ...label, paddingLeft: 24, paddingTop: 5 }}>{T(section.name)}</Text>
      ) : null}
    </View>
  );
}

/** A part: its heading held together with its first row, the others free to go to the next page. */
function Frame({
  section,
  rows,
  gap = 0,
}: {
  section: StudySection;
  rows: ReactNode[];
  gap?: number;
}) {
  const [first, ...rest] = rows;
  return (
    <View style={{ marginTop: 17 }}>
      <View wrap={false}>
        <View style={{ borderTop: `1pt solid ${INK}`, marginBottom: 7 }} />
        <Head section={section} />
        {first}
      </View>
      {rest.map((row, index) => (
        <View key={index} wrap={false} style={{ marginTop: gap }}>
          {row}
        </View>
      ))}
    </View>
  );
}

function Part({ section }: { section: StudySection }) {
  switch (section.kind) {
    case 'summary':
      return <Summary section={section} />;
    case 'problem':
      return <Problem section={section} />;
    case 'proof':
      return <Proof section={section} />;
    case 'options':
      return <Options section={section} />;
    case 'plan':
      return <Plan section={section} />;
    case 'week':
    case 'needs':
    case 'questions':
      return <Points section={section} />;
    case 'measures':
      return <Measures section={section} />;
    case 'risks':
      return <Risks section={section} />;
    case 'impact':
      return <Impact section={section} />;
    default:
      return (
        <Frame
          section={section}
          gap={6}
          rows={section.lines.map((line, index) => (
            <Body key={index} isRead>
              {T(line.text)}
            </Body>
          ))}
        />
      );
  }
}

const BOX = {
  problem: 'The problem',
  proposal: 'What I propose',
  first: 'First result to look for',
};

function Summary({ section }: { section: StudySection }) {
  const loose = textsOf(section.lines, 'text');
  const boxes = (['problem', 'proposal', 'first'] as const).flatMap((key) => {
    const text = textOf(section.lines, key);
    return text ? [{ key, text }] : [];
  });
  return (
    <View wrap={false}>
      {boxes.length > 0 ? (
        <View
          style={{
            flexDirection: 'row',
            marginHorizontal: -SIDE - 1,
            paddingHorizontal: SIDE + 1,
            paddingTop: 13,
            paddingBottom: 14,
            columnGap: 20,
            backgroundColor: MAR,
          }}
        >
          {boxes.map(({ key, text }) => (
            <View key={key} style={{ flex: 1 }}>
              <Text style={{ fontSize: 9, fontWeight: 700, color: INK, marginBottom: 3 }}>
                {BOX[key]}
              </Text>
              <Text style={{ fontSize: SIZE, color: INK, lineHeight: 1.42 }}>{T(text)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {loose.map((text, index) => (
        <Body key={index}>{T(text)}</Body>
      ))}
    </View>
  );
}

function Problem({ section }: { section: StudySection }) {
  const facts = factsOf(section);
  const asides = [
    ['Who feels it', textOf(section.lines, 'who')],
    ['What it may cost, as I read it', textOf(section.lines, 'cost')],
  ].filter((item): item is [string, string] => item[1] !== null);
  const rows: ReactNode[] = [
    <View key="story" style={{ flexDirection: 'row', columnGap: 24 }}>
      <View style={{ flex: 1, rowGap: 6 }}>
        {textsOf(section.lines, 'text').map((text, index) => (
          <Body key={index}>{T(text)}</Body>
        ))}
      </View>
      {asides.length > 0 ? (
        <View style={{ width: 176, rowGap: 8 }}>
          {asides.map(([title, text]) => (
            <View key={title} style={{ paddingLeft: 10, borderLeft: `2pt solid ${MAR}` }}>
              <Text style={{ ...label, color: INK }}>{title}</Text>
              <Text style={{ fontSize: 9, lineHeight: LEAD }}>{T(text)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>,
  ];
  if (facts.length > 0) {
    rows.push(
      <View
        key="facts"
        style={{ backgroundColor: TINT, paddingVertical: 9, paddingHorizontal: 12 }}
      >
        <Text style={{ ...label, marginBottom: 3 }}>What points to it, and where I read it</Text>
        {facts.map((fact, index) => (
          <View
            key={index}
            style={{
              flexDirection: 'row',
              columnGap: 14,
              paddingVertical: 3.5,
              borderTop: index > 0 ? `0.75pt solid ${LINE}` : undefined,
            }}
          >
            <Text style={{ flex: 1, color: INK }}>{T(fact.text)}</Text>
            {fact.source ? (
              <Text style={{ width: 152, fontSize: 8.5, lineHeight: LEAD, color: MUTE }}>
                {T(fact.source)}
              </Text>
            ) : null}
          </View>
        ))}
      </View>,
    );
  }
  return <Frame section={section} rows={rows} gap={9} />;
}

function Proof({ section }: { section: StudySection }) {
  const { lead, items } = itemsOf(section);
  return (
    <Frame
      section={section}
      gap={0}
      rows={[
        ...lead.map((line, index) => <Body key={`lead-${index}`}>{T(line.text)}</Body>),
        ...items.map((item, index) => {
          const figure = textOf(item, 'figure');
          return (
            <View
              key={index}
              style={{
                flexDirection: 'row',
                paddingVertical: 8,
                borderTop: index > 0 ? `0.75pt solid ${LINE}` : undefined,
              }}
            >
              <Text
                style={{
                  ...serif,
                  width: 158,
                  paddingRight: 14,
                  fontSize: !figure || figure.length > 22 ? 13 : figure.length > 12 ? 16 : 20,
                  lineHeight: 1.15,
                  color: INK,
                }}
              >
                {figure ? T(figure) : ''}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: 600, color: INK }}>{T(item[0]?.text ?? '')}</Text>
                {textsOf(item, 'here').map((text, at) => (
                  <Text key={at} style={{ marginTop: 2 }}>
                    {T(text)}
                  </Text>
                ))}
              </View>
            </View>
          );
        }),
      ]}
    />
  );
}

/** A table: a line of column names over the first row, and never a row cut in two. */
function Table({
  section,
  columns,
  rows,
  foot,
}: {
  section: StudySection;
  columns: { name: string; width: number }[];
  rows: { cells: ReactNode[]; isStrong?: boolean }[];
  foot?: ReactNode;
}) {
  const line = (cells: ReactNode[], style: object = {}, key?: number) => (
    <View key={key} style={{ flexDirection: 'row', ...style }}>
      {cells.map((cell, index) => (
        <View key={index} style={{ width: columns[index]?.width, paddingHorizontal: 7 }}>
          {cell}
        </View>
      ))}
    </View>
  );
  const drawn = rows.map((row, index) =>
    line(
      row.cells,
      {
        paddingVertical: 7,
        backgroundColor: row.isStrong ? MAR_SOFT : undefined,
        borderBottom: `0.75pt solid ${LINE}`,
      },
      index,
    ),
  );
  const [first, ...rest] = drawn;
  return (
    <Frame
      section={section}
      rows={[
        <View key="first">
          {line(
            columns.map((column) => (
              <Text key={column.name} style={label}>
                {column.name}
              </Text>
            )),
            { paddingTop: 3, paddingBottom: 4, borderBottom: `0.75pt solid ${INK}` },
          )}
          {first}
        </View>,
        ...rest,
        ...(foot ? [foot] : []),
      ]}
    />
  );
}

const share = (parts: number[]) => {
  const all = parts.reduce((sum, part) => sum + part, 0);
  return parts.map((part) => (WIDTH * part) / all);
};

const strong = (text: string) => (
  <Text style={{ fontSize: SIZE, fontWeight: 600, color: INK, lineHeight: 1.35 }}>{T(text)}</Text>
);
const cell = (item: StudyItem, key: Parameters<typeof textOf>[1]) => (
  <Text style={{ fontSize: 9, lineHeight: 1.42 }}>{T(textOf(item, key) ?? '')}</Text>
);

function Options({ section }: { section: StudySection }) {
  const [a = 0, b = 0, c = 0, d = 0] = share([25, 33, 21, 21]);
  return (
    <Table
      section={section}
      columns={[
        { name: 'Option', width: a },
        { name: 'What it is, and why it is or is not first', width: b },
        { name: 'What it gives', width: c },
        { name: 'What it costs', width: d },
      ]}
      rows={itemsOf(section).items.map((item) => {
        const isPicked = item[0]?.key === 'picked';
        return {
          isStrong: isPicked,
          cells: [
            <View key="name">
              {strong(item[0]?.text ?? '')}
              {isPicked ? (
                <Text
                  style={{
                    alignSelf: 'flex-start',
                    marginTop: 5,
                    paddingHorizontal: 6,
                    paddingVertical: 1.5,
                    fontSize: 8,
                    fontWeight: 700,
                    color: INK,
                    backgroundColor: MAR,
                  }}
                >
                  My pick
                </Text>
              ) : null}
            </View>,
            <View key="what">
              {cell(item, 'what')}
              <Text style={{ fontSize: 9, lineHeight: 1.42, marginTop: 3, color: INK }}>
                {T(textOf(item, 'why') ?? '')}
              </Text>
            </View>,
            cell(item, 'gain'),
            cell(item, 'price'),
          ],
        };
      })}
    />
  );
}

const CHART_NAME = 128;

/** The plan on its weeks: a bar for each phase, a mark where something is decided. */
function Chart({ steps }: { steps: StudyStep[] }) {
  const weeks = Math.max(4, ...steps.map((step) => step.weeks[1]));
  const each = (WIDTH - CHART_NAME) / weeks;
  const ticks = Array.from({ length: weeks }, (_, index) => index + 1);
  return (
    <View style={{ marginTop: 4, marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', marginLeft: CHART_NAME, marginBottom: 3 }}>
        {ticks.map((week) => (
          <Text key={week} style={{ width: each, fontSize: 8, textAlign: 'center', color: MUTE }}>
            {week === 1 ? 'Week 1' : week}
          </Text>
        ))}
      </View>
      {steps.map((step, index) => {
        const [from, to] = step.weeks;
        return (
          <View key={index} style={{ flexDirection: 'row', height: 21, alignItems: 'center' }}>
            <Text
              style={{
                width: CHART_NAME,
                paddingRight: 10,
                fontWeight: 600,
                fontSize: 9,
                color: INK,
                lineHeight: 1.1,
              }}
            >
              {T(step.name)}
            </Text>
            <View style={{ width: WIDTH - CHART_NAME, height: 21, flexDirection: 'row' }}>
              {ticks.map((week) => (
                <View
                  key={week}
                  style={{
                    width: each,
                    height: 21,
                    borderLeft: `0.5pt solid ${LINE}`,
                    borderRight: week === weeks ? `0.5pt solid ${LINE}` : undefined,
                  }}
                />
              ))}
              <View
                style={{
                  position: 'absolute',
                  top: 4,
                  left: (from - 1) * each,
                  width: (to - from + 1) * each,
                  height: 13,
                  backgroundColor: INK,
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  top: 4,
                  left: to * each - 13,
                  width: 13,
                  height: 13,
                  backgroundColor: MAR,
                }}
              />
            </View>
          </View>
        );
      })}
      <View
        style={{ flexDirection: 'row', alignItems: 'center', marginLeft: CHART_NAME, marginTop: 5 }}
      >
        <View style={{ width: 8, height: 8, backgroundColor: MAR, marginRight: 5 }} />
        <Text style={{ fontSize: 8, lineHeight: 1.4, color: MUTE }}>
          Where a phase ends with something decided or done
        </Text>
      </View>
    </View>
  );
}

function Plan({ section }: { section: StudySection }) {
  const steps = stepsOf(section);
  const { lead } = itemsOf(section);
  const [a = 0, b = 0, c = 0] = share([25.4, 45, 29.6]);
  return (
    <Frame
      section={section}
      rows={[
        <View key="chart">
          {lead.map((line, index) => (
            <Body key={index}>{T(line.text)}</Body>
          ))}
          <Chart steps={steps} />
        </View>,
        ...steps.map((step, index) => (
          <View
            key={index}
            style={{ flexDirection: 'row', paddingVertical: 8, borderTop: `0.75pt solid ${LINE}` }}
          >
            <View style={{ width: a, paddingRight: 12 }}>
              <Text style={{ fontSize: 8, lineHeight: 1.4, color: MUTE }}>
                {weeksText(step.weeks)}
              </Text>
              {strong(step.name)}
            </View>
            <View style={{ width: b, paddingRight: 16, rowGap: 2.5 }}>
              {step.actions.map((action, at) => (
                <Dash key={at}>{T(action)}</Dash>
              ))}
            </View>
            {step.outcome ? (
              <View style={{ width: c, paddingLeft: 10, borderLeft: `2pt solid ${MAR}` }}>
                <Text style={{ fontSize: 8, fontWeight: 600, color: MUTE }}>
                  {`By the end of week ${step.weeks[1]}`}
                </Text>
                <Text style={{ color: INK }}>{T(step.outcome)}</Text>
              </View>
            ) : null}
          </View>
        )),
      ]}
    />
  );
}

const Dash = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: 'row' }}>
    <View
      style={{ width: 3.5, height: 3.5, marginTop: 5.4, marginRight: 7, backgroundColor: INK }}
    />
    <Text style={{ flex: 1 }}>{children}</Text>
  </View>
);

/** Short lines in columns, read across. Days and questions are counted; needs are not. */
function Points({ section, columns = 2 }: { section: StudySection; columns?: 1 | 2 }) {
  const isCounted = section.kind !== 'needs';
  const texts = section.lines.map((line) => line.text);
  const rows = Array.from({ length: Math.ceil(texts.length / columns) }, (_, row) =>
    Array.from({ length: columns }, (__, column) => row * columns + column),
  );
  return (
    <View style={columns === 1 ? { flex: 1 } : {}}>
      <Frame
        section={section}
        gap={5}
        rows={rows.map((row) => (
          <View key={row[0]} style={{ flexDirection: 'row', columnGap: 22 }}>
            {row.map((at) => (
              <View key={at} style={{ flex: 1, flexDirection: 'row' }}>
                {texts[at] ? (
                  <>
                    {isCounted ? (
                      <Text
                        style={{ ...serif, width: 17, fontSize: 11, lineHeight: 1.3, color: INK }}
                      >
                        {at + 1}
                      </Text>
                    ) : (
                      <View
                        style={{
                          width: 6,
                          height: 6,
                          marginTop: 4,
                          marginRight: 11,
                          backgroundColor: MAR,
                        }}
                      />
                    )}
                    <Text style={{ flex: 1 }}>{T(texts[at] ?? '')}</Text>
                  </>
                ) : null}
              </View>
            ))}
          </View>
        ))}
      />
    </View>
  );
}

const MEASURE: Record<string, string> = {
  main: 'Main measure',
  support: 'Supporting',
  guard: 'Guard: can stop the plan',
};

function Measures({ section }: { section: StudySection }) {
  const [a = 0, b = 0, c = 0, d = 0] = share([29, 35, 20, 16]);
  const start = textOf(section.lines, 'start');
  return (
    <Table
      section={section}
      columns={[
        { name: 'Measure', width: a },
        { name: 'What it counts', width: b },
        { name: 'Where it comes from', width: c },
        { name: 'How often', width: d },
      ]}
      rows={itemsOf(section).items.map((item) => ({
        isStrong: item[0]?.key === 'main',
        cells: [
          <View key="name">
            {strong(item[0]?.text ?? '')}
            <Text style={{ fontSize: 8, lineHeight: 1.4, color: MUTE }}>
              {MEASURE[item[0]?.key ?? '']}
            </Text>
          </View>,
          cell(item, 'counts'),
          cell(item, 'where'),
          cell(item, 'often'),
        ],
      }))}
      foot={
        start ? (
          <Text style={{ marginTop: 7, paddingHorizontal: 7 }}>
            <Text style={{ fontWeight: 600, color: INK }}>Starting points and targets: </Text>
            {T(start)}
          </Text>
        ) : undefined
      }
    />
  );
}

function Risks({ section }: { section: StudySection }) {
  const [a = 0, b = 0] = share([1, 1]);
  return (
    <Table
      section={section}
      columns={[
        { name: 'Risk', width: a },
        { name: 'What I would do', width: b },
      ]}
      rows={itemsOf(section).items.map((item) => ({
        cells: [
          strong(item[0]?.text ?? ''),
          <Text key="answer">{T(textsOf(item, 'answer').join(' '))}</Text>,
        ],
      }))}
    />
  );
}

function Impact({ section }: { section: StudySection }) {
  return (
    <View
      wrap={false}
      style={{
        marginTop: 15,
        paddingVertical: 14,
        paddingHorizontal: 18,
        backgroundColor: INK,
        color: '#ffffff',
      }}
    >
      <Text style={{ fontSize: 9, fontWeight: 600, color: MAR }}>{T(section.name)}</Text>
      {section.headline ? (
        <Text style={{ ...serif, fontSize: 18, lineHeight: 1.2, marginTop: 5 }}>
          {T(section.headline)}
        </Text>
      ) : null}
      {section.lines.map((line, index) => (
        <Text key={index} style={{ marginTop: 7, color: '#e6e7ef' }}>
          {T(line.text)}
        </Text>
      ))}
    </View>
  );
}
