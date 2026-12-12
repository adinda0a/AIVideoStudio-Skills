import type { UniversalSkill, AgentAdapterInfo, AgentConversion } from './types.js';

export interface AgentAdapter {
  info: AgentAdapterInfo;
  convert(skill: UniversalSkill): AgentConversion;
}

export class GenericSkillMdAdapter implements AgentAdapter {
  info: AgentAdapterInfo = {
    id: 'generic-skill-md',
    name: 'Generic SKILL.md',
    verified: true,
    mode: 'generic-fallback',
    description: 'Writes a portable SKILL.md file with YAML frontmatter. Works with any agent that reads Markdown instructions.',
  };

  convert(skill: UniversalSkill): AgentConversion {
    const frontmatter = {
      id: skill.manifest.id,
      name: skill.manifest.name,
      version: skill.manifest.version,
      description: skill.manifest.description,
      category: skill.manifest.category,
      tags: skill.manifest.tags,
      permissions: skill.manifest.permissions,
      dependencies: skill.manifest.dependencies,
      requiredCapabilities: skill.manifest.requiredCapabilities,
    };
    const yaml = toYaml(frontmatter);
    const content = `---\n${yaml}---\n\n# ${skill.manifest.name}\n\n${skill.instructionsText}\n`;
    return {
      agentId: this.info.id,
      format: 'SKILL.md',
      files: [{ path: 'SKILL.md', content }],
      warnings: ['Generic format: the host agent must support reading SKILL.md instructions.'],
    };
  }
}

export class GenericInstructionFileAdapter implements AgentAdapter {
  info: AgentAdapterInfo = {
    id: 'generic-instruction-file',
    name: 'Generic instruction file',
    verified: true,
    mode: 'generic-fallback',
    description: 'Writes a plain instruction Markdown file for agents without a Skill system.',
  };

  convert(skill: UniversalSkill): AgentConversion {
    const content = `# ${skill.manifest.name} (${skill.manifest.id}@${skill.manifest.version})\n\n${skill.manifest.description}\n\n## Instructions\n\n${skill.instructionsText}\n`;
    return {
      agentId: this.info.id,
      format: 'instructions.md',
      files: [{ path: `${skill.manifest.id}.instructions.md`, content }],
      warnings: ['No native Skill discovery is assumed; the agent must be told to read this file.'],
    };
  }
}

export class AgentCompatibilityLayer {
  private adapters = new Map<string, AgentAdapter>();

  constructor(adapters: AgentAdapter[] = []) {
    const defaults = [new GenericSkillMdAdapter(), new GenericInstructionFileAdapter()];
    for (const adapter of [...defaults, ...adapters]) {
      this.adapters.set(adapter.info.id, adapter);
    }
  }

  listAgents(): AgentAdapterInfo[] {
    return [...this.adapters.values()].map((adapter) => adapter.info);
  }

  getAdapter(id: string): AgentAdapter | undefined {
    return this.adapters.get(id);
  }

  registerAdapter(adapter: AgentAdapter): void {
    this.adapters.set(adapter.info.id, adapter);
  }

  convert(skill: UniversalSkill, agentId: string): AgentConversion {
    const adapter = this.adapters.get(agentId);
    if (!adapter) {
      // Safe fallback.
      const fallback = new GenericInstructionFileAdapter();
      const conversion = fallback.convert(skill);
      return {
        ...conversion,
        warnings: [...conversion.warnings, `Unknown agent "${agentId}"; used generic fallback.`],
      };
    }
    return adapter.convert(skill);
  }

  supports(agentId: string, feature: string): { supported: boolean; verified: boolean; reason: string } {
    const adapter = this.adapters.get(agentId);
    if (!adapter) {
      return { supported: false, verified: false, reason: `No adapter registered for "${agentId}".` };
    }
    // Generic adapters do not claim native feature support.
    const native = adapter.info.mode === 'native';
    return {
      supported: true,
      verified: adapter.info.verified,
      reason: native ? 'Native adapter.' : 'Generic fallback only.',
    };
  }

  fallback(skill: UniversalSkill): AgentConversion {
    return new GenericInstructionFileAdapter().convert(skill);
  }
}

function toYaml(value: unknown, indent = 0): string {
  const spaces = '  '.repeat(indent);
  if (value === null || value === undefined) return 'null\n';
  if (typeof value === 'string') return JSON.stringify(value) + '\n';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value) + '\n';
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]\n';
    return value.map((item) => `${spaces}- ${toYaml(item, indent + 1).trimStart()}`).join('') + '\n';
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return '{}\n';
    return entries
      .map(([key, val]) => {
        if (val !== null && typeof val === 'object') {
          return `${spaces}${key}:\n${toYaml(val, indent + 1)}`;
        }
        return `${spaces}${key}: ${toYaml(val, indent + 1).trim()}`;
      })
      .join('\n') + '\n';
  }
  return String(value) + '\n';
}
