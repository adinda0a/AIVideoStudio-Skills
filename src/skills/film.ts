/**
 * Film production skills.
 *
 * These skills expose the film engine through the Skill contract. They are
 * stateless: the whole pre-production plan is computed from the idea and
 * returned as data and an artifact. No clip is claimed to exist.
 */

import { SkillError } from '../core/errors.js';
import type { Skill } from '../core/types.js';
import {
  STYLE_IDS,
  buildAnimationPlan,
  buildCinematographyPlan,
  buildStoryboard,
  buildTokusatsuDesign,
  cameraForShot,
  checkScriptContinuity,
  createFilmProject,
  generateStory,
  planAudio,
  reviseDialogueLine,
  reviewFilm,
  writeScript,
} from '../film/index.js';
import type { Character, DialogueLine, FilmGenre, Script } from '../film/index.js';
import { defineSkill } from './helpers.js';

const STYLE_VALUES = [...STYLE_IDS];

export const filmSkills: Skill[] = [
  defineSkill(
    {
      id: 'film.production_plan',
      name: 'Build an AI film production plan',
      category: 'ai',
      description:
        'Turn one idea into a full pre-production plan: story, script, characters, storyboard, cinematography, audio and a quality report.',
      tags: ['film', 'story', 'script', 'storyboard', 'production plan', 'film ai'],
      parameters: {
        idea: { type: 'string', description: 'The film idea in one or two sentences.', required: true },
        title: { type: 'string', description: 'Optional working title.', required: false },
        genre: { type: 'enum', description: 'Film genre.', required: false, values: STYLE_VALUES },
        styleId: { type: 'enum', description: 'Visual style preset.', required: false, values: STYLE_VALUES },
        durationMinutes: {
          type: 'number',
          description: 'Target runtime in minutes.',
          default: 2,
          minimum: 0.5,
          maximum: 30,
        },
        shotsPerScene: {
          type: 'integer',
          description: 'Shots per scene for the storyboard.',
          default: 4,
          minimum: 3,
          maximum: 8,
        },
      },
      input: { requires: ['project'], description: 'No timeline needed. The plan is text and JSON.' },
      output: {
        describes: 'Complete pre-production plan.',
        fields: ['title', 'logline', 'genre', 'characters', 'script', 'scenes', 'cinematography', 'audio', 'quality'],
      },
      examples: [
        {
          utterance: 'Buat rencana film tokusatsu tentang pahlawan yang melindungi kota dari monster raksasa.',
          params: {
            idea: 'Seorang pahlawan muda melindungi kota dari monster raksasa dengan armor warisan ayahnya.',
            genre: 'tokusatsu',
            durationMinutes: 2,
          },
        },
      ],
      instructions:
        'Use when the user wants a film plan from an idea. This is a deterministic story engine, not an LLM. It creates original characters and no copyrighted assets.',
      permissions: ['project:read'],
    },
    async (context) => {
      const idea = context.params.idea as string;
      const genre = context.params.genre as FilmGenre | undefined;
      const styleId = context.params.styleId as FilmGenre | undefined;
      const minutes = context.params.durationMinutes as number;
      const result = generateStory({
        idea,
        ...(genre ? { genre } : {}),
        ...(styleId ? { styleId } : {}),
        ...(context.params.title ? { title: context.params.title as string } : {}),
        seed: idea,
      });
      const script = writeScript({
        story: result.story,
        characters: result.characters,
        durationMinutes: minutes,
        seed: idea,
      });
      const scenes = buildStoryboard({
        story: result.story,
        script,
        characters: result.characters,
        seed: idea,
        shotsPerScene: context.params.shotsPerScene as number,
      });
      const cinematography = buildCinematographyPlan(scenes, result.story.styleId);
      const audio = planAudio({ scenes, characters: result.characters, styleId: result.story.styleId });
      const film = createFilmProject({
        idea,
        title: result.story.title,
        genre: result.story.genre,
        styleId: result.story.styleId,
      });
      film.story = result.story;
      film.script = script;
      film.characters = result.characters;
      film.scenes = scenes;
      film.cinematography = cinematography;
      film.audio = audio;
      film.stage = 'quality-check';
      const quality = reviewFilm(film);
      const shots = scenes.reduce((sum, scene) => sum + scene.shots.length, 0);
      const duration = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
      const plan = {
        title: result.story.title,
        logline: result.story.logline,
        genre: result.story.genre,
        styleId: result.story.styleId,
        story: result.story,
        script,
        characters: result.characters,
        scenes,
        cinematography,
        audio,
        quality,
        summary: {
          scenes: scenes.length,
          shots,
          durationSeconds: Math.round(duration * 100) / 100,
          characters: result.characters.length,
          dialogueLines: script.scenes.reduce((sum, scene) => sum + scene.dialogue.length, 0),
        },
      };
      return {
        summary: `Rencana film "${result.story.title}": ${scenes.length} scene, ${shots} shot, ${Math.round(duration)} detik. ${quality.ok ? 'Tidak ada error.' : 'Ada error yang harus diperbaiki.'}`,
        data: plan as unknown as Record<string, unknown>,
        artifacts: [
          {
            kind: 'plan',
            name: `${result.story.title.replace(/[^\w-]+/g, '-').toLowerCase()}-production-plan.json`,
            content: JSON.stringify(plan, null, 2),
            mimeType: 'application/json',
          },
        ],
        warnings: quality.issues.filter((issue) => issue.severity === 'warning').map((issue) => issue.message),
        verifications: [
          { kind: 'data-field', description: 'The plan has a logline.', path: 'logline', op: 'exists' },
          { kind: 'data-field', description: 'The plan has scenes.', path: 'scenes.0.shots.0.id', op: 'exists' },
          { kind: 'data-field', description: 'The plan has camera data.', path: 'scenes.0.shots.0.camera.movementReason', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'film.camera_plan',
      name: 'Plan a camera setup',
      category: 'ai',
      description: 'Choose shot size, angle, movement, lens, depth of field, lighting and palette for one action beat.',
      tags: ['camera', 'cinematography', 'shot', 'kamera'],
      parameters: {
        action: { type: 'string', description: 'What happens in the shot.', required: true },
        emotion: { type: 'string', description: 'Emotional beat of the shot.', default: 'neutral' },
        styleId: { type: 'enum', description: 'Visual style preset.', required: false, values: STYLE_VALUES },
        shotSize: {
          type: 'enum',
          description: 'Force a shot size.',
          required: false,
          values: ['extreme-wide', 'wide', 'full', 'medium', 'close-up', 'extreme-close-up', 'over-the-shoulder', 'point-of-view'],
        },
      },
      input: { requires: ['project'], description: 'No media needed.' },
      output: { describes: 'A camera plan with a reason.', fields: ['camera', 'movementReason'] },
      examples: [
        {
          utterance: 'Kamera apa yang cocok untuk adegan kejar-kejaran?',
          params: { action: 'the hero runs through the market', emotion: 'fear' },
        },
      ],
      instructions:
        'Use when the user asks for a camera choice. The movement always comes with a reason linked to the action.',
      permissions: ['project:read'],
    },
    async (context) => {
      const styleId = (context.params.styleId as FilmGenre | undefined) ?? 'realistic-cinematic';
      const camera = cameraForShot({
        action: context.params.action as string,
        emotion: context.params.emotion as string,
        ...(context.params.shotSize ? { shotSize: context.params.shotSize as never } : {}),
        shotIndex: 1,
        style: styleId,
        charactersInShot: 1,
        rng: () => 0.5,
      });
      return {
        summary: `${camera.shotSize} ${camera.movement} ${camera.lensMm}mm: ${camera.movementReason}`,
        data: { camera, movementReason: camera.movementReason, styleId } as unknown as Record<string, unknown>,
        verifications: [
          {
            kind: 'data-field',
            description: 'The camera plan has a movement reason.',
            path: 'movementReason',
            op: 'exists',
          },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'film.revise_dialogue',
      name: 'Revise one dialogue line',
      category: 'ai',
      description: 'Revise a dialogue line with an instruction such as shorter, softer, firmer or sadder.',
      tags: ['dialogue', 'revisi', 'script', 'dialog'],
      parameters: {
        line: { type: 'json', description: 'The dialogue line object.', required: true },
        instruction: { type: 'string', description: 'How to revise the line.', required: true },
      },
      input: { requires: ['project'], description: 'A dialogue line object from the script.' },
      output: { describes: 'The revised line and a change note.', fields: ['line', 'change'] },
      examples: [
        {
          utterance: 'Bikin dialog ini lebih lembut.',
          params: {
            line: {
              id: 'line-s1-1',
              characterId: 'char-protagonist',
              text: 'I am going in. You can follow.',
              emotion: 'resolve',
              subtext: 'afraid to go alone',
              pace: 'medium',
            },
            instruction: 'lebih lembut',
          },
        },
      ],
      instructions:
        'Use when the user asks to change one line. Unknown instructions are appended as a note instead of being ignored.',
      permissions: ['project:read'],
    },
    async (context) => {
      const raw = context.params.line as Partial<DialogueLine>;
      if (
        typeof raw?.id !== 'string' ||
        typeof raw.characterId !== 'string' ||
        typeof raw.text !== 'string' ||
        typeof raw.emotion !== 'string'
      ) {
        throw new SkillError('INVALID_PARAMETERS', 'line needs id, characterId, text and emotion.');
      }
      const line: DialogueLine = {
        id: raw.id,
        characterId: raw.characterId,
        text: raw.text,
        emotion: raw.emotion,
        subtext: typeof raw.subtext === 'string' ? raw.subtext : '',
        pace: raw.pace === 'slow' || raw.pace === 'fast' ? raw.pace : 'medium',
        ...(typeof raw.parenthetical === 'string' ? { parenthetical: raw.parenthetical } : {}),
      };
      const revised = reviseDialogueLine(line, context.params.instruction as string);
      return {
        summary: `Dialog direvisi (${revised.change}): "${revised.line.text}"`,
        data: { line: revised.line, change: revised.change } as unknown as Record<string, unknown>,
        verifications: [
          { kind: 'data-field', description: 'The revised line has text.', path: 'line.text', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'film.tokusatsu_design',
      name: 'Design a tokusatsu production',
      category: 'ai',
      description: 'Create an original suit hero, armor, transformation sequence, monster, giant battle and sound design.',
      tags: ['tokusatsu', 'hero', 'monster', 'battle', 'suit'],
      parameters: {
        heroName: { type: 'string', description: 'Original hero name.', required: true },
        motif: { type: 'string', description: 'Design motif, for example "storm falcon".', default: 'storm falcon' },
        primaryColor: { type: 'string', description: 'Primary armor color.', default: 'deep red' },
        secondaryColor: { type: 'string', description: 'Secondary armor color.', default: 'silver' },
        monsterName: { type: 'string', description: 'Original monster name.', required: false },
        giant: { type: 'boolean', description: 'Build a giant battle.', default: true },
      },
      input: { requires: ['project'], description: 'No media needed.' },
      output: { describes: 'Tokusatsu design document.', fields: ['hero', 'transformation', 'monster', 'battle', 'effects', 'soundDesign'] },
      examples: [
        {
          utterance: 'Buat desain hero tokusatsu bermotif elang badai.',
          params: { heroName: 'Garuda Storm', motif: 'storm falcon', giant: true },
        },
      ],
      instructions:
        'Use for a tokusatsu request. The design is original and uses generic suit-hero craft, not an existing franchise.',
      permissions: ['project:read'],
    },
    async (context) => {
      const design = buildTokusatsuDesign({
        heroName: context.params.heroName as string,
        motif: context.params.motif as string,
        primaryColor: context.params.primaryColor as string,
        secondaryColor: context.params.secondaryColor as string,
        ...(context.params.monsterName ? { monsterName: context.params.monsterName as string } : {}),
        giant: context.params.giant as boolean,
      });
      const duration = design.transformation.reduce((sum, step) => sum + step.durationSeconds, 0);
      return {
        summary: `${design.hero.name}: ${design.transformation.length} langkah transformasi (${duration.toFixed(1)}s), monster ${design.monster.name}, ${design.battle.length} beat pertarungan.`,
        data: design as unknown as Record<string, unknown>,
        artifacts: [
          {
            kind: 'plan',
            name: `${design.hero.name.replace(/[^\w-]+/g, '-').toLowerCase()}-tokusatsu.json`,
            content: JSON.stringify(design, null, 2),
            mimeType: 'application/json',
          },
        ],
        verifications: [
          { kind: 'data-field', description: 'The hero has armor.', path: 'hero.armor.0.name', op: 'exists' },
          { kind: 'data-field', description: 'The battle has beats.', path: 'battle.0.action', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'film.continuity_check',
      name: 'Check script continuity',
      category: 'analysis',
      description: 'Check a script object for missing transitions, unknown speakers, duplicate lines and speakers outside the action.',
      tags: ['continuity', 'kontinuitas', 'script check'],
      parameters: {
        script: { type: 'json', description: 'Script object with a scenes array.', required: true },
        characters: { type: 'json', description: 'Array of character objects.', required: true },
      },
      input: { requires: ['project'], description: 'A script and character list.' },
      output: { describes: 'Continuity issues.', fields: ['issues', 'errors', 'ok'] },
      examples: [
        {
          utterance: 'Cek kontinuitas script film ini.',
          params: { script: { scenes: [] }, characters: [] },
        },
      ],
      instructions: 'Use before the storyboard stage. Duplicate line ids and unknown speakers are errors.',
      permissions: ['project:read'],
    },
    async (context) => {
      const script = context.params.script as Partial<Script>;
      const characters = context.params.characters as Character[];
      if (!Array.isArray(script?.scenes)) {
        throw new SkillError('INVALID_PARAMETERS', 'script.scenes must be an array.');
      }
      if (!Array.isArray(characters)) {
        throw new SkillError('INVALID_PARAMETERS', 'characters must be an array.');
      }
      const issues = checkScriptContinuity(script as Script, characters);
      const errors = issues.filter((issue) => issue.severity === 'error');
      return {
        summary:
          issues.length === 0
            ? 'Kontinuitas script bersih.'
            : `${issues.length} masalah kontinuitas: ${errors.length} error, ${issues.length - errors.length} peringatan.`,
        data: { issues, errors: errors.length, ok: errors.length === 0 } as unknown as Record<string, unknown>,
        verifications: [
          { kind: 'data-field', description: 'The check returned an issues array.', path: 'issues', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'film.animation_plan',
      name: 'Plan animation and lip sync',
      category: 'ai',
      description: 'Build character motion, expression, lip sync visemes and motion continuity for one shot.',
      tags: ['animation', 'lipsync', '2d', '3d', 'ekspresi'],
      parameters: {
        action: { type: 'string', description: 'What happens in the shot.', required: true },
        text: { type: 'string', description: 'Dialogue text for lip sync.', required: false },
        characterIds: { type: 'clipRefList', description: 'Character ids in the shot.', required: false },
        durationSeconds: { type: 'number', description: 'Shot duration.', default: 4, minimum: 0.5, maximum: 30 },
        styleId: { type: 'enum', description: 'Visual style preset.', required: false, values: STYLE_VALUES },
        emotion: { type: 'string', description: 'Emotion of the line.', default: 'neutral' },
      },
      input: { requires: ['project'], description: 'No media needed.' },
      output: { describes: 'Animation plan.', fields: ['animation', 'motion', 'expressions', 'lipSync'] },
      examples: [
        {
          utterance: 'Buat animasi berjalan dengan dialog untuk shot ini.',
          params: { action: 'the hero walks into the workshop', text: 'We start again from here.', durationSeconds: 4 },
        },
      ],
      instructions:
        'Use to preview animation and lip sync data. Lip sync is computed from the text; no audio is generated.',
      permissions: ['project:read'],
    },
    async (context) => {
      const styleId = (context.params.styleId as FilmGenre | undefined) ?? 'animation-3d';
      const characterIds = (context.params.characterIds as string[] | undefined) ?? ['char-protagonist'];
      const text = (context.params.text as string | undefined) ?? '';
      const dialogue = text
        ? [
            {
              id: 'line-preview',
              characterId: characterIds[0] ?? 'char-protagonist',
              text,
              emotion: context.params.emotion as string,
              subtext: '',
              pace: 'medium' as const,
            },
          ]
        : [];
      const camera = cameraForShot({
        action: context.params.action as string,
        emotion: context.params.emotion as string,
        shotIndex: 1,
        style: styleId,
        charactersInShot: characterIds.length,
        rng: () => 0.5,
      });
      const animation = buildAnimationPlan({
        shot: {
          id: 'shot-preview',
          action: context.params.action as string,
          dialogue,
          characterIds,
          durationSeconds: context.params.durationSeconds as number,
          camera,
        },
        characters: [],
        styleId,
      });
      return {
        summary: `Animasi ${animation.mode}: ${animation.characterMotions.length} gerakan, ${animation.expressions.length} ekspresi, ${animation.lipSync[0]?.visemes.length ?? 0} viseme.`,
        data: {
          animation,
          motion: animation.characterMotions,
          expressions: animation.expressions,
          lipSync: animation.lipSync,
        } as unknown as Record<string, unknown>,
        verifications: [
          { kind: 'data-field', description: 'The animation has a mode.', path: 'animation.mode', op: 'exists' },
        ],
      };
    },
  ),
];
