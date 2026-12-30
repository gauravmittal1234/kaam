/**
 * How to connect each assistant. Every step below was read in the maker's public
 * documentation in December 2026; docs/MCP_TEST.md says what has been tried for real.
 * Plain values: safe to import from client components.
 */
export interface Setup {
  key: 'claude' | 'claude-code' | 'codex' | 'chatgpt';
  name: string;
  /** Runs on the maker's servers, so it can only reach a public https address. */
  needsPublicAddress: boolean;
  steps: string[];
  command?: (address: string) => string;
  /** The step after the command. */
  then?: string[];
  /** Who can use it, in a few words. `plan` says the rest. */
  needs: string;
  plan: string;
}

/** The ones most people have first. The last two start in a terminal. */
export const SETUPS: Setup[] = [
  {
    key: 'claude',
    name: 'Claude',
    needsPublicAddress: true,
    steps: [
      'In Claude on the web or in the desktop app, open the Connectors page, press Add and choose Add custom connector.',
      'Paste the server address above and press Continue. Check that the sign-in method is OAuth, then press Add.',
      'Press Connect. Claude opens a Rolish page where you approve what it may do.',
      'In a conversation, press + and switch Rolish on under Connectors.',
    ],
    needs: 'Works on every Claude plan',
    plan: 'Works on every Claude plan. The Free plan allows one custom connector. On Team and Enterprise plans, an owner adds it first.',
  },
  {
    key: 'chatgpt',
    name: 'ChatGPT',
    needsPublicAddress: true,
    steps: [
      'In ChatGPT on the web, open Plugins, press + and choose Add custom MCP server.',
      'Give it the name Rolish, paste the server address above and choose OAuth.',
      'Confirm that you understand, then press Create as a plugin and install it. ChatGPT opens a Rolish page where you approve what it may do.',
      'In a chat, type @ and pick Rolish.',
    ],
    needs: 'Needs a ChatGPT Business, Enterprise or Edu plan',
    plan: 'Needs a paid work plan: ChatGPT’s documentation describes this for Business (admins and owners), Enterprise and Edu. We could not confirm it for Free, Go, Plus or Pro.',
  },
  {
    key: 'claude-code',
    name: 'Claude Code',
    needsPublicAddress: false,
    steps: ['In a terminal, run this command:'],
    command: (address) => `claude mcp add --transport http rolish ${address}`,
    then: [
      'Start Claude Code, type /mcp, choose rolish and sign in. Your browser opens a Rolish page where you approve what it may do.',
    ],
    needs: 'Needs Claude Code on your computer',
    plan: 'Needs Claude Code on your computer.',
  },
  {
    key: 'codex',
    name: 'Codex',
    needsPublicAddress: false,
    steps: ['In a terminal, run this command:'],
    command: (address) => `codex mcp add rolish --url ${address}`,
    then: [
      'Then run “codex mcp login rolish”. Your browser opens a Rolish page where you approve what it may do.',
      'Start Codex and type /mcp to see that Rolish is connected.',
    ],
    needs: 'Needs the Codex command-line tool',
    plan: 'Needs the Codex command-line tool on your computer.',
  },
];

/** A message to themselves with the address and the steps for the two assistants most people have. */
export function stepsMail(address: string, email: string): string {
  const parts = SETUPS.filter((setup) => !setup.command).map(({ name, needs, steps }) =>
    [`${name} (${needs})`, ...steps.map((step, index) => `${index + 1}. ${step}`)].join('\n'),
  );
  const body = [`Server address: ${address}`, ...parts].join('\n\n');
  // Line breaks in a mailto address are CRLF.
  const text = encodeURIComponent(body.replaceAll('\n', '\r\n'));
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('Connect your AI to Rolish')}&body=${text}`;
}

/** Questions worth asking first, each with a made-up answer. `tool` is one Rolish really offers. */
export const EXAMPLES = [
  {
    short: 'Best matches',
    question: 'Which of my Rolish matches fit me best, and why?',
    tool: 'list_matches',
    answer:
      'Three stand out. The closest one asks for checkout experience and SQL, and your profile has both.',
  },
  {
    short: 'Follow-ups',
    question: 'Which of my pitches have had no reply, and which follow-ups are due?',
    tool: 'list_follow_ups',
    answer:
      'Two have had no reply, and one follow-up is due today. I can draft it. You send it from Rolish.',
  },
  {
    short: 'Write a pitch',
    question: 'Write the pitch that is waiting for you on Rolish.',
    tool: 'save_pitch_draft',
    answer: 'Done. The draft is waiting for your review in Rolish. Nothing has been sent.',
  },
] as const;
