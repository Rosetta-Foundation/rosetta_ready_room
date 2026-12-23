import { inject, injectable } from "inversify";
import {
  AdminCreateUserCommand,
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
  type AttributeType,
} from "@aws-sdk/client-cognito-identity-provider";
import { ROOM_TOKENS as T } from "./types.js";

export type GuestIdentity = { subject: string; invitation: "email" | "link" };
export interface IGuestDirectory {
  resolve(email: string, notify: boolean): Promise<GuestIdentity>;
}

export function normalizeEmail(input: unknown): string | undefined {
  if (typeof input !== "string" || /[^ -~]/.test(input)) return;
  const value = input.trim();
  const [local, rawDomain, ...extra] = value.split("@");
  if (
    extra.length ||
    !local ||
    !rawDomain ||
    value.length > 254 ||
    local.length > 64
  )
    return;
  if (!/^[A-Za-z0-9_+%-]+(?:\.[A-Za-z0-9_+%-]+)*$/.test(local)) return;
  const domain = rawDomain.toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain))
    return;
  return local + "@" + domain;
}

@injectable()
export class GuestDirectory implements IGuestDirectory {
  constructor(
    @inject(T.pool) private readonly _pool: string,
    @inject(T.cognito) private readonly _cognito: CognitoIdentityProviderClient,
  ) {}
  async resolve(email: string, notify: boolean): Promise<GuestIdentity> {
    const lookup = { UserPoolId: this._pool, Username: email };
    function identity(
      attributes: AttributeType[] | undefined,
      enabled: boolean | undefined,
      status: string | undefined,
      invitation: GuestIdentity["invitation"],
    ): GuestIdentity {
      const value = (key: string) =>
        attributes?.find((a) => a.Name === key)?.Value;
      const subject = value("sub");
      if (
        !subject ||
        !enabled ||
        status !== "CONFIRMED" ||
        value("email")?.toLowerCase() !== email.toLowerCase()
      )
        throw Error("Guest unavailable");
      return { subject, invitation };
    }
    const existing = async () => {
      const result = await this._cognito.send(new AdminGetUserCommand(lookup));
      return identity(
        result.UserAttributes,
        result.Enabled,
        result.UserStatus,
        "link",
      );
    };
    try {
      return await existing();
    } catch (e) {
      if (!(e instanceof Error && e.name === "UserNotFoundException")) throw e;
    }
    try {
      const { User } = await this._cognito.send(
        new AdminCreateUserCommand({
          ...lookup,
          UserAttributes: [{ Name: "email", Value: email }],
          ...(notify
            ? { DesiredDeliveryMediums: ["EMAIL" as const] }
            : { MessageAction: "SUPPRESS" as const }),
        }),
      );
      return identity(
        User?.Attributes,
        User?.Enabled,
        User?.UserStatus,
        notify ? "email" : "link",
      );
    } catch (e) {
      if (e instanceof Error && e.name === "UsernameExistsException")
        return existing();
      throw e;
    }
  }
}
