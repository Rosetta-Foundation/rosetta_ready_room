import 'reflect-metadata';
import { Container } from 'inversify';
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomService } from '../dist/typed/browser/room-service.js';
import { BROWSER_TOKENS } from '../dist/typed/browser/types.js';

test('browser distinguishes expired access from a refused write and ignores incomplete room data', async () => {
  const container = new Container();
  let response;
  const local = { local: true, api: 'http://127.0.0.1' };
  const fake = { config: async () => local, request: async () => response };
  container.bind(BROWSER_TOKENS.repository).toConstantValue(fake);
  container.bind(BROWSER_TOKENS.service).to(RoomService);
  const service = container.get(BROWSER_TOKENS.service);
  const config = await service.config();
  assert.deepEqual(config, local);
  const send = (op) => service.request(config, 'test', { op });
  response = Response.json({ error: 'Refused' }, { status: 403 });
  assert.deepEqual(await send('post'), { error: 'Refused' });
  assert.deepEqual(await send('view'), { accessEnded: true });
  response = Response.json({ status: 'active', profiles: [], lines: [] });
  await assert.rejects(send('view'), /Incomplete room/);
  response = Response.json({ status: 'setup', host: 'private' });
  assert.deepEqual(await send('view'), { status: 'setup' });
  fake.config = async () => ({ api: 'broken' });
  await assert.rejects(service.config(), /Invalid room configuration/);
});
