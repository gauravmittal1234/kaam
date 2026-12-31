import { describe, expect, it } from 'vitest';
import { asksForMoney } from './money-asked';
import { linesOf, signsIn } from './posting-signs';

const asked = (text: string) => linesOf(text).some(asksForMoney);

describe('a request for money, however it is worded', () => {
  it.each([
    'Pay Rs 1500 registration for work from home data entry job',
    'Kindly deposit ₹2,000 for the laptop. It is refundable.',
    'Send 999 rupees for training kit',
    'Selected! Transfer Rs.1500 via Google Pay for documents verification',
    'UPI 500 processing charge',
    'Pay a registration fee of Rs 1500 to confirm your seat.',
    'You have to pay Rs 500 for your ID card.',
    'You will be asked to pay 2000/- before the offer letter is sent.',
    'Selected candidates must deposit INR 3,000 on the first day.',
    'Registration: Rs 500 only',
    'Registration charges 1500',
    'Rs 250 for registration',
    'A one time fee of Rs 1,000 for registration.',
    'Security deposit ₹5000, refundable after 3 months.',
    'Security amount Rs 2000 non-refundable',
    'Registration fee Rs 500 not refundable.',
    'Registration fee is mandatory.',
    'Please pay the processing charges and send us a screenshot.',
    'Kindly send the amount to get your joining letter.',
    'You must pay a small training fee.',
    'Congratulations, now pay ₹1,999 to receive your offer letter.',
    'Scan this QR and pay 499 rupees to book your slot.',
    'Buy our starter kit for ₹999 and start earning today.',
    'Candidates have to purchase the uniform for Rs 1200.',
    'Pay $50 to confirm your visa.',
    'Please transfer AED 750 for your work permit.',
    'Rs 1500 jama karein aur kaam shuru karein',
    '500 rupaye bhejo, kal se kaam',
    'Rs 800 dena hoga training ke liye',
    'नौकरी के लिए ₹1500 जमा करें।',
    'आपको ₹500 देना होगा।',
    'Pay Rs 1500 for registration and earn a salary of Rs 25,000 per month.',
    'This is not a scam, pay Rs 500 registration fee.',
    'No experience needed, pay Rs 500 for registration.',
    'If selected, you will be asked to pay Rs 500 for the uniform.',
    'To get the job pay Rs 500 for registration.',
    'We charge Rs 500 for registration.',
    'The company takes a refundable deposit of ₹2,000.',
    'We do not take a laptop deposit but registration is Rs 500.',
    'Pay 1500 for registration',
    'Pay Rs500 for registration',
    'Kindly transfer INR1500/- today itself.',
    'You need to pay 750 for your ID card',
    'Google Pay 1500 to confirm your seat',
    'Registration fee will not be returned, Rs 500 only.',
  ])('%s', (text) => expect(asked(text)).toBe(true));
});

describe('money that nobody asks the reader for', () => {
  it.each([
    // The honest warning.
    'We never charge a fee.',
    'We never charge a registration fee to join.',
    'There is no registration fee, and no deposit.',
    'We do not ask candidates to pay any fee at any stage.',
    'We will never ask you to transfer Rs 500 or any other amount for registration.',
    'Please do not pay a registration fee of Rs 500 to anyone.',
    'Beware of anyone who asks you to pay Rs 1500 for registration.',
    'If someone asks you to pay a processing fee of ₹500, write to us.',
    'Fraudsters may ask you to deposit ₹2,000 for a laptop.',
    'You do not have to pay Rs 500 for the uniform.',
    'Koi registration fee nahi hai, Rs 0 lagega.',
    'कोई पंजीकरण शुल्क नहीं देना है।',
    'If you are asked to pay Rs 500 for registration, it is not us.',
    'A registration fee of any kind, even Rs 10, is something we do not ask for.',
    'The application fee is not required.',
    // Pay.
    'Pay: ₹20,000 to 30,000 a month',
    'Pay Rs 25,000 per month for freshers',
    'Pay ₹8–12 LPA',
    'Salary Rs 18000/- per month plus incentives',
    'Joining bonus of ₹50,000',
    'Training: ₹15,000 per month stipend',
    'You will receive Rs 2,000 for the interview.',
    // What the company pays for.
    'We pay ₹2,000 for your internet and transfer ₹50,000 for a laptop.',
    'Certification fees of up to ₹40,000 are reimbursed.',
    'Your visa fee of AED 750 is paid by us.',
    'Course fees up to $1,000 covered by the company.',
    // Jobs in banking, payments and property.
    'Meet a deposit target of ₹50 lakh every quarter.',
    'Open fixed deposit accounts and explain the deposit amount to customers.',
    'Process security deposits for tenants and reconcile bank accounts.',
    'You will own processing fees and interchange for merchants.',
    'Help merchants pay ₹500 crore a month via UPI.',
    'Customers deposit ₹2,000 to open an account.',
    'Build the flow in which a customer can pay Rs 500 by UPI.',
    'Collect the application fee from students and post it the same day.',
    'You must be able to pay attention to detail.',
    'You will have to submit payment orders on time.',
    'You need to pay 100 suppliers on time every month.',
    'We send 500 emails to confirm bookings.',
    'Transfer 200 accounts to the new branch.',
    'The company will transfer ₹10,000 for your laptop.',
    'Handle refunds, charges and chargebacks of up to ₹10,000.',
  ])('%s', (text) => expect(asked(text)).toBe(false));
});

it('quotes the line that asks, and stays quick on long walls of words', () => {
  expect(signsIn('Data entry from home.\nSend 999 rupees for training kit\nApply.')).toEqual([
    { kind: 'money', line: 'Send 999 rupees for training kit' },
  ]);
  for (const wall of ['pay ', 'Rs 5 ', 'no ask ', 'registration ', 'you must pay the ', '9,']) {
    const start = Date.now();
    asksForMoney(wall.repeat(4000));
    expect(Date.now() - start, wall).toBeLessThan(1500);
  }
});
