import {
  App,
  Stack,
  CfnParameter,
  CfnOutput,
  Duration,
  RemovalPolicy,
  Tags,
  aws_s3 as s3,
  aws_s3_deployment as deploy,
  aws_cloudfront as cf,
  aws_cloudfront_origins as origins,
  aws_cognito as auth,
  aws_lambda as lambda,
  aws_iam as iam,
  aws_apigatewayv2 as http,
  aws_apigatewayv2_authorizers as jwt,
  aws_apigatewayv2_integrations as integrations,
  aws_dynamodb as dynamo,
  aws_logs as logs,
} from "aws-cdk-lib";
const app = new App();
const stack = new Stack(app, "ReadyRoomSandbox", {
  description: "Private two-person text pilot",
});
Tags.of(stack).add("Workload", "ReadyRoomSandbox");
const host = new CfnParameter(stack, "HostSubject", {
  type: "String",
  default: "disabled",
  allowedPattern: "disabled|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}",
  description:
    "Provision the pool first. Use the verified host sub from this pool.",
});
const bucket = new s3.Bucket(stack, "Static", {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  encryption: s3.BucketEncryption.S3_MANAGED,
});
const domainPrefix = new CfnParameter(stack, "LoginPrefix", {
  type: "String",
  allowedPattern: "[a-z][a-z0-9-]{4,45}[a-z0-9]",
  description: "Unique prefix for sandbox login",
});
const pool = new auth.UserPool(stack, "Accounts", {
  featurePlan: auth.FeaturePlan.ESSENTIALS,
  selfSignUpEnabled: false,
  signInAliases: { email: true },
  autoVerify: { email: true },
  signInPolicy: { allowedFirstAuthFactors: { password: true, emailOtp: true } },
  accountRecovery: auth.AccountRecovery.EMAIL_ONLY,
});
const login = pool.addDomain("Login", {
  cognitoDomain: { domainPrefix: domainPrefix.valueAsString },
  managedLoginVersion: auth.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
});
const domain = login.baseUrl();
// Invitation email references the distribution. Refer to its login prefix
// parameter here so the distribution doesn't depend on the user pool.
const loginOrigin =
  "https://" +
  domainPrefix.valueAsString +
  ".auth." +
  stack.region +
  ".amazoncognito.com";
const socket = new http.CfnApi(stack, "Updates", {
  name: "ReadyRoomSandbox-updates",
  protocolType: "WEBSOCKET",
  routeSelectionExpression: "$request.body.action",
});
const socketHost =
  socket.ref + ".execute-api." + stack.region + "." + stack.urlSuffix;
const updates = "wss://" + socketHost + "/live";
const headers = new cf.ResponseHeadersPolicy(stack, "Headers", {
  customHeadersBehavior: {
    customHeaders: [
      {
        header: "X-Robots-Tag",
        value: "noindex, nofollow, noarchive, nosnippet, noimageindex",
        override: true,
      },
    ],
  },
  securityHeadersBehavior: {
    contentSecurityPolicy: {
      contentSecurityPolicy:
        "default-src 'none'; img-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https://*.execute-api." +
        stack.region +
        ".amazonaws.com " +
        loginOrigin +
        " wss://" +
        socketHost +
        "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      override: true,
    },
    contentTypeOptions: { override: true },
    frameOptions: { frameOption: cf.HeadersFrameOption.DENY, override: true },
    referrerPolicy: {
      referrerPolicy: cf.HeadersReferrerPolicy.NO_REFERRER,
      override: true,
    },
    strictTransportSecurity: {
      accessControlMaxAge: Duration.days(180),
      override: true,
    },
  },
});
const cdn = new cf.Distribution(stack, "Web", {
  defaultRootObject: "index.html",
  defaultBehavior: {
    origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
    viewerProtocolPolicy: cf.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    cachePolicy: cf.CachePolicy.CACHING_DISABLED,
    responseHeadersPolicy: headers,
  },
});
const site = "https://" + cdn.distributionDomainName;
pool.node.defaultChild.addPropertyOverride(
  "AdminCreateUserConfig.InviteMessageTemplate",
  {
    EmailSubject: "Join a private Rosetta Ready Room",
    EmailMessage:
      '<p>You have been invited to a private Rosetta conversation.</p><p><a href="' +
      site +
      '/">Open Ready Room</a> and sign in as {username} with the email code you request. The room expires two hours after opening.</p><p>Check the invitation with your host. If you did not expect it, ignore this message. Never share a sign-in code.</p>',
  },
);
const client = pool.addClient("Browser", {
  generateSecret: false,
  preventUserExistenceErrors: true,
  accessTokenValidity: Duration.minutes(130),
  oAuth: {
    flows: { authorizationCodeGrant: true },
    scopes: [auth.OAuthScope.OPENID, auth.OAuthScope.EMAIL],
    callbackUrls: [site + "/"],
    logoutUrls: [site + "/"],
  },
});
client.node.defaultChild.addPropertyOverride("ExplicitAuthFlows", [
  "ALLOW_USER_AUTH",
  "ALLOW_REFRESH_TOKEN_AUTH",
]);
new auth.CfnManagedLoginBranding(stack, "Branding", {
  clientId: client.userPoolClientId,
  userPoolId: pool.userPoolId,
  useCognitoProvidedValues: true,
});
const table = new dynamo.Table(stack, "Session", {
  partitionKey: { name: "pk", type: dynamo.AttributeType.STRING },
  billingMode: dynamo.BillingMode.PAY_PER_REQUEST,
  encryption: dynamo.TableEncryption.AWS_MANAGED,
  timeToLiveAttribute: "expires",
  removalPolicy: RemovalPolicy.DESTROY,
});
const fn = new lambda.Function(stack, "Handler", {
  code: lambda.Code.fromAsset("dist/api"),
  handler: "index.handler",
  runtime: lambda.Runtime.NODEJS_22_X,
  timeout: Duration.seconds(8),
  memorySize: 256,
  logGroup: new logs.LogGroup(stack, "Logs", {
    retention: logs.RetentionDays.ONE_WEEK,
    removalPolicy: RemovalPolicy.DESTROY,
  }),
  environment: {
    HOST_SUB: host.valueAsString,
    POOL: pool.userPoolId,
    CLIENT_ID: client.userPoolClientId,
    TABLE: table.tableName,
    SITE: site,
    SOCKET_ID: socket.ref,
    PUSH_URL: "https://" + socketHost + "/live",
  },
});
fn.addToRolePolicy(
  new iam.PolicyStatement({
    actions: ["cognito-idp:AdminGetUser", "cognito-idp:AdminCreateUser"],
    resources: [pool.userPoolArn],
  }),
);
table.grant(fn, "dynamodb:GetItem", "dynamodb:PutItem");
const socketArn =
  "arn:" +
  stack.partition +
  ":execute-api:" +
  stack.region +
  ":" +
  stack.account +
  ":" +
  socket.ref +
  "/live/";
fn.addToRolePolicy(
  new iam.PolicyStatement({
    actions: ["execute-api:ManageConnections"],
    resources: [socketArn + "POST/@connections/*"],
  }),
);
fn.addPermission("Subscribe", {
  principal: new iam.ServicePrincipal("apigateway.amazonaws.com"),
  sourceArn: socketArn + "$connect",
});
const integration = new http.CfnIntegration(stack, "SubscribeIntegration", {
  apiId: socket.ref,
  integrationType: "AWS_PROXY",
  integrationMethod: "POST",
  integrationUri:
    "arn:" +
    stack.partition +
    ":apigateway:" +
    stack.region +
    ":lambda:path/2015-03-31/functions/" +
    fn.functionArn +
    "/invocations",
});
const connectRoute = new http.CfnRoute(stack, "SubscribeRoute", {
  apiId: socket.ref,
  routeKey: "$connect",
  authorizationType: "NONE",
  target: "integrations/" + integration.ref,
});
const stage = new http.CfnStage(stack, "UpdatesLive", {
  apiId: socket.ref,
  stageName: "live",
  autoDeploy: true,
  defaultRouteSettings: { throttlingBurstLimit: 8, throttlingRateLimit: 3 },
});
stage.addDependency(connectRoute);
const api = new http.HttpApi(stack, "Api", {
  corsPreflight: {
    allowOrigins: [site],
    allowMethods: [http.CorsHttpMethod.POST],
    allowHeaders: ["authorization", "content-type"],
  },
});
api.defaultStage.node.defaultChild.addPropertyOverride("DefaultRouteSettings", {
  ThrottlingBurstLimit: 10,
  ThrottlingRateLimit: 5,
});
api.addRoutes({
  path: "/room",
  methods: [http.HttpMethod.POST],
  authorizer: new jwt.HttpJwtAuthorizer("Pool", pool.userPoolProviderUrl, {
    jwtAudience: [client.userPoolClientId],
  }),
  authorizationScopes: ["openid"],
  integration: new integrations.HttpLambdaIntegration("Room", fn),
});
new deploy.BucketDeployment(stack, "Assets", {
  destinationBucket: bucket,
  sources: [
    deploy.Source.asset("dist/site"),
    deploy.Source.jsonData("config.json", {
      clientId: client.userPoolClientId,
      domain,
      api: api.apiEndpoint,
      updates,
    }),
  ],
});
new CfnOutput(stack, "WebUrl", { value: site });
new CfnOutput(stack, "UserPool", { value: pool.userPoolId });
app.synth();
