/**
 * Does a sentence ask the person who wants the job to pay? Rules alone, no AI. Every request
 * is one, whatever it is called: a fee, a deposit, a kit, "transfer Rs 1500 for documents".
 * Pay, allowances, what the company pays for, the money a job is about and the warning that
 * an honest company never charges are not.
 */

/** What such money is said to be for. */
const PURPOSE = String.raw`(?:registration|registering|enrol+ment|processing|training|security|joining|application|documentation|documents?|verification|background (?:check|verification)|laptop|id card|identity card|kit|uniform|gate ?pass|interview|onboarding|caution|refundable|offer letter|visa|work permit|medical(?: test| check-?up)?|certificates?|certification|form|file|seat|slot|course|exam|placement|consultancy|service)`;
const CHARGE = String.raw`(?:fees?|charges?|deposit|amount|money|payment)`;
const FEE = new RegExp(
  String.raw`\b${PURPOSE}(?:\s+(?:security|kit|check|letter|material))?\s+${CHARGE}\b|\b(?:fees?|charges?|deposit)\s+(?:for|towards)\s+(?:the\s+|your\s+)?${PURPOSE}\b|(?:पंजीकरण|रजिस्ट्रेशन|प्रोसेसिंग|ट्रेनिंग|सिक्योरिटी)\s*(?:शुल्क|फीस|फ़ीस|राशि|चार्ज|डिपॉजिट)`,
  'giu',
);

const RUPEES = String.raw`(?:(?:₹|\brs\.?|\binr|\brupees?)\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\s*(?:\/-|rs\b|inr\b|rupees?\b|rupaye?\b|रुपये|रुपए|रु))`;
const OTHER = String.raw`(?:(?:[$€£]|\b(?:usd|aed|eur|gbp|sgd|cad|aud))\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\s*(?:usd|aed|eur|gbp|sgd|cad|aud|dollars?|dirhams?|euros?|pounds?)\b)`;
/** Pay for work, and sums nobody asks one person for: "a month", "lakh", "20,000 to 30,000". */
const NOT_ONE_SUM = String.raw`(?!\d)(?!\s*(?:\/-)?\s*(?:\+|lakhs?\b|lacs?\b|lpa\b|l\b|crores?\b|cr\b|k\b|m\b|mn\b|millions?\b|bn\b|billions?\b|ctc\b|pm\b|p\.m|monthly\b|yearly\b|annual|(?:[-–—]|to)\s*(?:₹|rs\.?|inr)?\s*\d|(?:\/|per\s+|an?\s+|every\s+)\s*(?:month|year|annum|day|week|hour|hr)))`;
const SUM = `(?:${RUPEES}|${OTHER})${NOT_ONE_SUM}`;

const HAND = String.raw`(?:pay|deposit|transfer|send|remit|submit|gpay|google pay|phonepe|paytm)`;
/** Told to the reader: "please", "you must", "candidates have to". */
const TOLD = String.raw`(?:\b(?:please|kindly|pls|plz)\s+|\b(?:you|candidates?|applicants?|freshers?|joiners?|employees?|everyone|one)\s+(?:will\s+)?(?:must|(?:have|has|need|needs)\s+to|should|(?:are|is|be)\s+(?:required|asked|requested|expected)\s+to|shall)\s+)(?:(?:first|only|just|also|then|now|to)\s+){0,2}`;
/** Or as an order, at the start of the sentence or of a step in it. */
const ORDER = String.raw`(?:^\W*(?:(?:step\s+)?\d+[.):]?\s*)?|[,;:!–-]\s*|\bscan\b[^,;]{0,30}\band\s+)(?:(?:now|just|first|then|simply|and)\s+){0,2}`;
const FOR_WHAT = String.raw`(?:${PURPOSE}s?\b|\bto\s+(?:confirm|join|apply|register|start|book|get|receive|reserve|activate|secure|proceed|release|collect)\b|\b(?:via|on|through|by|using|to)\s+(?:this\s+|our\s+|the\s+|my\s+)?(?:google pay|gpay|upi|phonepe|paytm|qr|number|account|bank)\b|\brefund(?:able|ed)\b|\bjob\b)`;

const ASKS: RegExp[] = [
  // "Kindly deposit ₹2,000 …", "You have to pay Rs 500 …"
  new RegExp(String.raw`${TOLD}${HAND}\b[^.;]{0,40}?${SUM}`, 'giu'),
  // "Please pay the registration charges", "You must pay a small amount …"
  new RegExp(
    String.raw`${TOLD}(?:pay|deposit|transfer|send|remit)\s+(?:(?:the|a|an|some|this|one|time|small|nominal|token|full|required|advance|above|given|said|following|${PURPOSE})[\s-]+){0,4}${CHARGE}\b(?!\s+(?:orders?|requests?|files?|instructions?|details)\b)`,
    'giu',
  ),
  // "Pay Rs 1500 registration …", "Send 999 rupees for training kit", "Transfer Rs.1500 via Google Pay"
  new RegExp(
    String.raw`${ORDER}${HAND}\s+(?:(?:only|just|a|an|the|of|sum|amount)\s+){0,3}${SUM}[^.;]{0,60}?${FOR_WHAT}`,
    'giu',
  ),
  // "Pay 1500 for registration", with nothing that says it is rupees
  new RegExp(
    String.raw`(?:${TOLD}|${ORDER})(?:pay|deposit|transfer|gpay|google pay|phonepe|paytm)\s+(?:only\s+)?\d{3,6}${NOT_ONE_SUM}\s+(?:only\s+)?(?:(?:for|as|towards)\s+(?:the\s+|your\s+|a\s+)?)?${FOR_WHAT}`,
    'giu',
  ),
  // "Buy our starter kit for ₹999"
  new RegExp(
    String.raw`(?:${TOLD}|${ORDER})(?:buy|purchase)\s+[^.;]{0,30}?${PURPOSE}\b[^.;]{0,30}?${SUM}`,
    'giu',
  ),
  // "Registration: Rs 500", "Security ₹2000 only"
  new RegExp(
    String.raw`\b(?:registration|enrol+ment|processing|documentation|verification|id card|security|caution|joining|gate ?pass)\s*(?:[:=–-]|is|of)?\s*(?:only\s+|just\s+)?${RUPEES}${NOT_ONE_SUM}(?!\s*(?:bonus|allowance|stipend|incentive|reward|kit))`,
    'giu',
  ),
  // "Rs 500 for registration", "₹999 training kit"
  new RegExp(
    String.raw`${RUPEES}${NOT_ONE_SUM}\s+(?:only\s+)?(?:(?:for|towards|as)\s+)?(?:(?:the|your|a|an)\s+)?(?:registration|enrol+ment|documentation|verification|id card|security deposit|caution|training kit|gate ?pass|processing)\b`,
    'giu',
  ),
  // "₹2,000, refundable after 3 months"
  new RegExp(String.raw`${RUPEES}${NOT_ONE_SUM}[^.;]{0,20}?\b(?:non-?)?refundable\b`, 'giu'),
  // "1500 rupaye jama karein", "₹500 भेजें", "Rs 500 dena hoga"
  new RegExp(
    String.raw`${RUPEES}${NOT_ONE_SUM}[^.।;]{0,25}?(?:\b(?:jama|pay|payment|transfer|deposit)\s+(?:kar|kr)\w*|\bbhej\w*|\b(?:dena|dene|deni|bharna|bharne)\s+(?:hoga|honge|hogi|padega|padenge)\b|जमा\s*कर|भेज|भुगतान\s*कर|देना\s*होगा|देने\s*होंगे|देनी\s*होगी)`,
    'giu',
  ),
];

/** What makes a named fee one that the reader pays: a sum, a condition, or words that tell them to. */
const ASKED = new RegExp(
  String.raw`${RUPEES}|\bupi\s+\d|\b(?:fees?|charges?|deposit)\W{0,3}(?:(?:is|of|only)\s+)?\d{2,}(?![\d.]*\s*(?:%|years?|days?))|\brefundable\b|\b(?:candidates?|you|applicants?)\s+(?:must|have to|has to|need to|should)\s+(?:first\s+)?(?:pay|deposit|submit|transfer)\b|\bto (?:join|apply|confirm|register)\b|\bbefore (?:joining|the interview|interview)\b|\b(?:fees?|charges?|deposit)\s+(?:is |are |will be )?(?:applicable|apply|applies|mandatory|compulsory|required|payable|to be paid)\b|\b(?:jama|dena|deni|bharna|bharni|lagega|lagegi|karna)\b|जमा|देना|देनी|भुगतान`,
  'iu',
);

/** "We never charge …", "do not ask anybody to pay …", "beware of anyone who asks for …" */
const DENIED_BEFORE = [
  /(?:\b(?:no|zero|without|never|not|don['’]t|koi)\s+|\bfree of\s+)(?:(?:ask(?:ing|s)?|charge|charging|take|collect|any|for|a|an|to|have|pay|paying|need|of|the|kind|type|form|sort)\s+){0,6}$/iu,
  /\b(?:never|not|no one|nobody|cannot|don['’]t|doesn['’]t|won['’]t)\b[^.]{0,80}?\b(?:ask|charg|collect|requir|request|demand|solicit)\w*\b[^.,;:!]{0,80}$/iu,
  /\b(?:any ?one|some ?one|any ?body|some ?body|beware|fraudsters?|scammers?|impost[eo]rs?|imperson\w*|third part\w+)\b[^.]{0,80}?\b(?:ask|charg|request|demand|requir|claim|seek)\w*\b[^.]{0,60}$/iu,
  /\bif you(?:['’]re| are| get)\s+(?:ever\s+)?asked\b[^.]{0,60}$/iu,
];
const DENIED_AFTER =
  /^\W*(?:\w+\s+){0,3}(?:not|never)\s+(?:be\s+)?(?:required|charged|needed|necessary|applicable|taken|asked|collected|levied|payable)\b|^\W*(?:\w+\s+){0,3}nahin?\b|^[^।.]{0,30}नहीं|^[^.;]{0,60}\b(?:do|does|will) not (?:ask|charge|take|collect)\b|^[^.;]{0,40}\b(?:reimbursed|covered by|(?:paid|borne|sponsored|provided) by (?:us|the|our)|on us|waived|are free|is free)\b/iu;
/** The company is the one who pays, or the money is a customer's. */
const GIVEN_BEFORE =
  /\b(?:(?:we|company|employer)\s+(?:will\s+|also\s+|can\s+)?(?:pay|transfer|deposit|reimburse|cover|give|provide|refund|offer|send|spend|invest)|we['’]ll|reimburse\w*|covers|worth|allowance|stipend|bonus|customers?|clients?|tenants?|guests?|patients?|students?|merchants?|users?|members?)\b[^,;:!]{0,40}$|\b(?:receive|get|earn|win)\s+(?:(?:up to|a|an|the)\s+)?$/iu;

const isTold = new RegExp(`^${TOLD}`, 'iu');

/** Whether what was found is the company's own warning, or money that goes the other way. */
function isAnswered(before: string, after: string, found = ''): boolean {
  if (DENIED_BEFORE.some((sign) => sign.test(before)) || DENIED_AFTER.test(after)) return true;
  // "If you are asked to pay Rs 500 …" is advice, not a request.
  if (/\bif\s+$/i.test(before) && /^you\s+(?:are|get)\b/i.test(found)) return true;
  return !isTold.test(found) && GIVEN_BEFORE.test(before);
}

/** Most lines of a posting name no money at all. They are done with here. */
const NAMES_MONEY =
  /[₹$€£]|\b(?:rs|inr)(?![a-z])|rupa?[eiy]|\b(?:usd|aed|eur|gbp|sgd|cad|aud|dollar|dirham|euro|pound)|\/-|\bupi\b|fee|charge|deposit|amount|money|payment|refundable|रु|शुल्क|फीस|फ़ीस|राशि|चार्ज|डिपॉजिट|\b(?:pay|transfer|gpay|phonepe|paytm)\s+(?:only\s+)?\d/iu;

export function asksForMoney(line: string): boolean {
  if (!NAMES_MONEY.test(line)) return false;
  if (ASKED.test(line)) {
    for (const fee of line.matchAll(FEE)) {
      const before = line.slice(0, fee.index);
      if (!isAnswered(before, line.slice(fee.index + fee[0].length))) return true;
    }
  }
  return ASKS.some((ask) =>
    [...line.matchAll(ask)].some(
      (match) =>
        !isAnswered(
          line.slice(0, match.index),
          line.slice(match.index + match[0].length),
          match[0],
        ),
    ),
  );
}
