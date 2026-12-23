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
const headers = new cf.ResponseHeadersPolicy(stack, "Headers", {
  securityHeadersBehavior: {
    contentSecurityPolicy: {
      contentSecurityPolicy:
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://*.execute-api." +
        stack.region +
        ".amazonaws.com " +
        domain +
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
    CLIENT_ID: client.userPoolClientId,
    TABLE: table.tableName,
  },
});
table.grant(fn, "dynamodb:GetItem", "dynamodb:PutItem");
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
    }),
  ],
});
new CfnOutput(stack, "WebUrl", { value: site });
new CfnOutput(stack, "UserPool", { value: pool.userPoolId });
app.synth();
