import { injectable } from "inversify";
import type { IRoomRepository } from "./room-repository.js";
import type { Room } from "./types.js";
/** Process-local equivalent of the table's compare-and-swap, only used for development. */
@injectable()
export class MemoryRepository implements IRoomRepository {
  private current?: Room;
  async read() {
    return structuredClone(this.current);
  }
  async save(room: Room, prior?: Room) {
    if (
      this.current?.id !== prior?.id ||
      this.current?.version !== prior?.version
    )
      return false;
    this.current = structuredClone(room);
    return true;
  }
}
