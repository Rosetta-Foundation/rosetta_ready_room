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
const routes = Object.values(template.Resources)
  .filter((r) => r.Type === "AWS::ApiGatewayV2::Route")
  .map((r) => r.Properties);
assert.deepEqual(routes.map((r) => r.RouteKey).sort(), [
  "$connect",
  "POST /room",
]);
const roomRoute = routes.find((r) => r.RouteKey === "POST /room");
assert.equal(roomRoute.AuthorizationType, "JWT");
assert.deepEqual(roomRoute.AuthorizationScopes, ["openid"]);
assert.equal(one("AWS::DynamoDB::Table").TimeToLiveSpecification.Enabled, true);
assert.equal(
  one("AWS::S3::Bucket").PublicAccessBlockConfiguration.BlockPublicPolicy,
  true,
);
assert(!JSON.stringify(template).includes("localhost"));
assert(template.Resources.Updates.Properties.ProtocolType === "WEBSOCKET");
assert.deepEqual(readdirSync("dist/site").sort(), [
  "addi.png",
  "client.js",
  "index.html",
  "robots.txt",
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
const poolEntry = Object.entries(template.Resources).find(
  ([, r]) => r.Type === "AWS::Cognito::UserPool",
);
const email = JSON.stringify(
  poolEntry[1].Properties.AdminCreateUserConfig.InviteMessageTemplate,
);
assert(
  email.includes("{username}") &&
    email.includes("DomainName") &&
    !email.includes("{####}"),
);
const directoryStatements = Object.values(template.Resources)
  .filter((r) => r.Type === "AWS::IAM::Policy")
  .flatMap((r) => r.Properties.PolicyDocument.Statement)
  .filter((r) => JSON.stringify(r.Action).includes("cognito-idp"));
assert.equal(directoryStatements.length, 1);
assert.deepEqual(directoryStatements[0].Action.sort(), [
  "cognito-idp:AdminCreateUser",
  "cognito-idp:AdminGetUser",
]);
assert.deepEqual(directoryStatements[0].Resource, {
  "Fn::GetAtt": [poolEntry[0], "Arn"],
});
const headers = JSON.stringify(one("AWS::CloudFront::ResponseHeadersPolicy"));
assert(headers.includes("LoginPrefix"));
assert(headers.includes("img-src 'self';"));
assert.deepEqual(
  readFileSync("dist/site/addi.png"),
  readFileSync("public/addi.png"),
);
assert(
  !headers.includes(
    Object.keys(template.Resources).find(
      (k) => template.Resources[k].Type === "AWS::Cognito::UserPoolDomain",
    ),
  ),
);

const policy = "noindex, nofollow, noarchive, nosnippet, noimageindex";
assert.deepEqual(
  readFileSync("dist/site/robots.txt", "utf8").trim().split(/\r?\n/),
  ["User-agent: *", "Disallow: /"],
);
const head = readFileSync("dist/site/index.html", "utf8").split("</head>")[0];
assert.equal(
  head.match(/<meta\s+name="robots"\s+content="([^"]+)"/i)?.[1],
  policy,
);
const custom = one("AWS::CloudFront::ResponseHeadersPolicy")
  .ResponseHeadersPolicyConfig.CustomHeadersConfig.Items;
assert.deepEqual(
  custom.find((item) => item.Header.toLowerCase() === "x-robots-tag"),
  { Header: "X-Robots-Tag", Override: true, Value: policy },
);
assert(
  one("AWS::CloudFront::Distribution").DistributionConfig.DefaultCacheBehavior
    .ResponseHeadersPolicyId,
);
