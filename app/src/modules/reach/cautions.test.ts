import { describe, expect, it } from 'vitest';
import { cautionsIn } from './cautions';

const kinds = (text: string) => cautionsIn(text).map((item) => item.kind);

describe('cautionsIn', () => {
  it.each([
    'Pay a refundable security deposit of ₹2,000 before joining.',
    'Registration fee: 499/-',
    'Candidates must pay the training charges to confirm the seat.',
    'पंजीकरण शुल्क ₹500 जमा करें।',
    'Selected hone ke liye registration fees jama karna hai',
    'Laptop deposit Rs. 3000 is refundable',
  ])('sees a request for money: %s', (text) => expect(kinds(text)).toContain('money'));

  it.each([
    'We never ask for money. There is no registration fee.',
    'Koi registration fee nahi hai.',
    'You will own processing fees and interchange for merchants.',
    'Build the security deposit product for tenants.',
    'Salary: ₹40,000 per month',
  ])('does not see one here: %s', (text) => expect(kinds(text)).not.toContain('money'));

  it.each([
    'Send your resume on WhatsApp 98765 43210.',
    'Interested? Join https://chat.whatsapp.com/abcdef',
    'रिज्यूमे व्हाट्सएप पर भेजें',
    'DM HR on Telegram for the interview',
  ])('sees an invitation to a chat: %s', (text) => expect(kinds(text)).toContain('chat'));
  it('leaves a job that is about WhatsApp', () => {
    expect(kinds('Build WhatsApp journeys that send messages to 12,000 merchants.')).toEqual([]);
  });

  it('sees a personal mailbox and a request for papers', () => {
    expect(kinds('Write to hr.tidewater@gmail.com')).toEqual(['personal_mail']);
    expect(kinds('Write to careers@tidewater.example')).toEqual([]);
    expect(kinds('Send a photo of your Aadhaar and bank details to apply.')).toEqual(['identity']);
    expect(kinds('Experience with Aadhaar eKYC and PAN card checks.')).toEqual([]);
  });

  it('quotes the words it saw, short, once for each kind', () => {
    const [first, ...rest] = cautionsIn(
      `We are growing. Registration fee ₹500 to apply. Registration fee ₹900 later to join. ${'x '.repeat(300)}`,
    );
    expect(first).toEqual({ kind: 'money', quote: 'Registration fee ₹500 to apply.' });
    expect(rest).toEqual([]);
  });
});
