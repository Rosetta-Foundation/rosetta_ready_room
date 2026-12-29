import { injectable } from 'inversify';
import type { ClientConfig } from './types.js';
import type { Input } from '../src/types.js';

export interface IRoomRepository {
  config(): Promise<unknown>;
  request(config: ClientConfig, token: string, input: Input): Promise<Response>;
}
/** Keep bearer credentials on the configured endpoint, including during redirects. */
@injectable()
export class RoomRepository implements IRoomRepository {
  async config(): Promise<unknown> {
    const result = await fetch('/config.json', { cache: 'no-store' });
    if (!result.ok) throw Error('Configuration unavailable');
    return result.json();
  }
  request(config: ClientConfig, token: string, input: Input) {
    return fetch(config.api + '/room', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(input),
    });
  }
}
