import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FakeProvider } from './helpers.js';
import type { AiProvider } from '../src/ai/provider.js';

/** Speech-to-text + translation provider used by subtitle tests. */
export function fakeSubtitleProvider(): AiProvider {
  return new FakeProvider(['translation', 'speech-to-text'], (request) => {
    if (request.capability === 'translation') {
      const cues = (request.payload.cues ?? []) as Array<{ id: string; text: string }>;
      return {
        translations: Object.fromEntries(cues.map((cue) => [cue.id, `EN: ${cue.text}`])),
      };
    }
    return {
      segments: [
        { start: 0, end: 1.5, text: 'Halo' },
        { start: 1.6, end: 3, text: 'Ini hasil transkripsi' },
      ],
    };
  });
}

/** Write a valid external skill module and return its path. */
export async function writeExternalSkill(dir: string): Promise<string> {
  const path = join(dir, 'custom-skill.mjs');
  const manifest = {
    id: 'custom.hello',
    name: 'Custom hello',
    version: '1.0.0',
    description: 'A small external skill that reports a greeting.',
    category: 'system',
    parameters: {},
    input: { requires: ['project'], description: 'An open project.' },
    output: { describes: 'A greeting.', fields: ['message'] },
    dependencies: {},
    permissions: ['project:read'],
    examples: [{ utterance: 'custom hello', params: {} }],
    instructions: 'External example skill used in tests.',
  };
  await writeFile(
    path,
    `export const skills = [{
      manifest: ${JSON.stringify(manifest)},
      execute: async () => ({ summary: 'hello from an external skill', data: { message: 'hello' } })
    }];\n`,
    'utf8',
  );
  return path;
}
