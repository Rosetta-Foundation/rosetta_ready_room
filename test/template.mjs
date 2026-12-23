import { readFileSync, readdirSync } from "node:fs";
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
assert.equal(one("AWS::ApiGatewayV2::Route").RouteKey, "POST /room");
assert.deepEqual(readdirSync("dist/site").sort(), [
  "client.js",
  "index.html",
  "room.css",
]);
assert.deepEqual(readdirSync("dist/api").sort(), ["index.js", "package.json"]);
for (const asset of ["dist/site/client.js", "dist/api/index.js"]) {
  const content = readFileSync(asset, "utf8");
  for (const marker of [
    "/read-selection",
    "x-selection",
    "StdioServerTransport",
    "scripts/mcp.mjs",
    "outside-left",
    "private-draft",
  ])
    assert(
      !content.includes(marker),
      asset + " must exclude local connectors and test data",
    );
}
console.log("Sandbox template and artifact checks passed.");
