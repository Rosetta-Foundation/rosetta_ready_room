import { inject, injectable } from 'inversify';
import {
  BROWSER_TOKENS,
  type Snapshot,
  type ClientConfig,
  type Operation,
} from './types.js';
import type { IRoomRepository } from './room-repository.js';
import type { Input } from '../src/types.js';
import { readConfig, readSnapshot } from './utils/wire.js';

type Result =
  Snapshot | { status: 'closed' } | { error: string } | { accessEnded: true };
export interface IRoomService {
  config(): Promise<ClientConfig>;
  request(
    config: ClientConfig,
    token: string,
    input: Input & { op: Operation },
  ): Promise<Result>;
}
/** An expired read ends access. A refused write can also be a rejected
 * operation in an otherwise valid session, so allow the next refresh. */
@injectable()
export class RoomService implements IRoomService {
  constructor(
    @inject(BROWSER_TOKENS.repository) private readonly _rooms: IRoomRepository,
  ) {}
  async config() {
    return readConfig(await this._rooms.config());
  }
  async request(
    config: ClientConfig,
    token: string,
    input: Input & { op: Operation },
  ): Promise<Result> {
    const response = await this._rooms.request(config, token, input);
    if (
      response.status === 401 ||
      (response.status === 403 && input.op === 'view')
    )
      return { accessEnded: true };
    const data: unknown = await response.json();
    if (!response.ok)
      return {
        error:
          data &&
          typeof data === 'object' &&
          'error' in data &&
          typeof data.error === 'string'
            ? data.error
            : 'Room unavailable',
      };
    return readSnapshot(data);
  }
}
