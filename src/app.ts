import { GuestDirectory, type IGuestDirectory } from "./guest-directory.js";
import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import "reflect-metadata";
import { Container } from "inversify";
import { ROOM_TOKENS as T, type Config } from "./types.js";
import { RoomService, type IRoomService } from "./room-service.js";
import { RoomHandler, type IRoomHandler } from "./room-handler.js";
import { RoomRepository, type IRoomRepository } from "./room-repository.js";
export function build(
  config: Config,
  backend: string | IRoomRepository,
  directory?: IGuestDirectory,
) {
  const c = new Container();
  c.bind<Config>(T.config).toConstantValue(config);
  if (typeof backend === "string") {
    c.bind<string>(T.table).toConstantValue(backend);
    c.bind<IRoomRepository>(T.store).to(RoomRepository).inSingletonScope();
  } else c.bind<IRoomRepository>(T.store).toConstantValue(backend);
  if (directory)
    c.bind<IGuestDirectory>(T.directory).toConstantValue(directory);
  else if (config.pool) {
    c.bind<string>(T.pool).toConstantValue(config.pool);
    c.bind(T.cognito).toConstantValue(
      new CognitoIdentityProviderClient({ maxAttempts: 1 }),
    );
    c.bind<IGuestDirectory>(T.directory).to(GuestDirectory).inSingletonScope();
  }
  c.bind<IRoomService>(T.service).to(RoomService);
  c.bind<IRoomHandler>(T.handler).to(RoomHandler);
  return c.get<IRoomHandler>(T.handler);
}
