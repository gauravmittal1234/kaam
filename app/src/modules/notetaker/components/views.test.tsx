import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { NotesView } from '@/modules/notetaker';
import { ConsentRecord } from './NotetakerViews';

const at = new Date('2026-12-26T10:00:00.000Z');
const notes = (over: Partial<NotesView> = {}): NotesView => ({
  id: 100,
  pitchId: null,
  companyName: null,
  roleTitle: null,
  mode: 'everyone',
  platform: 'meet',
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
  progress: { done: 1, total: 1 },
  transcript: [],
  points: [],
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
