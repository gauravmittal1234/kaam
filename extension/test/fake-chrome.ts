/** A hand-written stand-in for the parts of `chrome.*` the extension uses. Tests only. */

export interface OffscreenCall {
  type: string;
  [key: string]: unknown;
}

export class FakeChrome {
  session: Record<string, unknown> = {};
  local: Record<string, unknown> = {};
  offscreenOpen = false;
  offscreenCreated: { url: string; reasons: string[]; justification: string }[] = [];
  offscreenCalls: OffscreenCall[] = [];
  /** What the fake offscreen document answers, by message type. */
  offscreenReplies: Record<string, (msg: OffscreenCall) => unknown> = {
    'offscreen/start': () => ({ ok: true }),
    'offscreen/pause': () => ({ ok: true }),
    'offscreen/resume': () => ({ ok: true }),
    'offscreen/stop': () => ({ ok: true, tracks: [{ track: 'mic', chunkCount: 2 }] }),
    'offscreen/drain': () => ({ ok: true }),
    'offscreen/pending': () => ({ ok: true, pending: 0 }),
    'offscreen/abort': () => ({ ok: true }),
  };
  streamIdCalls: number[] = [];
  injected = new Set<number>();
  uninjectable = new Set<number>();
  tabMessages: { tabId: number; msg: { type: string; [k: string]: unknown } }[] = [];
  badge = { text: '', color: '', title: '' };
  broadcasts: unknown[] = [];
  databasesDeleted = 0;

  private area(
    bag: () => Record<string, unknown>,
    replace: (next: Record<string, unknown>) => void,
  ) {
    return {
      get: async (key: string) => (key in bag() ? { [key]: structuredClone(bag()[key]) } : {}),
      set: async (items: Record<string, unknown>) =>
        replace({ ...bag(), ...structuredClone(items) }),
      remove: async (key: string) => {
        const next = { ...bag() };
        delete next[key];
        replace(next);
      },
    };
  }

  readonly api = {
    storage: {
      session: this.area(
        () => this.session,
        (n) => (this.session = n),
      ),
      local: this.area(
        () => this.local,
        (n) => (this.local = n),
      ),
    },
    tabCapture: {
      getMediaStreamId: async (options: { targetTabId: number }) => {
        this.streamIdCalls.push(options.targetTabId);
        return `stream-${options.targetTabId}`;
      },
    },
    offscreen: {
      createDocument: async (options: {
        url: string;
        reasons: string[];
        justification: string;
      }) => {
        if (this.offscreenOpen) throw new Error('Only a single offscreen document may be created.');
        this.offscreenOpen = true;
        this.offscreenCreated.push(options);
      },
      closeDocument: async () => {
        this.offscreenOpen = false;
      },
    },
    runtime: {
      getContexts: async () => (this.offscreenOpen ? [{}] : []),
      getManifest: () => ({ version: '0.1.0' }),
      sendMessage: async (msg: OffscreenCall & { target?: string }) => {
        if (msg.target === 'offscreen') {
          if (!this.offscreenOpen)
            throw new Error('Could not establish connection. Receiving end does not exist.');
          this.offscreenCalls.push(msg);
          const reply = this.offscreenReplies[msg.type];
          if (!reply) throw new Error(`fake offscreen: no reply for ${msg.type}`);
          return reply(msg);
        }
        this.broadcasts.push(msg);
        throw new Error('Could not establish connection. Receiving end does not exist.');
      },
    },
    scripting: {
      executeScript: async (options: { target: { tabId: number }; files: string[] }) => {
        if (this.uninjectable.has(options.target.tabId))
          throw new Error('Cannot access contents of the page.');
        this.injected.add(options.target.tabId);
        return [];
      },
    },
    tabs: {
      sendMessage: async (tabId: number, msg: { type: string }) => {
        if (!this.injected.has(tabId) || this.uninjectable.has(tabId)) {
          throw new Error('Could not establish connection. Receiving end does not exist.');
        }
        this.tabMessages.push({ tabId, msg });
        if (msg.type === 'banner/remove') this.injected.delete(tabId);
      },
    },
    action: {
      setBadgeText: async (d: { text: string }) => void (this.badge.text = d.text),
      setBadgeBackgroundColor: async (d: { color: string }) => void (this.badge.color = d.color),
      setTitle: async (d: { title: string }) => void (this.badge.title = d.title),
    },
  };

  /** What a browser restart does: session storage and the offscreen document are gone. */
  restartBrowser(): void {
    this.session = {};
    this.offscreenOpen = false;
    this.injected.clear();
  }

  calls(type: string): OffscreenCall[] {
    return this.offscreenCalls.filter((c) => c.type === type);
  }
}
