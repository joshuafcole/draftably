// The file session keeps save progress, a held conflict and the event stream as separate state.
// Each test is a case where one concern used to erase another.
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { DiagramSession } from '../src/state/session';

beforeAll(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
  vi.stubGlobal(
    'DOMRect',
    class {
      x = 0;
      y = 0;
      width = 1;
      height = 1;
      left = 0;
      top = 0;
      right = 1;
      bottom = 1;
    },
  );
  vi.stubGlobal('document', {
    title: '',
    createElement: () => ({
      getContext: () => ({ measureText: (text: string) => ({ width: text.length * 7 }) }),
    }),
  });
});
afterAll(() => vi.unstubAllGlobals());

const src = (label: string) => `diagram "Probe" version=1\nnode a "${label}"\n`;
const session = async (): Promise<DiagramSession> =>
  (await import('../src/state/session')).createDiagramSession();
const settle = async (s: DiagramSession) => {
  for (let i = 0; i < 200 && s.fileCompiling(); i++)
    await new Promise(resolve => setTimeout(resolve, 0));
};

/** A fake file server: GET returns each file, PUT answers from `onPut`. */
function server(onPut: (url: string, body: { source: string; base: string }) => Promise<Response>) {
  const disk: Record<string, { source: string; revision: string }> = {
    'a.draft': { source: src('A on disk'), revision: 'a1' },
    'b.draft': { source: src('B on disk'), revision: 'b1' },
  };
  const streams: (EventTarget & { url: string })[] = [];
  vi.stubGlobal(
    'EventSource',
    class extends EventTarget {
      constructor(readonly url: string) {
        super();
        streams.push(this);
      }
      close() {}
    },
  );
  const puts: { url: string; source: string }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      puts.push({ url, source: body.source });
      return onPut(url, body);
    }
    const file = decodeURIComponent(url.split('file=')[1] ?? '');
    return Response.json({ name: file, path: `/${file}`, ...disk[file] });
  });
  const push = (source: string, revision: string) =>
    streams
      .at(-1)!
      .dispatchEvent(new MessageEvent('source', { data: JSON.stringify({ source, revision }) }));
  return { streams, puts, push };
}

it('D1: a second outside change keeps a conflict a conflict', async () => {
  const fs = server(async () =>
    Response.json({ source: src('A changed'), revision: 'a2' }, { status: 409 }),
  );
  const s = await session();
  await s.openFileSession('a.draft');
  await settle(s);
  await s.typeSource(src('My edit'), 1); // the save meets a newer file: Conflict
  await s.settleSave();
  await settle(s);
  expect(s.fileStatus()).toBe('conflict');
  expect(s.conflictProposal()).toBe(src('My edit'));
  fs.push(src('A changed again'), 'a3'); // the outside writer keeps going
  await settle(s);
  // The banner still offers "My edit"; the toolbar and the file-switch guard must agree.
  expect(s.conflictProposal()).toBe(src('My edit'));
  expect(s.fileStatus()).toBe('conflict');
  // A dropped stream shows beside the conflict, not instead of it.
  fs.streams.at(-1)!.dispatchEvent(new Event('error'));
  expect(s.fileStatus()).toBe('conflict');
  expect(s.fileOffline()).toBe(true);
});

it("D2: opening another file never offers the last file's unsaved edit", async () => {
  const fs = server(async url =>
    url.includes('a.draft')
      ? Response.json({ source: src('A changed'), revision: 'a2' }, { status: 409 })
      : Response.json({ revision: 'b2' }),
  );
  const s = await session();
  await s.openFileSession('a.draft');
  await settle(s);
  await s.typeSource(src('My edit to A'), 1);
  await s.settleSave();
  await settle(s);
  fs.push(src('A changed again'), 'a3');
  await settle(s);
  await s.openFileSession('b.draft');
  await settle(s);
  // "Save my edit" in B's banner would write A's text into B.
  s.saveProposalOverDisk();
  await s.settleSave();
  expect(
    fs.puts.filter(p => p.url.includes('b.draft') && p.source === src('My edit to A')),
  ).toEqual([]);
});

it('D3: a save that lands while the event stream is down keeps the Offline status', async () => {
  let release!: () => void;
  const paused = new Promise<void>(resolve => (release = resolve));
  const fs = server(async () => {
    await paused;
    return Response.json({ revision: 'a2' });
  });
  const s = await session();
  await s.openFileSession('a.draft');
  await settle(s);
  void s.typeSource(src('My edit'), 1);
  await vi.waitFor(() => expect(s.fileStatus()).toBe('saving'));
  fs.streams.at(-1)!.dispatchEvent(new Event('error')); // the stream drops
  expect(s.fileStatus()).toBe('offline');
  release();
  await s.settleSave();
  // Outside changes are not followed until the stream reopens; the banner must say so.
  expect(s.fileStatus()).toBe('offline');
});

it('a disk event buffered during a save that meets a 409 does not roll back the conflict', async () => {
  const fs = server(async () => {
    fs.push(src('A older'), 'a2'); // arrives while the PUT is in flight
    return Response.json({ source: src('A newest'), revision: 'a3' }, { status: 409 });
  });
  const s = await session();
  await s.openFileSession('a.draft');
  await settle(s);
  await s.typeSource(src('My edit'), 1);
  await s.settleSave();
  await settle(s);
  expect(s.fileStatus()).toBe('conflict');
  expect(s.currentSource()).toBe(src('A newest'));
});
