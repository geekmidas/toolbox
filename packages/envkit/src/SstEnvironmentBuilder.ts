import {
	EnvironmentBuilder,
	type EnvironmentBuilderOptions,
	type EnvironmentResolver,
	type EnvRecord,
	type InputValue,
	type Resolvers,
} from './EnvironmentBuilder';

/**
 * Enumeration of supported SST (Serverless Stack Toolkit) resource types.
 * Used to identify and process different AWS and SST resources.
 */
export enum ResourceType {
	// Legacy format (dot notation)
	ApiGatewayV2 = 'sst.aws.ApiGatewayV2',
	Postgres = 'sst.aws.Postgres',
	Function = 'sst.aws.Function',
	ObjectStorage = 'sst.aws.Bucket',
	Vpc = 'sst.aws.Vpc',
	Secret = 'sst.sst.Secret',
	Dynamo = 'sst.aws.Dynamo',
	Queue = 'sst.aws.Queue',

	// Modern format (colon notation)
	SSTSecret = 'sst:sst:Secret',
	SSTFunction = 'sst:sst:Function',
	SSTApiGatewayV2 = 'sst:aws:ApiGatewayV2',
	SSTPostgres = 'sst:aws:Postgres',
	SSTObjectStorage = 'sst:aws:Bucket',
	SnsTopic = 'sst:aws:SnsTopic',
	SSTDynamo = 'sst:aws:Dynamo',
	SSTQueue = 'sst:aws:Queue',
	// A distribution, twice over: a file server and a static site are the same
	// infrastructure with different contents behind it, and they are separate
	// entries because what they provide is read under different ids, not
	// because SST builds them differently.
	FileServer = 'sst:aws:Router',
	StaticSite = 'sst:aws:StaticSite',
	// Neither is an SST component: mail is an IAM chain and a composed URL, and
	// a cache is whatever the selected backend turned out to be.
	Email = 'gkm:aws:Email',
	Cache = 'gkm:aws:Cache',
	// Somebody else's API: an address and the credentials it was issued.
	ExternalApi = 'gkm:aws:ExternalApi',
	// A third party's credentials: stored as an SST secret, read under its own
	// key rather than the secret's bare name.
	Credential = 'gkm:aws:Credential',
	// A KMS key and its HMAC key, handed over as one `kms://` URL.
	Encryption = 'gkm:aws:Encryption',
	// An API Gateway WebSocket API and the table its connections are kept in:
	// where a client opens it, who may, and the `apigateway://` string its
	// publisher sends through.
	WebSocketApi = 'gkm:aws:WebSocketApi',
	// Mail received: where its raw messages are read, and the domain it is
	// addressed to — both made by the inbox's provider, not by SST.
	Inbox = 'gkm:aws:Inbox',
	// A construct of a package's own kind: the keys it provides, as its
	// provider set them, by their own names.
	Custom = 'gkm:aws:Custom',
}

/**
 * AWS API Gateway V2 resource type.
 * Represents an HTTP/WebSocket API.
 */
export type ApiGatewayV2 = {
	type: ResourceType.ApiGatewayV2 | ResourceType.SSTApiGatewayV2;
	url: string;
};

/**
 * PostgreSQL database resource type.
 * Contains all connection details needed to connect to the database.
 */
export type Postgres = {
	type: ResourceType.Postgres | ResourceType.SSTPostgres;
	database: string;
	host: string;
	password: string;
	port: number;
	username: string;
};

/**
 * AWS Lambda Function resource type.
 */
export type Function = {
	type: ResourceType.Function | ResourceType.SSTFunction;
	name: string;
};

/**
 * AWS S3 Bucket resource type.
 */
export type Bucket = {
	type: ResourceType.ObjectStorage | ResourceType.SSTObjectStorage;
	name: string;
	/**
	 * Supplied by `@geekmidas/cloud`'s ObjectStorage, which widens SST's link to
	 * carry them — a bucket may not be in the reader's region, and the URL is
	 * composed where the resource's shape is known.
	 */
	region?: string;
	/** `s3://<bucket>?region=…`: what the construct's client connects with. */
	connectionString?: string;
};

/**
 * AWS VPC (Virtual Private Cloud) resource type.
 */
export type Vpc = {
	type: ResourceType.Vpc;
	bastion: string;
};

/**
 * Secret resource type for storing sensitive values.
 */
export type Secret = {
	type: ResourceType.Secret | ResourceType.SSTSecret;
	value: string;
};

/**
 * AWS SNS Topic resource type.
 */
export type SnsTopic = {
	type: ResourceType.SnsTopic;
	arn: string;
};

/**
 * AWS SQS Queue resource type.
 */
export type Queue = {
	type: ResourceType.Queue | ResourceType.SSTQueue;
	url: string;
	arn: string;
};

/**
 * AWS DynamoDB Table resource type.
 */
export type Dynamo = {
	type: ResourceType.Dynamo | ResourceType.SSTDynamo;
	name: string;
};

/**
 * Union type of all supported SST resource types.
 */
export type SstResource =
	| ApiGatewayV2
	| Postgres
	| Function
	| Bucket
	| Vpc
	| Secret
	| SnsTopic
	| Queue
	| Dynamo;

// Value types without the `type` key (for resolver parameters)
type SecretValue = Omit<Secret, 'type'>;
type ExternalApiValue = { url: string; credentials: string };
type CredentialValue = { credentials: string };
type EncryptionValue = { url: string };
type InboxValue = { url: string; domain: string };
type WebSocketApiValue = {
	url: string;
	trustedOrigins: string;
	publisherConnectionString: string;
};
type PostgresValue = Omit<Postgres, 'type'>;
type BucketValue = Omit<Bucket, 'type'>;
type SnsTopicValue = Omit<SnsTopic, 'type'>;
type QueueValue = Omit<Queue, 'type'>;
type DynamoValue = Omit<Dynamo, 'type'>;

/**
 * Function type for processing a specific resource type into environment variables.
 *
 * @template K - The specific resource type (without `type` key)
 * @param name - The resource name
 * @param value - The resource value (without `type` key)
 * @returns Object mapping environment variable names to values
 */
export type ResourceProcessor<K> = (name: string, value: K) => EnvRecord;

// SST Resource Resolvers (receive values without `type` key)

const secretResolver = (name: string, value: SecretValue) => ({
	[name]: value.value,
});

const postgresResolver = (key: string, value: PostgresValue) => ({
	[`${key}Name`]: value.database,
	[`${key}Host`]: value.host,
	[`${key}Password`]: value.password,
	[`${key}Port`]: value.port,
	[`${key}Username`]: value.username,
	[`${key}Url`]: `postgresql://${encodeURIComponent(value.username)}:${encodeURIComponent(value.password)}@${value.host}:${value.port}/${value.database}`,
});

const bucketResolver = (name: string, value: BucketValue) => ({
	[`${name}Name`]: value.name,
	// The connection string a construct reads. Composed by the component,
	// which knows its own shape; this only renames it into env case. Always
	// emitted, even when absent, so `resolveEnvKeys` can derive the key from
	// the link's type alone — a bucket linked without our component yields an
	// empty one.
	[`${name}ConnectionString`]: value.connectionString ?? '',
});

const topicResolver = (name: string, value: SnsTopicValue) => ({
	[`${name}Arn`]: value.arn,
	// A publisher connection string for `@geekmidas/events` (SNS); region is
	// resolved from the ARN / AWS_REGION at runtime.
	[`${name}PublisherConnectionString`]: `sns://?topicArn=${encodeURIComponent(value.arn)}`,
});

const queueResolver = (name: string, value: QueueValue) => ({
	[`${name}Url`]: value.url,
	[`${name}Arn`]: value.arn,
	// A publisher connection string for `@geekmidas/events` (SQS); region is
	// resolved from the URL / AWS_REGION at runtime.
	[`${name}PublisherConnectionString`]: `sqs://?queueUrl=${encodeURIComponent(value.url)}`,
});

const dynamoResolver = (name: string, value: DynamoValue) => ({
	[`${name}Name`]: value.name,
});

const externalApiResolver = (name: string, value: ExternalApiValue) => ({
	[`${name}Url`]: value.url,
	[`${name}Credentials`]: value.credentials,
});

const credentialResolver = (name: string, value: CredentialValue) => ({
	[`${name}Credentials`]: value.credentials,
});

const encryptionResolver = (name: string, value: EncryptionValue) => ({
	[`${name}Url`]: value.url,
});

const inboxResolver = (name: string, value: InboxValue) => ({
	[`${name}Url`]: value.url,
	[`${name}Domain`]: value.domain,
});

const webSocketApiResolver = (name: string, value: WebSocketApiValue) => ({
	[`${name}Url`]: value.url,
	[`${name}TrustedOrigins`]: value.trustedOrigins,
	[`${name}PublisherConnectionString`]: value.publisherConnectionString,
});

/** Each value under the key it is named by: the construct chose them. */
const customResolver = (_name: string, value: Record<string, string>) => ({
	...value,
});

const noopResolver = () => ({});

/**
 * Pre-configured resolvers for all SST resource types.
 */
export const sstResolvers: Resolvers = {
	// Legacy format
	[ResourceType.ApiGatewayV2]: noopResolver,
	[ResourceType.Function]: noopResolver,
	[ResourceType.Vpc]: noopResolver,
	[ResourceType.Secret]: secretResolver,
	[ResourceType.Postgres]: postgresResolver,
	[ResourceType.ObjectStorage]: bucketResolver,
	[ResourceType.Dynamo]: dynamoResolver,
	[ResourceType.Queue]: queueResolver,

	// Modern format
	[ResourceType.SSTSecret]: secretResolver,
	[ResourceType.SSTObjectStorage]: bucketResolver,
	[ResourceType.SSTFunction]: noopResolver,
	[ResourceType.SSTPostgres]: postgresResolver,
	[ResourceType.SSTApiGatewayV2]: noopResolver,
	[ResourceType.SnsTopic]: topicResolver,
	[ResourceType.SSTDynamo]: dynamoResolver,
	[ResourceType.SSTQueue]: queueResolver,
	[ResourceType.ExternalApi]: externalApiResolver,
	[ResourceType.Credential]: credentialResolver,
	[ResourceType.Encryption]: encryptionResolver,
	[ResourceType.Inbox]: inboxResolver,
	[ResourceType.Custom]: customResolver,
	[ResourceType.WebSocketApi]: webSocketApiResolver,
};

/**
 * All known SST resource type strings.
 */
type SstResourceTypeString = `${ResourceType}`;

/**
 * Extracts the `type` string value from an input value.
 */
type ExtractType<T> = T extends { type: infer U extends string } ? U : never;

/**
 * Removes the `type` key from an object type.
 */
type OmitType<T> = T extends { type: string } ? Omit<T, 'type'> : never;

/**
 * Extracts all unique `type` values from a record (excluding plain strings).
 */
type AllTypeValues<TRecord extends Record<string, InputValue>> = {
	[K in keyof TRecord]: ExtractType<TRecord[K]>;
}[keyof TRecord];

/**
 * Extracts only the custom (non-SST) type values from a record.
 */
type CustomTypeValues<TRecord extends Record<string, InputValue>> = Exclude<
	AllTypeValues<TRecord>,
	SstResourceTypeString
>;

/**
 * For a given type value, finds the corresponding value type (without `type` key).
 */
type ValueForType<
	TRecord extends Record<string, InputValue>,
	TType extends string,
> = {
	[K in keyof TRecord]: TRecord[K] extends { type: TType }
		? OmitType<TRecord[K]>
		: never;
}[keyof TRecord];

/**
 * Generates typed resolvers for custom (non-SST) types in the input record.
 */
type CustomResolvers<TRecord extends Record<string, InputValue>> =
	CustomTypeValues<TRecord> extends never
		? Resolvers | undefined
		: {
				[TType in CustomTypeValues<TRecord>]: EnvironmentResolver<
					ValueForType<TRecord, TType>
				>;
			};

/**
 * SST-specific environment builder with built-in resolvers for all known
 * SST resource types.
 *
 * Wraps the generic EnvironmentBuilder with pre-configured SST resolvers.
 *
 * @template TRecord - The input record type for type inference
 *
 * @example
 * ```typescript
 * const env = new SstEnvironmentBuilder({
 *   database: { type: 'sst:aws:Postgres', host: '...', ... },
 *   apiKey: { type: 'sst:sst:Secret', value: 'secret' },
 *   appName: 'my-app',
 * }).build();
 *
 * // With custom resolvers (typed based on input)
 * const env = new SstEnvironmentBuilder(
 *   {
 *     database: postgresResource,
 *     custom: { type: 'my-custom' as const, data: 'foo' },
 *   },
 *   {
 *     // TypeScript requires 'my-custom' resolver with typed value
 *     'my-custom': (key, value) => ({ [`${key}Data`]: value.data }),
 *   }
 * ).build();
 * ```
 */
export class SstEnvironmentBuilder<
	TRecord extends Record<string, SstResource | InputValue | string>,
> {
	private readonly builder: EnvironmentBuilder<
		Record<string, InputValue>,
		Resolvers
	>;

	/**
	 * Create a new SST environment builder.
	 *
	 * @param record - Object containing SST resources, custom resources, and/or string values
	 * @param additionalResolvers - Optional custom resolvers (typed based on custom types in record)
	 * @param options - Optional configuration options
	 */
	constructor(
		record: TRecord,
		additionalResolvers?: CustomResolvers<TRecord>,
		options?: EnvironmentBuilderOptions,
	) {
		// Merge resolvers with custom ones taking precedence
		const mergedResolvers: Resolvers = additionalResolvers
			? { ...sstResolvers, ...additionalResolvers }
			: sstResolvers;

		this.builder = new EnvironmentBuilder(
			record as Record<string, InputValue>,
			mergedResolvers,
			options,
		);
	}

	/**
	 * Build environment variables from the input record.
	 *
	 * @returns A record of environment variables
	 */
	build(): EnvRecord {
		return this.builder.build();
	}
}

export type {
	EnvironmentBuilderOptions,
	EnvRecord,
	EnvValue,
} from './EnvironmentBuilder';
// Re-export useful types
export { environmentCase } from './EnvironmentBuilder';
