import { injectable, inject } from "inversify";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
import { ROOM_TOKENS as T, type Room } from "./types.js";
export interface IRoomRepository {
  read(): Promise<Room | undefined>;
  save(room: Room, prior?: Room): Promise<boolean>;
}
/** One short-lived pilot per stack. Conditional writes protect the entire admission and message snapshot. */
@injectable()
export class RoomRepository implements IRoomRepository {
  private readonly db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  constructor(@inject(T.table) private readonly _table: string) {}
  async read() {
    const { Item } = await this.db.send(
      new GetCommand({
        TableName: this._table,
        Key: { pk: "session" },
        ConsistentRead: true,
      }),
    );
    return Item?.data as Room | undefined;
  }
  async save(room: Room, prior?: Room) {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this._table,
          Item: { pk: "session", expires: room.expires, data: room },
          ...(prior
            ? {
                ConditionExpression: "#data.#id = :id AND #data.#v = :v",
                ExpressionAttributeNames: {
                  "#data": "data",
                  "#id": "id",
                  "#v": "version",
                },
                ExpressionAttributeValues: {
                  ":id": prior.id,
                  ":v": prior.version,
                },
              }
            : { ConditionExpression: "attribute_not_exists(pk)" }),
        }),
      );
      return true;
    } catch (e) {
      if (e instanceof Error && e.name === "ConditionalCheckFailedException")
        return false;
      throw e;
    }
  }
}
