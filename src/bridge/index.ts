export type {
  AdapterAuthScheme,
  AdapterCall,
  AdapterCapabilities,
  AdapterConfigStatus,
  AdapterContext,
  AdapterLimits,
  AdapterManifest,
  AdapterTransport,
  BridgeAdapter,
  BridgeExecution,
  BridgeExecutionVerification,
  BridgeFeature,
  CameraIntent,
  CapabilityGap,
  ExportTarget,
  HostResponse,
  JobPollingSpec,
  MediaOutputKind,
  ProviderState,
  ProviderStatusReport,
  AdapterPricing,
  NormalizedMedia,
  UniversalCommand,
  UniversalCommandKind,
  UniversalResult,
  VoiceIntent,
} from './types.js';
export { UNIVERSAL_COMMAND_KINDS, COMMAND_REQUIRES } from './types.js';
export {
  EXPECTED_OUTPUT,
  HOST_COMMANDS,
  bestAdapter,
  explainCapabilityGap,
  featureGaps,
  limitIssues,
  rankAdapters,
  supportedCommands,
  supportsCommand,
  validateCommand,
} from './capabilities.js';
export { AuthResolver, isSecretName, redactHeaders } from './auth.js';
export { BridgeError, isBridgeError, isRetryable, mapHttpStatus } from './errors.js';
export { codeOf, runWithTimeout, withRetry } from './retry.js';
export {
  DEFAULT_JOB_PATHS,
  DEFAULT_URI_PATHS,
  neutralBody,
  normalizeResponse,
  readFirst,
  readPath,
  translateBody,
} from './translator.js';
export { AdapterRegistry, AdapterLoader, adapterStatus, validateAdapterManifest } from './registry.js';
export type { AdapterCatalog, AdapterDescriptor, AdapterLoadReport } from './registry.js';
export { AdapterManager, verifyResult } from './manager.js';
export type { AdapterManagerOptions, BridgeExecuteOptions } from './manager.js';
export { HttpBridgeAdapter } from './adapters/http.js';
export type { HttpAdapterConfig } from './adapters/http.js';
export { HostBridgeAdapter } from './adapters/host.js';
export type { HostCapabilities, HostHandler } from './adapters/host.js';
export { BRIDGE_PRESETS } from './adapters/presets.js';
export { REAL_PROVIDER_PRESETS, PROVIDER_ENV_VARS } from './providers.js';
