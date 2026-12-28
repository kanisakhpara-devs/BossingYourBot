import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerMessage } from '@bossingyourbot/protocol';
import { startServer, type RunningServer } from './server.js';

let running: RunningServer | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

describe('backend server', () => {
  it('answers /api/health on a free port', async () => {
    running = await startServer({ port: 0 });
    const res = await fetch(`http://127.0.0.1:${running.port}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, app: 'bossingyourbot', protocol: 1 });
  });

  it('lets nobody else connect: a website could start programs', async () => {
    running = await startServer({ port: 0 });
    const from = (origin: string) =>
      new Promise((done) => {
        const ws = new WebSocket(`ws://127.0.0.1:${running!.port}/ws`, { origin });
        ws.on('open', () => (ws.close(), done('open')));
        ws.on('error', () => done('refused'));
      });
    expect(await from('https://example.com')).toBe('refused');
    expect(await from('http://127.0.0.1.example.com')).toBe('refused');
    expect(await from('http://127.0.0.1:5173')).toBe('open');
  });

  it('says hello and answers ping over /ws', async () => {
    running = await startServer({ port: 0 });
    const ws = new WebSocket(`ws://127.0.0.1:${running.port}/ws`);
    const msgs: ServerMessage[] = [];
    await new Promise<void>((done) => {
      ws.on('message', (d) => {
        const m = JSON.parse(String(d)) as ServerMessage;
        msgs.push(m);
        if (m.type === 'hello') ws.send(JSON.stringify({ type: 'ping', t: 42 }));
        if (m.type === 'pong') done();
      });
    });
    ws.close();
    expect(msgs.map((m) => m.type)).toEqual(['hello', 'team.state', 'pong']);
    expect(msgs[2]).toEqual({ type: 'pong', t: 42 });
  });

  it('lets the page load an imported robot, which is a blob', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bossingyourbot-static-'));
    await writeFile(join(dir, 'index.html'), '');
    running = await startServer({ port: 0, staticDir: dir });
    const { headers } = await fetch(`http://127.0.0.1:${running.port}/`);
    expect(headers.get('content-security-policy')).toMatch(/connect-src [^;]*blob:/);
  });

  it('serves the built web app and blocks path traversal', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bossingyourbot-static-'));
    await writeFile(join(dir, 'index.html'), '<h1>BossingYourBot</h1>');
    running = await startServer({ port: 0, staticDir: dir });
    const base = `http://127.0.0.1:${running.port}`;
    expect(await (await fetch(`${base}/`)).text()).toBe('<h1>BossingYourBot</h1>');
    const evil = await fetch(`${base}/..%2f..%2fwindows%2fwin.ini`);
    expect(await evil.text()).not.toContain('[fonts]');
  });
});
