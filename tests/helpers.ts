import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AIVideoStudioSkills } from '../src/manager.js';
import { createClip, createProject, type Project } from '../src/timeline/model.js';
import type { AiCapability, AiProvider, AiProviderInfo, AiRequest, AiResponse } from '../src/ai/provider.js';
import type { AiProviderRegistry } from '../src/ai/provider.js';
import type { Permission, Skill } from '../src/core/types.js';

export interface TestHarness {
  manager: AIVideoStudioSkills;
  dir: string;
  cleanup(): Promise<void>;
}

export async function makeManager(options: {
  project?: Project;
  grants?: Permission[];
  aiRegistry?: AiProviderRegistry;
} = {}): Promise<TestHarness> {
  const dir = await mkdtemp(join(tmpdir(), 'aivs-test-'));
  const manager = await AIVideoStudioSkills.create({
    project: options.project ?? singleClipProject(),
    baseDir: dir,
    journalPath: join(dir, 'journal.jsonl'),
    ...(options.grants ? { grants: options.grants } : {}),
    ...(options.aiRegistry ? { aiRegistry: options.aiRegistry } : {}),
  });
  return {
    manager,
    dir,
    cleanup: async () => {
      await rm(dir, { recursive: true, force: true });
    },
  };
}

export function singleClipProject(): Project {
  const project = createProject('Test project');
  project.assets = [
    { id: 'asset-a', uri: 'content://media/1', kind: 'video', duration: 12, width: 1920, height: 1080, hasAudio: true, label: 'A' },
    { id: 'asset-music', uri: 'content://media/2', kind: 'audio', duration: 30, hasAudio: true, label: 'Music' },
  ];
  project.tracks[0]!.clips = [createClip('asset-a', 0, 8, 'Clip A')];
  const audio = project.tracks.find((track) => track.kind === 'audio');
  if (audio) audio.clips = [createClip('asset-music', 0, 8, 'Music')];
  return project;
}

export function twoClipProject(): Project {
  const project = singleClipProject();
  project.assets.push({ id: 'asset-b', uri: 'content://media/3', kind: 'video', duration: 10, hasAudio: true, label: 'B' });
  project.tracks[0]!.clips.push(createClip('asset-b', 8, 4, 'Clip B'));
  return project;
}

export function videoClip(project: Project) {
  const clip = project.tracks[0]?.clips[0];
  if (!clip) throw new Error('Test project has no video clip');
  return clip;
}

export class FakeProvider implements AiProvider {
  readonly info: AiProviderInfo;
  readonly calls: AiRequest[] = [];
  private readonly handler: (request: AiRequest) => Record<string, unknown>;

  constructor(capabilities: AiCapability[], handler: (request: AiRequest) => Record<string, unknown>) {
    this.info = { id: 'fake-provider', name: 'Fake test provider', capabilities, configured: true, models: ['test'] };
    this.handler = handler;
  }

  async run(request: AiRequest): Promise<AiResponse> {
    this.calls.push(request);
    return { providerId: this.info.id, capability: request.capability, output: this.handler(request) };
  }
}

export function registerSkill(manager: AIVideoStudioSkills, skill: Skill): void {
  manager.registry.register(skill);
  manager.dependencies.register(skill.manifest);
}
