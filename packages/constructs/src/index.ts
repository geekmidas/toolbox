// Core construct types

// Re-export from services for convenience
export type { Service, ServiceRecord } from '@geekmidas/services';
export {
	Construct,
	ConstructType,
	isRunnableConstruct,
	snifferContext,
	sniffService,
} from './Construct';
// What a construct is, and how to write one
export {
	CONSTRUCT,
	type Construct as ConstructContract,
	type Consumable,
	type Declarable,
	isConstruct,
	isConsumable,
	markConstruct,
} from './construct-interface';
export {
	type ConstructClass,
	type ConstructDefinition,
	ConstructOptionsInvalid,
	CustomDeclarationInvalid,
	CustomKindInvalid,
	type DefinedConstruct,
	defineConstruct,
} from './define-construct';
// Telemetry interface
export type {
	Telemetry,
	TelemetryContext,
	TelemetryRequest,
	TelemetryResponse,
} from './endpoints/lambdaTelemetry';
export type {
	EmailProvider,
	GoogleMapsOptions,
	GooglePlayOptions,
	InboxProvider,
	MapsProvider,
	MobileProvider,
	ObjectsProvider,
	ProviderChoice,
	ProviderContext,
	ProviderDescriptor,
	ProviderOption,
	ProviderStage,
	S3Options,
	SesEmailOptions,
	SesInboxOptions,
} from './provider';
export { providerOption } from './provider-option';
export { Secret } from './secret';
export { onShutdown, runShutdownHooks } from './shutdown';
// Stage names, typed from the declared stages by `.gkm/stages.d.ts`
export type {
	AnyStage,
	DeployedStage,
	LocalStage,
	SeedContext,
	Stages,
	TestStage,
} from './stages';
// Types
export type {
	HttpMethod,
	LowerHttpMethod,
	RemoveUndefined,
} from './types';
