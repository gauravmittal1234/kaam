import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientProvider,
  type OAuthClientMetadata,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from '@modelcontextprotocol/client';

/**
 * An AI assistant, scripted: the official MCP client with a sign-in store in memory and
 * a real callback address on this computer, as command-line assistants have.
 */
export class ScriptedAssistant implements OAuthClientProvider {
  client!: Client;
  /** Where the assistant asked the person to go. */
  authorizationUrl: URL | null = null;
  savedTokens: StoredOAuthTokens | undefined;
  private information: StoredOAuthClientInformation | undefined;
  private verifier = '';
  private discovery: OAuthDiscoveryState | undefined;
  private callback: Promise<URLSearchParams>;

  private constructor(
    private readonly address: URL,
    private readonly name: string,
    private readonly server: Server,
    private readonly mode: 'legacy' | 'auto',
  ) {
    this.callback = new Promise((resolve) => {
      server.on('request', (request, response) => {
        const url = new URL(request.url ?? '/', 'http://localhost');
        response.setHeader('Content-Type', 'text/plain');
        response.end(url.pathname === '/callback' ? 'The assistant is connected.' : '');
        if (url.pathname === '/callback') resolve(url.searchParams);
      });
    });
  }

  static async start(
    baseURL: string,
    name: string,
    mode: 'legacy' | 'auto' = 'auto',
  ): Promise<ScriptedAssistant> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
    return new ScriptedAssistant(new URL('/mcp', baseURL), name, server, mode);
  }

  get redirectUrl(): string {
    return `http://localhost:${(this.server.address() as AddressInfo).port}/callback`;
  }
  get clientMetadata(): OAuthClientMetadata {
    return { client_name: this.name, redirect_uris: [this.redirectUrl] };
  }
  state = () => 'state-of-the-assistant';
  clientInformation = () => this.information;
  saveClientInformation = (information: StoredOAuthClientInformation) => {
    this.information = information;
  };
  tokens = () => this.savedTokens;
  saveTokens = (tokens: StoredOAuthTokens) => {
    this.savedTokens = tokens;
  };
  redirectToAuthorization = (url: URL) => {
    this.authorizationUrl = url;
  };
  saveCodeVerifier = (verifier: string) => {
    this.verifier = verifier;
  };
  codeVerifier = () => this.verifier;

  saveDiscoveryState = (state: OAuthDiscoveryState) => {
    this.discovery = state;
  };
  discoveryState = () => this.discovery;

  private open() {
    this.client = new Client(
      { name: this.name, version: '1.0.0' },
      { versionNegotiation: { mode: this.mode } },
    );
    return new StreamableHTTPClientTransport(this.address, { authProvider: this });
  }

  /** Try to connect; the server says to sign in, and the address to do it at comes back. */
  async askToConnect(): Promise<string> {
    try {
      await this.reconnect();
    } catch (error) {
      if (!(error instanceof UnauthorizedError)) throw error;
    }
    if (!this.authorizationUrl) throw new Error('The assistant was not asked to sign in.');
    return this.authorizationUrl.href;
  }

  async reconnect(): Promise<void> {
    const transport = this.open();
    await this.client.connect(transport);
  }

  /** What came back to the callback address after the person answered. */
  answer = () => this.callback;

  async finish(): Promise<void> {
    const params = await this.callback;
    if (params.get('state') !== 'state-of-the-assistant') throw new Error('Wrong state.');
    await this.open().finishAuth(params);
    await this.reconnect();
  }

  async use(
    name: string,
    input: Record<string, unknown> = {},
  ): Promise<{ isError: boolean; text: string; data: Record<string, never> }> {
    const result = await this.client.callTool({ name, arguments: input });
    const [first] = result.content;
    const text = first?.type === 'text' ? first.text : '';
    const isError = result.isError === true;
    return { isError, text, data: isError ? {} : (JSON.parse(text) as Record<string, never>) };
  }

  async stop(): Promise<void> {
    await this.client?.close().catch(() => undefined);
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }
}
