/**
 * Universal Skill System types.
 *
 * These types describe a portable Skill package that can be read by many AI
 * coding agents. They do not depend on AIVideoStudio runtime types.
 */

export const UNIVERSAL_SKILLS_VERSION = '1.0.0';

export type UniversalSkillCategory = string;

export interface UniversalCompatibility {
  /** Required version of the Universal Skills system. */
  universalSkills?: string;
  /** Agent identifiers that were verified against this Skill. */
  agents?: string[];
  /** Node.js version range, for example ">=20". */
  node?: string;
  /** Operating systems where the Skill is known to work. */
  os?: string[];
}

export interface UniversalSkillInput {
  requires?: string[];
  description: string;
  schema?: unknown;
}

export interface UniversalSkillOutput {
  describes: string;
  fields: string[];
}

export interface UniversalSkillDependencies {
  skills?: string[];
  capabilities?: string[];
  packages?: string[];
}

export interface UniversalSkillExample {
  title?: string;
  utterance?: string;
  input?: unknown;
  params?: Record<string, unknown>;
  output?: unknown;
}

export interface UniversalSkillRuntime {
  type: 'none' | 'node' | 'python' | 'shell' | 'custom';
  entry?: string;
  command?: string;
  /** Whether the runtime has been verified in this environment. */
  verified?: boolean;
}

export interface UniversalSkillIntegrity {
  sha256?: string;
  files?: Record<string, string>;
}

export interface UniversalSkillManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  purpose?: string;
  category?: UniversalSkillCategory;
  tags?: string[];
  author?: string;
  license?: string;
  compatibility?: UniversalCompatibility;
  /** AI-facing instructions. May be inline text or a path inside the package. */
  instructions: string | { path: string };
  input?: UniversalSkillInput;
  output?: UniversalSkillOutput;
  dependencies?: UniversalSkillDependencies;
  requiredCapabilities?: string[];
  permissions?: string[];
  examples?: UniversalSkillExample[];
  documentation?: string | { path: string };
  runtime?: UniversalSkillRuntime;
  /** Relative file paths included in the package. */
  files?: string[];
  integrity?: UniversalSkillIntegrity;
}

export interface UniversalSkill {
  manifest: UniversalSkillManifest;
  /** Absolute or relative root directory of the package. */
  rootDir: string;
  /** Resolved instruction text. */
  instructionsText: string;
  /** Resolved documentation text, when available. */
  documentationText?: string;
  /** Relative files that were read and verified. */
  loadedFiles: string[];
  /** SHA-256 of the manifest file content when known. */
  sourceHash?: string;
  /** Where the Skill was loaded from. */
  source: string;
}

export interface ValidationIssue {
  path: string;
  message: string;
  severity?: 'error' | 'warning';
}

export interface LoadReport {
  source: string;
  loaded: UniversalSkillManifest[];
  rejected: Array<{ reason: string; skillId?: string; path?: string }>;
}

export interface InstallFilePlan {
  source: string;
  destination: string;
  action: 'create' | 'update' | 'skip' | 'conflict';
  hash?: string;
}

export interface InstallPlan {
  skillId: string;
  version: string;
  method: 'copy' | 'link' | 'package' | 'workspace-local';
  targetWorkspace: string;
  destination: string;
  files: InstallFilePlan[];
  conflicts: string[];
  approvedRequired: boolean;
  previewOnly: boolean;
}

export interface InstallResult {
  skillId: string;
  version: string;
  method: InstallPlan['method'];
  destination: string;
  installedFiles: string[];
  backupPath?: string;
  rolledBack: boolean;
}

export interface InstalledSkillRecord {
  id: string;
  version: string;
  destination: string;
  method: InstallPlan['method'];
  installedAt: string;
  files: string[];
  integrity?: UniversalSkillIntegrity;
}

export interface AgentAdapterInfo {
  id: string;
  name: string;
  verified: boolean;
  mode: 'native' | 'generic-fallback';
  description: string;
}

export interface AgentConversion {
  agentId: string;
  format: string;
  files: Array<{ path: string; content: string }>;
  warnings: string[];
}

export interface UniversalDependencyResolution {
  order: string[];
  missingSkills: string[];
  missingCapabilities: string[];
  missingPackages: string[];
  cycles: string[][];
}

export interface UniversalPermissionCheck {
  ok: boolean;
  missing: string[];
}

export type UniversalHostCapabilities = string[];
