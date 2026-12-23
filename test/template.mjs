import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const template = JSON.parse(
  readFileSync("cdk.out/ReadyRoomSandbox.template.json"),
);
const one = (type) => {
  const matches = Object.values(template.Resources).filter(
    (r) => r.Type === type,
  );
  assert.equal(matches.length, 1, type);
  return matches[0].Properties;
};
assert.equal(template.Parameters.HostSubject.Default, "disabled");
assert.equal(
  one("AWS::Cognito::UserPool").AdminCreateUserConfig.AllowAdminCreateUserOnly,
  true,
);
assert.deepEqual(one("AWS::Cognito::UserPoolClient").AllowedOAuthFlows, [
  "code",
]);
assert.equal(one("AWS::Cognito::UserPoolClient").GenerateSecret, false);
assert.equal(one("AWS::ApiGatewayV2::Route").AuthorizationType, "JWT");
assert.deepEqual(one("AWS::ApiGatewayV2::Route").AuthorizationScopes, [
  "openid",
]);
assert.equal(one("AWS::DynamoDB::Table").TimeToLiveSpecification.Enabled, true);
assert.equal(
  one("AWS::S3::Bucket").PublicAccessBlockConfiguration.BlockPublicPolicy,
  true,
);
assert(!JSON.stringify(template).includes("localhost"));
console.log("Sandbox template checks passed.");
