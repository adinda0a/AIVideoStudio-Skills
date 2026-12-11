/**
 * Command line client for the Skill engine.
 *
 * Usage:
 *   node dist/src/cli.js "bikin video ini lebih cinematic"
 *   node dist/src/cli.js --list
 *   node dist/src/cli.js --skill video.trim --params '{"edge":"start","amount":1}'
 *   node dist/src/cli.js --project
 */

import { resolve } from 'node:path';
import { AIVideoStudioSkills } from './manager.js';
import { createDemoProject } from './demo.js';
import { outcomeToBody } from './api/protocol.js';
import { summarizeRecord } from './api/protocol.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const workspace = resolve(process.env.AIVS_WORKSPACE ?? '.aivs');
  const manager = await AIVideoStudioSkills.create({
    project: createDemoProject(),
    baseDir: workspace,
    journalPath: resolve(workspace, 'journal.jsonl'),
  });

  if (args.includes('--list')) {
    for (const manifest of manager.listSkills()) {
      console.log(`${manifest.id}@${manifest.version}  ${manifest.description}`);
    }
    console.log(`\n${manager.listSkills().length} skills`);
    return;
  }

  if (args.includes('--versions')) {
    for (const manifest of manager.listSkills()) {
      console.log(`${manifest.id}: ${manager.registry.versions(manifest.id).join(', ')}`);
    }
    return;
  }

  if (args.includes('--project')) {
    console.log(manager.projectJSON());
    return;
  }

  if (args.includes('--journal')) {
    console.log(JSON.stringify(manager.journal.all(), null, 2));
    return;
  }

  const skillIndex = args.indexOf('--skill');
  if (skillIndex !== -1) {
    const skillId = args[skillIndex + 1];
    if (!skillId) {
      console.error('Missing skill id after --skill');
      process.exit(2);
    }
    const paramsIndex = args.indexOf('--params');
    const params = paramsIndex !== -1 ? JSON.parse(args[paramsIndex + 1] ?? '{}') : {};
    const approved = args.includes('--approved');
    const record = await manager.executeSkill(skillId, params, { approved });
    console.log(JSON.stringify(summarizeRecord(record), null, 2));
    process.exit(record.status === 'success' ? 0 : 1);
  }

  const text = args.filter((arg) => !arg.startsWith('--')).join(' ').trim();
  if (text.length === 0) {
    console.error('Usage: node dist/src/cli.js "<command>" | --list | --project | --skill <id> --params <json>');
    process.exit(2);
  }

  const outcome = await manager.handleCommand(text, { approved: args.includes('--approved') });
  console.log(JSON.stringify(outcomeToBody(outcome), null, 2));
  process.exit(outcome.status === 'executed' || outcome.status === 'dry_run' ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
