/**
 * Built-in skill collection.
 *
 * Register these skills in this order; dependencies are already satisfied
 * inside the collection.
 */

import type { Skill } from '../core/types.js';
import { SkillRegistry } from '../core/registry.js';
import type { SkillLoader, LoadReport } from '../core/loader.js';
import { analysisSkills } from './analysis.js';
import { videoSkills } from './video.js';
import { audioSkills } from './audio.js';
import { subtitleSkills } from './subtitle.js';
import { socialSkills } from './social.js';
import { aiSkills } from './ai.js';
import { bridgeSkills } from './bridge.js';
import { filmSkills } from './film.js';
import { studioSkills } from './studio.js';
import { systemSkills } from './system.js';

export const BUILTIN_SKILLS: Skill[] = [
  ...systemSkills,
  ...analysisSkills,
  ...videoSkills,
  ...audioSkills,
  ...subtitleSkills,
  ...socialSkills,
  ...aiSkills,
  ...bridgeSkills,
  ...filmSkills,
  ...studioSkills,
];

export const BUILTIN_SOURCE = 'builtin:core';

export function registerBuiltinSkills(loader: SkillLoader, skills: Skill[] = BUILTIN_SKILLS): LoadReport {
  return loader.loadStatic({ name: BUILTIN_SOURCE, skills });
}

export function createBuiltinRegistry(): SkillRegistry {
  const registry = new SkillRegistry();
  for (const skill of BUILTIN_SKILLS) registry.register(skill);
  return registry;
}
