# Phase 7: Connect-your-AI

**Goal.** A candidate connects Claude, Claude Code, Codex or ChatGPT to Rolish. The assistant can read
that candidate's own job hunt and prepare drafts. It can never send, approve, book, pay, delete or
change the profile.

**Shape.** One Next.js app, no new service.

| Piece | Where |
|---|---|
| MCP endpoint (Streamable HTTP, spec 2026-07-28, and 2025 clients on the same address) | `src/app/mcp/route.ts` |
| Discovery documents | `src/app/.well-known/oauth-protected-resource[/mcp]`, `src/app/.well-known/oauth-authorization-server` |
| Register, token, revoke | `src/app/oauth/{register,token,revoke}/route.ts` |
| Consent (with sign-in in place) | `src/app/oauth/authorize/page.tsx`, `src/app/actions/assistant.ts` |
| Everything behind them | `src/modules/assistant` |
| Screen | `src/app/(candidate)/connect-ai/page.tsx` |

**Library.** `@modelcontextprotocol/server` 2.6.0 speaks the protocol (`createMcpHandler` takes a web
`Request` and answers a `Response`). `@modelcontextprotocol/client` is for tests only. Rolish is its own
authorization server: the SDK does not provide one.

## Rules the code must hold

1. A token works only at `/mcp`, only for the resource it was issued for, only while its connection,
   its person and the kill switch are live. Codes and tokens are stored as SHA-256 hashes.
2. PKCE S256 always. Codes work once, for two minutes. A code or refresh token used twice ends the connection.
3. Redirect addresses match exactly; for `http` loopback addresses the port is ignored (RFC 8252).
4. A client's metadata document is read only for a signed-in person, over https, from a public address
   that is pinned, with no redirects, a size limit, a time limit and a limit per person.
5. Every tool takes the user from the token, never from an argument.
6. No code reachable from a tool can approve or send. A test walks the code, symbol by symbol.
7. Text from outside is returned as JSON fields that say who wrote it and that it is not an instruction.
8. Every tool call leaves one row: person, connection, tool, record ids, outcome. No content.

## Steps (test first)

1. Migrations `20261227_0300` (OAuth) and `20261227_0310` (calls, assistant drafts); configuration.
2. Redirect matching, client registration, client metadata documents.
3. Authorize, exchange, refresh with reuse detection, revoke.
4. Tools, limits, call log; the no-sending-path test.
5. HTTP endpoints; the scripted client through a real server.
6. Consent and "Connect your AI" screens; draft marks on the tracker and messages.
7. Browser tests at 1440 and 375, production smoke, `docs/MCP_TEST.md`, decisions, pending, build log.

## Left out on purpose

- Pay research and candidate notes do not exist in Rolish yet. Posted pay is offered as it is; there is no note tool.
- Hiring accounts. Resources, prompts and subscriptions of the protocol.
