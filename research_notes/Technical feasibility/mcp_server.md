# MCP server feature — technical feasibility notes

Researched 25 Dec 2026. Every fact below was read on a fetched page; the URL follows it.
Marks: **[summary]** = the page was long and the fact came from a model-extracted summary of it, not a verbatim read — re-check before relying on it. **[interpretation]** = my reading, not stated by the source. Section 8 lists everything not confirmed.

Feature: the platform exposes a remote MCP server so each user can connect their own AI assistant (Claude, ChatGPT/Codex, Gemini, Cursor, VS Code) to their account — read matched roles, pitches, tracker and reply status, and draft things. Nothing is sent (e.g. an email from the user's Gmail) without the user's approval inside the platform.

## Verdict

Feasible and well supported. Three things shape the design:

1. **Approval must be enforced on our server.** The spec's confirmation features are SHOULD-level and client-dependent. MCP tools create drafts only; the send happens from our web app after the user approves there.
2. **Google's Workspace AI Tools Addendum (linked as effective 1 Feb 2027) is the main open risk.** It requires AI-driven tools that access Workspace data to use a "Google MCP", and Google's existing Limited Use rules apply to data *derived* from Gmail too. Whether our MCP server exposing reply status is caught is not stated by Google. Needs a legal read and probably a question to Google before we expose anything Gmail-derived.
3. **Build to two spec eras.** The current spec (2026-07-28) is stateless; Claude's connector docs still list auth specs up to 2025-11-25. Serve both from one endpoint (the SDKs do this).

---

## 1. Spec version, transport, authorization

**Current version: 2026-07-28.** The spec index points at schema `2026-07-28`. https://modelcontextprotocol.io/specification/latest
Previous revision: 2025-11-25. https://modelcontextprotocol.io/specification/latest/changelog

Main changes in 2026-07-28 (changelog URL above):
- Stateless: the `initialize` handshake and `Mcp-Session-Id` sessions are removed. Every request carries protocol version and client capabilities in `_meta`.
- Servers MUST implement `server/discover`.
- The HTTP GET stream is replaced by `subscriptions/listen`; SSE resumability is removed.
- Server-initiated requests (elicitation, sampling) are replaced by Multi Round-Trip Requests: the server returns `resultType: "input_required"` and the client retries with `inputResponses`.
- Tasks moved to an extension. Roots, Sampling, Logging and Dynamic Client Registration are deprecated; the old HTTP+SSE transport is deprecated.
- Deprecated features stay at least twelve months; earliest removal is the first revision on or after 2027-07-28. https://modelcontextprotocol.io/specification/2026-07-28/deprecated

**Transport for remote servers: Streamable HTTP.** Standard transports are stdio and Streamable HTTP. https://modelcontextprotocol.io/specification/latest/basic/transports
Server requirements (https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http):
- One HTTP endpoint path that supports POST. Reply as `application/json` or `text/event-stream`.
- Requests carry `MCP-Protocol-Version` and `Mcp-Method` headers (`Mcp-Name` for tools/call etc.); reject header/body mismatches with 400.
- Servers MUST validate the `Origin` header (DNS rebinding); invalid Origin gets 403.
- For old-era traffic: GET/DELETE get 405; ignore `Mcp-Session-Id`.

**Older clients.** A server MAY serve both eras on the same endpoint ("dual-era"). Modern-only server + legacy client fails; dual-era server + legacy client works via `initialize` fallback. https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning

**Authorization model** (https://modelcontextprotocol.io/specification/latest/basic/authorization):
- Authorization is OPTIONAL in the spec, but HTTP servers that use it SHOULD follow this model. Based on OAuth 2.1 (draft 13).
- The MCP server is an OAuth 2.1 **resource server**. The authorization server can be ours or a separate provider.
- MCP servers MUST implement Protected Resource Metadata (RFC 9728). The document MUST include `authorization_servers`. On 401, point to it via `WWW-Authenticate: Bearer resource_metadata="..."` or serve it at the well-known URI. https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery
- The authorization server MUST expose RFC 8414 metadata or OpenID Connect Discovery.
- Client registration, in the client's priority order: pre-registered → **Client ID Metadata Documents (CIMD)** if the AS advertises `client_id_metadata_document_supported: true` → Dynamic Client Registration (DCR) as fallback → ask the user. CIMD is SHOULD; DCR is MAY and deprecated as of 2026-07-28. https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration
- PKCE with S256 is required of clients; the AS must advertise `code_challenge_methods_supported`. Clients send the RFC 8707 `resource` parameter. https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations
- MCP servers MUST validate that the token's audience is this server, MUST return 401 for invalid/expired tokens, and MUST NOT pass tokens through to other APIs.
- Scopes: SHOULD send `scope` in the 401 challenge; 403 + `insufficient_scope` for step-up.
- AS SHOULD return `iss` in authorization responses (RFC 9207); short-lived access tokens; rotate refresh tokens for public clients.

**What we must implement for per-user sign-in (checklist):**
1. Streamable HTTP endpoint over HTTPS on port 443 (Claude requires 443 — section 2).
2. `/.well-known/oauth-protected-resource` + `WWW-Authenticate` on 401.
3. An OAuth 2.1 authorization server (own or hosted: WorkOS, Auth0, Stytch, Descope) with AS metadata, authorization-code + PKCE S256, refresh tokens with rotation, `iss` parameter, exact redirect-URI matching.
4. **Both CIMD and DCR**: CIMD is the spec's direction and ChatGPT's preference; DCR is still what several clients fall back to (Gemini CLI, Gemini app, Cursor).
5. Audience-bound tokens; user identity taken from the token `sub`, never from tool arguments.
6. Scopes split read vs draft (e.g. `roles:read`, `tracker:read`, `drafts:write`). No "send" scope at all.
7. Consent screen that names the client and shows the redirect host.
8. Dual-era protocol handling (2025-06-18 / 2025-11-25 and 2026-07-28).

## 2. Client support today

| Client | How a user adds our server | Plans / limits | Source |
|---|---|---|---|
| **Claude** (claude.ai, Desktop, Cowork) | Connectors → "+ Add" → "Add custom connector", paste URL | Free, Pro, Max, Ultra, Team, Enterprise. Free limited to one custom connector. Team: only Owners/Primary Owners add; Enterprise: Owners or a custom role; members then connect individually | https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp |
| **Claude mobile** | Connector works from mobile once added (it runs from Anthropic's cloud). Adding from mobile: not confirmed | — | same |
| **Claude Code** | `claude mcp add --transport http <name> <url>`, then `/mcp` to sign in. Scopes: local, project (`.mcp.json`), user. claude.ai connectors also appear automatically | Output cap 25,000 tokens per result | https://code.claude.com/docs/en/mcp **[summary for part]** |
| **ChatGPT** | Plugins → plus → "Add custom MCP server" → HTTPS URL → auth → "Create as a plugin". Developer Mode no longer needed | Stated for **Business and Enterprise/Edu on ChatGPT web**. Business: only admins/owners create; Enterprise: RBAC. **Web only — not mobile.** Free/Go/Plus/Pro not confirmed | https://help.openai.com/en/articles/12584461-developer-mode-apps-and-full-mcp-connectors-in-chatgpt-beta |
| **Codex CLI/IDE** | `codex mcp add <name> --url <url>`; `codex mcp login <name>`; or `[mcp_servers.<name>] url = "..."` in `config.toml` | Default tool timeout 60 s | https://developers.openai.com/codex/mcp (redirects to learn.chatgpt.com/docs/extend/mcp) **[summary]** |
| **Gemini app** (web) | Settings → Connected Apps → "Add a custom app" → MCP URL. Client credentials can be entered if the server lacks DCR | **US only, 18+, personal Google accounts, English, History on** | https://support.google.com/gemini/answer/17209137?hl=en |
| **Gemini CLI** | `mcpServers` in settings.json with `httpUrl`; OAuth auto-discovery with DCR | Page says Gemini CLI was replaced by Antigravity CLI on 18 Jun 2026 for unpaid and Google One users | https://geminicli.com/docs/tools/mcp-server/ |
| **Gemini Enterprise** | Custom MCP connector: not confirmed | — | https://docs.cloud.google.com/gemini/enterprise/docs |
| **Cursor** | `url` entry under `mcpServers` in `.cursor/mcp.json`; OAuth via DCR or static client credentials, PKCE | Approval asked by default. No plan limits or tool cap stated. Note: cursor.com/docs/context/mcp now redirects to docs.grok.com, and the page calls the product "Grok Build" | https://docs.grok.com/build/agents-window/mcp |
| **VS Code (Copilot)** | Add Server → HTTP; or `"type": "http", "url": ...` in `.mcp.json` / `.vscode/mcp.json`; OAuth handled automatically; `oauthClientId` for a pre-registered client | Plan availability, tool cap, DCR/CIMD support not on fetched pages | https://code.visualstudio.com/docs/copilot/customization/mcp-servers , https://code.visualstudio.com/docs/agents/reference/mcp-configuration |

**Claude technical requirements** (https://claude.com/docs/connectors/building , https://claude.com/docs/connectors/building/authentication):
- Streamable HTTP; legacy HTTP+SSE still accepted but being deprecated.
- Claude follows the 2025-03-26, 2025-06-18 and 2025-11-25 authorization specs.
- Auth options in the custom-connector dialog: Claude's OAuth client (CIMD), automatic registration (DCR), or our own client ID/secret.
- Callback: `https://claude.ai/api/mcp/auth_callback`. Claude Code uses a loopback redirect on any port.
- Refreshes on 401 and up to five minutes before expiry; asks for `offline_access` if listed. PKCE S256 required.
- Must be reachable from Anthropic's IP ranges on port 443.
- Supports tools, prompts, resources. Not yet: resource subscriptions, sampling.
- Limits: about 150,000 characters per result and 240 s per tool call on claude.ai/Desktop.

**ChatGPT technical requirements** (https://developers.openai.com/apps-sdk/build/auth , https://developers.openai.com/api/docs/guides/developer-mode):
- SSE and streaming HTTP; read and write tools both supported.
- OAuth 2.1 per the MCP authorization spec; protected resource metadata; S256.
- CIMD preferred (client ID `https://chatgpt.com/oauth/client.json`); DCR supported.
- Redirect URI: `https://chatgpt.com/connector_platform_oauth_redirect` if we send `iss`; otherwise a per-connector callback URL shown on the management page.
- No client-credentials grant. Request `offline_access` or access lapses.
- Deep research uses custom apps for read/fetch only.

## 3. Directory listing

### Anthropic Connectors Directory
Sources: https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy (dated 27 Oct 2026), https://claude.com/docs/connectors/building/submission , https://claude.com/docs/connectors/building/review-criteria , https://claude.com/docs/directory/publish
- Who can submit: Pro, Max, Ultra, Team or Enterprise account (Free cannot); on Team/Enterprise an Owner. Portal: claude.ai/directory/manage.
- Requirements: every tool has a `title` and the applicable `readOnlyHint` or `destructiveHint`; tool names ≤ 64 characters; secure OAuth 2.0 with recognised-CA certificates; privacy policy link; verified contact and support channel; a standard test account with sample data; at least three working example prompts; documentation; Streamable HTTP; frugal token use.
- Policy rules that touch us: no autonomous financial transactions without human-in-the-loop; must not make Claude call other software unless the user asked; must not collect extraneous conversation data, even for logging; must not query Claude's memory or chat history; no hidden instructions in tool descriptions.
- Review: automated policy scan, approved by default as a "Community connector"; some get human review, "review times vary with queue volume". **No timeline stated.** Escalation: mcp-review@anthropic.com.

### OpenAI app/plugin directory
Sources: https://developers.openai.com/apps-sdk/app-submission-guidelines , https://developers.openai.com/apps-sdk/deploy/submission , https://developers.openai.com/plugins/deploy/app-review
- Individual or business verification in organisation settings.
- Published privacy policy; customer support contact.
- Demo account login with sample data, working without MFA or email/SMS codes.
- Five positive and three negative test cases, a video walkthrough, release notes.
- Explicit booleans for `readOnlyHint`, `destructiveHint`, `openWorldHint` on every tool. Mismatch between annotations and behaviour is a listed rejection reason.
- Collect minimum data; do not request or reconstruct full conversation history.
- OAuth, none, or mixed auth only — no API keys or fixed bearer tokens for public submissions.
- Projects with EU data residency cannot submit MCP plugins.
- Guideline 3.5b: plugins that are mainly "unofficial connectors" to someone else's service are not approved. **[interpretation]** A tool that lets ChatGPT read the user's Gmail through us could be read this way; exposing only our own data (roles, tracker, status) avoids it.
- Process: upload, automated scans, submit, email feedback, publish on approval. **No timeline stated**; OpenAI asks developers not to request expedited review.

## 4. Human approval

**What the spec offers**
- Tools page: there SHOULD always be a human in the loop able to deny tool invocations; applications SHOULD show confirmation prompts. https://modelcontextprotocol.io/specification/latest/server/tools
- Tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) are hints; clients MUST treat them as untrusted unless the server is trusted (tools page). Definitions and defaults (readOnly false, destructive true, idempotent false, openWorld true): https://modelcontextprotocol.io/specification/2026-07-28/schema **[summary]**
- Elicitation: form mode (structured input) and URL mode (send the user to our web page). Clients must declare the capability; servers MUST NOT send modes the client lacks and MUST handle decline/cancel/failure. In URL mode, "accept" means the user agreed to open the URL, not that the interaction finished. https://modelcontextprotocol.io/specification/latest/client/elicitation
- The spec states it cannot enforce consent principles at protocol level. https://modelcontextprotocol.io/specification/latest

**How clients behave**
- Claude: users can pick "Allow always" per tool. Read-only tools can run without per-call confirmation and destructive ones can require it, depending on user, organisation and conversation settings. https://claude.com/docs/connectors/building/review-criteria , https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp
- ChatGPT: write actions need confirmation by default; a tool without `readOnlyHint` is treated as a write; the user can remember approve/deny for the conversation. OpenAI: "Annotations inform client safeguards; they do not grant permission." https://developers.openai.com/api/docs/guides/developer-mode
- Gemini app: manual confirmation for write actions. https://support.google.com/gemini/answer/17209137?hl=en
- Gemini CLI: `trust: true` bypasses all confirmations for a server; "always allow" options exist. https://geminicli.com/docs/tools/mcp-server/ **[summary for wording]**
- Cursor: approval by default; allowlisted tools run immediately in auto-review mode. https://docs.grok.com/build/agents-window/mcp
- Elicitation support: Claude lists it against spec 2026-07-28; Cursor lists it as supported; VS Code and ChatGPT not confirmed.

**Conclusion: a server cannot rely on client confirmation.** Reasons: the requirement is SHOULD; users can switch on "always allow" or `trust`; elicitation is optional per client; and an approval click in an assistant can itself be driven by injected text the user never read. The Invariant Labs GitHub MCP incident worked despite Claude Desktop's prompts because users had chosen "Always Allow". https://invariantlabs.ai/blog/mcp-github-vulnerability

**Design that follows:**
- MCP exposes no send tool. `create_pitch_draft` / `update_draft` write a draft row with status `pending_approval` and return a link to it.
- The user approves in our web app, in a logged-in browser session, seeing the exact recipient, subject and body. Only that action triggers the Gmail send.
- Approval is bound to a hash of the draft content; any later edit through MCP resets it.
- Optional nicety: URL-mode elicitation to open the approval page from inside the assistant where supported. Never the only path.
- Annotate honestly: read tools `readOnlyHint: true`; draft tools `readOnlyHint: false, destructiveHint: false, openWorldHint: false`.

## 5. Security

**Spec security best-practices page** (https://modelcontextprotocol.io/specification/latest/basic/security_best_practices — served from /docs/tutorials/security/security_best_practices):
- Covers confused deputy (per-client consent for proxy servers), token passthrough (forbidden), SSRF (also applies to an authorization server fetching CIMD documents — block private IP ranges), state-handle hijacking (bind handles to the authenticated user; possession of a handle is not authentication), mix-up attacks, localhost redirect impersonation, CIMD trust policies, scope minimisation (small initial scope set, step-up, no wildcard scopes, log elevation events).
- It does **not** mention prompt injection. Rate limiting and audit logging appear only in passing.
- The tools page is where the spec says servers MUST validate inputs, implement access controls, rate limit tool invocations and sanitise outputs. https://modelcontextprotocol.io/specification/latest/server/tools

**Prompt injection / lethal trifecta**
- Simon Willison's lethal trifecta: private data + exposure to untrusted content + ability to communicate externally. He says no guardrail prevents it reliably and the safe course is to avoid combining all three. https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/
- His MCP piece: treat the spec's human-in-the-loop SHOULDs as MUSTs. https://simonwillison.net/2025/Apr/9/mcp-prompt-injection/
- Anthropic (Nov 2025): prompt injection is "far from a solved problem". https://www.anthropic.com/research/prompt-injection-defenses
- OpenAI to MCP developers: assume injection reaches the server; validate all inputs server-side; human confirmation for irreversible operations; least-privilege scopes; keep audit logs; redact PII from logs. https://developers.openai.com/apps-sdk/guides/security-privacy
- OWASP LLM01:2025 lists a job description carrying hidden instructions as an example scenario; mitigations include least privilege, human approval for high-risk actions, and segregating external content. https://genai.owasp.org/llmrisk/llm01-prompt-injection/
- OWASP MCP Top 10 (beta): includes token mismanagement, scope creep, tool poisoning, prompt injection via contextual payloads, lack of audit and telemetry, context over-sharing. https://owasp.org/www-project-mcp-top-10/

**How it applies to us [interpretation]:** our tool results carry two untrusted text sources — job posts and inbound email replies. The user's assistant already holds private data (ours, plus whatever else they connected). The third leg, external communication, is what we control: with no send tool and approval in our web app, our server does not complete the trifecta on its own. We cannot stop the user's other connectors from providing an exfiltration path, so we should also limit what we hand over.

**Controls to build:**
- Return structured fields (status enums, dates, company, role title) by default; third-party free text only via a separate, clearly labelled tool, length-capped, in a field marked as untrusted content.
- Prefer reply *status* over reply *text* (also helps with section 7).
- Draft recipients restricted server-side to contacts already attached to that role in our system; an assistant cannot introduce a new address.
- Per-user and per-token rate limits; per-day draft caps.
- Audit log of every tool call (user, client ID, tool, argument hash, result size, time) shown to the user in settings. Do not log conversation content — Anthropic's directory policy forbids collecting it.
- Short-lived access tokens, rotating refresh tokens, a "connected assistants" page with per-client revoke.
- Tool descriptions static and reviewed; no dynamic text in them.

## 6. Build and hosting effort

**Official SDKs** (https://modelcontextprotocol.io/docs/sdk): Tier 1 — TypeScript, Python, C#, Go, Rust, Ruby, Swift. Tier 2 — Java. Tier 3 — PHP, Kotlin.
- TypeScript: main branch is v2 (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`), implements 2026-07-28, Streamable HTTP and auth helpers. https://github.com/modelcontextprotocol/typescript-sdk
- Python: v2 supports 2026-07-28. https://github.com/modelcontextprotocol/python-sdk
- Go: v1.7.0+ targets 2026-07-28; has `auth` and `oauthex` packages. https://github.com/modelcontextprotocol/go-sdk

**Hosting**
- Cloudflare: `createMcpHandler` (stateless) from the Agents SDK, deployed with wrangler. https://developers.cloudflare.com/agents/guides/remote-mcp-server/
- Cloudflare auth: `@cloudflare/workers-oauth-provider` gives an authorization server and resource-server wrapper, with CIMD and optional DCR; works with Stytch, Auth0, WorkOS, Descope, GitHub, Google. https://developers.cloudflare.com/agents/model-context-protocol/authorization/
- Cloudflare Workers pricing: Free 100,000 requests/day with 10 ms CPU per invocation; Paid minimum $5/month including 10 million requests/month. https://developers.cloudflare.com/workers/platform/pricing/
- Because 2026-07-28 is stateless, the server can equally be a route in our existing backend behind the same load balancer — no sticky sessions needed **[interpretation from the changelog]**.

**Effort estimate [interpretation, not sourced]:**
- MCP endpoint with 8–12 tools on an SDK, wrapping existing internal APIs: about 1 week.
- OAuth authorization server (CIMD + DCR, consent screen, refresh rotation, revoke UI): 1–2 weeks with a hosted provider, 3–4 building it ourselves.
- Draft-approval flow, audit log, rate limits: about 1 week (the approval flow is needed for the product anyway).
- Testing across Claude, ChatGPT, Gemini, Cursor, VS Code, plus directory submissions: 1–2 weeks elapsed, with unknown review waits.
- Total: roughly 4–6 weeks for one engineer. Running cost is negligible next to the rest of the platform.

## 7. Google Workspace AI Tools Addendum

**What exists**
- "Workspace AI Tools Addendum" at https://workspace.google.com/terms/ai-tools — last modified 21 Dec 2026; a previous version dated 24 Nov 2026 is linked.
- The effective date **1 Feb 2027** appears as the link label on https://developers.google.com/workspace/terms (last modified 2 Dec 2026). The addendum page itself shows no effective date.
- It supplements the Google APIs Terms of Service and refers to the Workspace API policies.

**What it says** (paraphrased from the fetched page; short phrases quoted)
- "GWS Access Tool": any AI agent, AI harness, software, application, AI model or model-based service that can obtain user data through a Workspace access point. A "Third-Party Access Tool" is one provided or operated by a third party or run through a third-party harness.
- "Google MCP": an MCP server, endpoint or tool interface that Google provides — the Google Workspace CLI is given as an example of one. So the claim "must use Google's MCP servers **or** CLI" is slightly off: the text requires "a Google MCP", and the CLI counts as one.
- Clause 1: a GWS Access Tool must use a Google MCP where it is, or is driven by, an AI agent, AI harness or AI model — or where it systematically retrieves user data for indexing, embedding or querying by an AI model. Disguising a tool to avoid this is prohibited. Only stated exception: tools a Workspace administrator certifies under the internal-use exception.
- Clause 2 prohibitions include: processing user data for anything other than active, user-authorised tasks; keeping "Google Technical Information" (embeddings, memory indexes, user profiles and similar derived artefacts) beyond 30 days; keeping data after disconnect; using data for model training, fine-tuning, evaluation sets or distillation.
- Clause 3: Google may restrict or end access immediately on reasonable belief of breach.
- "User data" is not defined on the page.

**Existing rules that already apply** (https://developers.google.com/workspace/workspace-api-user-data-developer-policy , https://support.google.com/cloud/answer/13464321)
- Limited Use requirements apply to data **derived** from sensitive and restricted scopes, not only raw data.
- Transfers of data are not allowed except for user-facing features with consent, security, legal compliance, or mergers.
- No using user data to create, train or improve an AI/ML model beyond that user's own personalised model.
- Developers must have users granularly confirm MCP, tool, skill or other agentic invocations.

**Does it affect us?** Google does not address this case. My reading **[interpretation]**:
- *Our own backend reading Gmail and classifying replies with an LLM.* This is separate from the MCP feature but is the larger exposure: clause 1 covers tools "driven by" an AI model and systematic retrieval for querying by a model. On a plain reading our inbox reader fits and would have to go through Google's Gmail MCP (`https://gmailmcp.googleapis.com/mcp/v1`) rather than the Gmail REST API. Not confirmed by Google. This bears on the earlier decision to read candidate inboxes from day one.
- *Our MCP server exposing reply status (replied / no reply / date).* Derived data, so Limited Use still applies. Handing it to the user's own assistant at the user's request is arguably a user-facing feature with consent, but an assistant run by Anthropic or OpenAI is a third party, so it may count as a transfer. Lower risk, not clear.
- *Our MCP server exposing email text.* Highest risk: raw restricted-scope content passing to a third-party AI tool through a non-Google MCP. Do not ship this without written clarity.
- A user who wants their assistant to read their email can connect Google's own Gmail MCP server directly; we do not need to be the conduit.

**Google's own MCP servers** (https://developers.google.com/workspace/guides/configure-mcp-servers): nine generally available servers including Gmail, Drive, Calendar, Docs, Sheets, Slides, Chat, Tasks, People. OAuth clients need "Use this client for an AI-powered agent" selected. Official CLI announced 18 Dec 2026: https://workspaceupdates.googleblog.com/2026/12/new-workspace-mcp-and-cli-updates-and-workspace-studio-approval-controls.html

**Recommendation:** v1 MCP exposes only platform-native data (roles, pitches, tracker entries the user or we created) plus a coarse reply status, with email text excluded. Get a legal read of the addendum and ask Google directly, through the OAuth verification / restricted-scope review channel, about both the inbox reader and the derived-status exposure before 1 Feb 2027.

## 8. Not confirmed

- Effective date 1 Feb 2027 on the addendum text itself (seen only as a link label on developers.google.com/workspace/terms).
- Whether the addendum covers a developer's own LLM pipeline over Gmail API data, or a developer-run MCP server exposing Gmail-derived data. Google is silent.
- Whether passing data to an LLM vendor or to the user's assistant is a "transfer" under Limited Use.
- Definition of "user data" in the addendum; the 24 Nov 2026 version; the Gmail-specific policy page (not fetched).
- ChatGPT custom MCP on Free, Go, Plus, Pro — the help article names only Business and Enterprise/Edu.
- Whether ChatGPT's per-app permission levels apply to custom MCP plugins.
- Adding a custom connector from Claude mobile; the "allow once" label in Claude.
- Review timelines for either directory — neither states one.
- Anthropic's exact IP ranges (page linked, not fetched).
- Cursor: plan restrictions and any tool cap. Its docs now redirect to docs.grok.com under the name "Grok Build"; the reason was not investigated.
- VS Code: Copilot plan availability, tool cap, DCR/CIMD and elicitation support.
- Gemini Enterprise custom MCP connectors (the guessed URL returned 404).
- SDK version numbers; C#, Java, Kotlin, Rust, Ruby, Swift, PHP SDK status.
- Hosting guides other than Cloudflare (Vercel, Cloud Run, AWS, Azure) — not fetched.
- `ToolAnnotations` wording and defaults, Codex CLI details, and parts of the Claude Code page come from model-extracted summaries of long pages.
- Effort estimates in section 6 are mine, not sourced.
