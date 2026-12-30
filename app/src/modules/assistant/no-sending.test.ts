import path from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * The rule that does not change: nothing a connected assistant can call may send, approve,
 * book, pay or delete. This test reads the code the way the compiler does. It starts at
 * every declaration in the tools, follows each name to where it is declared, and goes on
 * from there through the whole app. If a new tool, or a change deep inside a function a
 * tool already uses, makes one of the names below reachable, this fails.
 */

const ROOT = path.resolve(import.meta.dirname, '../../..');
const file = (name: string) => path.join(ROOT, 'src', name);

/** Functions and job names that send, approve, pay, book or delete. */
const FORBIDDEN = new Set([
  ...['requestSend', 'runSend', 'sendDraft', 'OUTREACH_SEND_JOB', 'assertMailReady'],
  ...[
    'approveAndSend',
    'approveAndSendReply',
    'approvePitch',
    'approveDraft',
    'markPitchSent',
    'lockPitchForSend',
  ],
  ...['holdSlot', 'payForSession', 'releaseHold', 'cancelSession', 'moveSession'],
  ...['saveProfile', 'savePreferences', 'setOwnPay', 'addRecipient', 'removeRecipient'],
  ...['discardDraft', 'cancelFollowUps', 'saveDocument', 'setPageEnabled', 'getOwnPay'],
]);
const FORBIDDEN_FILES = /src\/(ports\/(mail|payments)\.ts|adapters\/(mail|payments|google)\/)/;
/** `getPorts().mail` and `const { mail } = getPorts()`. */
const FORBIDDEN_PORTS = new Set(['mail', 'payments', 'notify']);

let program: ts.Program;
let checker: ts.TypeChecker;

beforeAll(() => {
  const config = ts.readConfigFile(path.join(ROOT, 'tsconfig.json'), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, ROOT);
  program = ts.createProgram(
    [file('modules/assistant/server.ts'), file('app/actions/outreach.ts')],
    { ...options, noEmit: true, incremental: false },
  );
  checker = program.getTypeChecker();
}, 60_000);

const isPorts = (type: ts.Type) =>
  (type.aliasSymbol ?? type.getSymbol())?.declarations?.some((one) =>
    one.getSourceFile().fileName.endsWith('src/ports/index.ts'),
  ) ?? false;

/** Everything forbidden that can be reached from the declarations of one file. */
function reachableFrom(start: string): { found: string[]; visited: Set<string> } {
  const source = program.getSourceFile(start);
  if (!source) throw new Error(`${start} is not part of the program.`);
  const found = new Set<string>();
  const seen = new Set<ts.Node>();
  const visited = new Set<string>();
  const queue: { node: ts.Node; trail: string }[] = [{ node: source, trail: '' }];

  const follow = (name: ts.Node, trail: string) => {
    let symbol = checker.getSymbolAtLocation(name);
    if (name.parent && ts.isShorthandPropertyAssignment(name.parent)) {
      symbol = checker.getShorthandAssignmentValueSymbol(name.parent);
    }
    if (!symbol) return;
    if (symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const next = `${trail} > ${symbol.name}`;
    if (FORBIDDEN.has(symbol.name)) found.add(next);
    for (const declaration of symbol.declarations ?? []) {
      const { fileName } = declaration.getSourceFile();
      if (!fileName.startsWith(file('')) || seen.has(declaration)) continue;
      if (ts.isInterfaceDeclaration(declaration) || ts.isTypeAliasDeclaration(declaration)) {
        continue;
      }
      if (FORBIDDEN_FILES.test(fileName)) found.add(next);
      // The registry builds every port. What counts is which port is taken from it.
      if (fileName.endsWith('src/ports/registry.ts')) continue;
      seen.add(declaration);
      visited.add(symbol.name);
      queue.push({ node: declaration, trail: next });
    }
  };

  const walk = (node: ts.Node, trail: string) => {
    if (ts.isTypeNode(node) || ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isPropertyAccessExpression(node) && FORBIDDEN_PORTS.has(node.name.text)) {
      if (isPorts(checker.getTypeAtLocation(node.expression))) {
        found.add(`${trail} > ports.${node.name.text}`);
      }
    }
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const name = (node.propertyName ?? node.name).getText();
      if (FORBIDDEN_PORTS.has(name) && isPorts(checker.getTypeAtLocation(node.parent))) {
        found.add(`${trail} > ports.${name}`);
      }
    }
    if (node.kind === ts.SyntaxKind.ImportKeyword && ts.isCallExpression(node.parent)) {
      const target = node.parent.arguments[0];
      const imported = target && checker.getSymbolAtLocation(target);
      for (const one of imported?.declarations ?? []) {
        if (ts.isSourceFile(one) && !seen.has(one)) {
          seen.add(one);
          queue.push({ node: one, trail: `${trail} > import()` });
        }
      }
    }
    if (ts.isIdentifier(node)) follow(node, trail);
    ts.forEachChild(node, (child) => walk(child, trail));
  };

  for (let item = queue.shift(); item; item = queue.shift()) walk(item.node, item.trail);
  return { found: [...found], visited };
}

describe('no way to send from a tool', () => {
  it('the tools reach nothing that sends, approves, books, pays, deletes or edits the profile', () => {
    const { found, visited } = reachableFrom(file('modules/assistant/tools.ts'));
    // The walk went where the tools go, or an empty answer would mean nothing.
    for (const name of ['saveDraft', 'saveReplyDraft', 'startPitch', 'setStage', 'listSessions']) {
      expect(visited, name).toContain(name);
    }
    expect(visited).toContain('updateMessage');
    // The score of a job weighs the person's own minimum. Only the number comes out of it.
    const beyondTheScore = found.filter(
      (trail) => !/ > scorerFor > getOwnPay( > getOwnPay)?$/.test(trail),
    );
    expect(beyondTheScore).toEqual([]);
    // Nor does the code around them: the limits, the record of calls and the endpoint.
    const around = reachableFrom(file('modules/assistant/server.ts'));
    expect(around.visited).toContain('runTool');
    expect(
      around.found.filter((trail) => !/ > scorerFor > getOwnPay( > getOwnPay)?$/.test(trail)),
    ).toEqual([]);
  }, 60_000);

  it('the same walk does find them from a screen’s own actions', () => {
    const { found } = reachableFrom(file('app/actions/outreach.ts'));
    const text = found.join('\n');
    for (const name of [
      'approveAndSend',
      'requestSend',
      'sendDraft',
      'approveDraft',
      'OUTREACH_SEND_JOB',
    ]) {
      expect(text).toContain(name);
    }
    expect(text).toMatch(/> assertMailReady/);
  }, 60_000);

  it('and finds a mail port taken from the registry', () => {
    const send = program.getSourceFile(file('modules/outreach/send.ts'));
    expect(send).toBeDefined();
    expect(reachableFrom(file('modules/outreach/send.ts')).found.join('\n')).toContain(
      'ports.mail',
    );
  }, 60_000);
});
