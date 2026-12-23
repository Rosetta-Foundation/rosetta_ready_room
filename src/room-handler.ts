import { inject, injectable } from "inversify";
import { ROOM_TOKENS as T, type Result } from "./types.js";
import type { IRoomService } from "./room-service.js";
export interface IRoomHandler {
  handle(subject: string, body: string): Promise<Result>;
}
/** Only the transport may supply the verified subject. Invalid requests never echo user material. */
@injectable()
export class RoomHandler implements IRoomHandler {
  constructor(@inject(T.service) private readonly _service: IRoomService) {}
  async handle(subject: string, body: string) {
    const invalid = { status: 400, body: { error: "Invalid request" } };
    if (Buffer.byteLength(body) > 20000) return invalid;
    let input;
    try {
      input = JSON.parse(body);
    } catch {
      return invalid;
    }
    if (!input || typeof input !== "object" || Array.isArray(input))
      return invalid;
    return this._service.execute({ subject, input });
  }
}
