/**
 * Generate docs/skill-catalog.md from the registry.
 * Run with: npm run build && npm run docs:skills
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createBuiltinRegistry } from '../src/skills/index.js';

async function main(): Promise<void> {
  const registry = createBuiltinRegistry();
  const manifests = registry.all().map((skill) => skill.manifest);
  const categories = [...new Set(manifests.map((manifest) => manifest.category))].sort();

  const lines: string[] = [
    '# Katalog Skill',
    '',
    'Dokumen ini dibuat otomatis dari registry dengan `npm run docs:skills`.',
    `Total: **${manifests.length} skill** dalam ${categories.length} kategori.`,
    '',
    '## Ringkasan',
    '',
    '| Skill | Versi | Kategori | Deskripsi |',
    '| --- | --- | --- | --- |',
    ...manifests.map(
      (manifest) => `| \`${manifest.id}\` | ${manifest.version} | ${manifest.category} | ${manifest.description} |`,
    ),
    '',
  ];

  for (const category of categories) {
    lines.push(`## Kategori: ${category}`, '');
    for (const manifest of manifests.filter((item) => item.category === category)) {
      lines.push(`### \`${manifest.id}\` (${manifest.version})`, '', manifest.description, '');
      lines.push(`- **Izin:** ${manifest.permissions.join(', ')}`);
      lines.push(
        `- **Dependensi:** ${
          [...(manifest.dependencies.skills ?? []), ...(manifest.dependencies.capabilities ?? [])].join(', ') || 'tidak ada'
        }`,
      );
      lines.push(`- **Butuh input:** ${manifest.input.requires.join(', ')}`);
      lines.push(`- **Output:** ${manifest.output.fields.join(', ')}`);
      if (manifest.requiresApproval) lines.push('- **Butuh persetujuan pengguna:** ya');
      lines.push('', '| Parameter | Tipe | Wajib | Default | Keterangan |', '| --- | --- | --- | --- | --- |');
      for (const [name, spec] of Object.entries(manifest.parameters)) {
        lines.push(
          `| \`${name}\` | ${spec.type}${spec.values ? ` (${spec.values.join(' / ')})` : ''} | ${
            spec.required ? 'ya' : 'tidak'
          } | ${spec.default !== undefined ? JSON.stringify(spec.default) : '-'} | ${spec.description} |`,
        );
      }
      lines.push('', '**Contoh perintah:**');
      for (const example of manifest.examples) {
        lines.push(`- "${example.utterance}"`);
      }
      lines.push('', '**Petunjuk:**', '', manifest.instructions, '');
    }
  }

  const target = resolve('docs/skill-catalog.md');
  await mkdir(resolve('docs'), { recursive: true });
  await writeFile(target, lines.join('\n'), 'utf8');
  console.log(`Wrote ${target} (${manifests.length} skills)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
