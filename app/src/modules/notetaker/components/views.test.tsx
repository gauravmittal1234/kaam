import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { NotesView } from '@/modules/notetaker';
import { ConsentRecord, StateNotice } from './NotetakerViews';
import { Transcript } from './Transcript';

const at = new Date('2026-12-26T10:00:00.000Z');
const notes = (over: Partial<NotesView> = {}): NotesView => ({
  id: 100,
  pitchId: null,
  companyName: null,
  roleTitle: null,
  mode: 'everyone',
  platform: 'meet',
  source: 'extension',
  setting: 'call',
  othersName: null,
  marks: [],
  isEdited: false,
  bookedInterviewId: null,
  startedAt: at,
  endedAt: at,
  status: 'ready',
  summaryStatus: 'ready',
  finishReason: 'stopped',
  consent: {
    noticeMode: 'told_participants',
    micOnlyBasis: null,
    confirmedAt: at,
    receivedAt: at,
    noticeVersion: 1,
    isNoticeCopied: true,
    employerOverrideAt: null,
  },
  hasAudio: false,
  progress: { done: 1, total: 1 },
  transcript: [],
  points: [],
  summaryLimitUntil: null,
  thankYouText: null,
  canDraftReply: false,
  ...over,
});
const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe('the consent record of "my voice only"', () => {
  const page = (micOnlyBasis: NotesView['consent']['micOnlyBasis']) =>
    html(
      <ConsentRecord
        notes={notes({
          mode: 'mic_only',
          consent: { ...notes().consent, noticeMode: 'mic_only', micOnlyBasis },
        })}
      />,
    );

  it('says what the candidate confirmed, and never that only their voice was recorded', () => {
    expect(page('headphones')).toContain('No. You said you were wearing headphones');
    expect(page('told_participants')).toContain('You confirmed this on');
    // Before this was asked.
    expect(page(null)).toContain('Not asked');
    for (const basis of ['headphones', 'told_participants', null] as const) {
      expect(page(basis)).not.toContain('only your voice was recorded');
      expect(page(basis)).toContain('Your microphone only');
      expect(page(basis)).toContain('can also have picked up the others');
    }
  });
});

describe('the transcript', () => {
  it('says why words are set apart, and gives them no place a note can point to', () => {
    const turn = { type: 'turn', speaker: 'You', text: 'Hello there.' } as const;
    const page = html(
      <Transcript
        entries={[
          { ...turn, atMs: 1000, mark: null },
          { ...turn, atMs: 2000, mark: 'uncertain' },
          { ...turn, atMs: 3000, mark: 'echo' },
        ]}
      />,
    );
    expect(page).toContain('Not certain. No clear speech was found here');
    expect(page).toContain('your microphone probably picked them up');
    expect(page.match(/id="t\d+"/g)).toEqual(['id="t1000"']);
  });
});

describe('whether the audio is gone', () => {
  it('is said only when it is', () => {
    const gone = 'Deleted. Rolish keeps the words, not the sound';
    expect(html(<ConsentRecord notes={notes()} />)).toContain(gone);
    const left = html(<ConsentRecord notes={notes({ hasAudio: true })} />);
    expect(left).not.toContain(gone);
    expect(left).toContain('Not all deleted yet');
    const failed = notes({ status: 'failed', summaryStatus: 'none' });
    expect(html(<StateNotice notes={failed} />)).toContain('No audio is left');
    expect(html(<StateNotice notes={{ ...failed, hasAudio: true }} />)).not.toContain(
      'No audio is left',
    );
  });
});
