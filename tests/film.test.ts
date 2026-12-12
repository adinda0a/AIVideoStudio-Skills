import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_MOVEMENTS,
  SHOT_SIZES,
  STYLE_IDS,
  STYLE_PRESETS,
  buildAnimationPlan,
  buildCinematographyPlan,
  buildStoryboard,
  cameraForShot,
  checkScriptContinuity,
  consistencyIssues,
  createCharacter,
  estimateSpeechSeconds,
  generateStory,
  inferGenre,
  movementFor,
  planAudio,
  reviseDialogueLine,
  reviewFilm,
  textToVisemes,
  validateAppearanceChange,
  writeScript,
} from '../src/film/index.js';
import { createFilmProject } from '../src/film/pipeline.js';
import { createRng } from '../src/film/random.js';

const IDEA = 'Seorang pahlawan muda melindungi kota dari monster raksasa dengan armor warisan ayahnya.';

test('story generation is deterministic and detects the genre', () => {
  assert.equal(inferGenre(IDEA), 'tokusatsu');
  assert.equal(inferGenre('anime tentang dua sahabat di stasiun kereta'), 'anime');
  assert.equal(inferGenre('horror di rumah tua'), 'horror');

  const first = generateStory({ idea: IDEA, seed: 'fixed' });
  const second = generateStory({ idea: IDEA, seed: 'fixed' });
  assert.deepEqual(first.story, second.story);
  assert.equal(first.story.title.length > 0, true);
  assert.equal(first.story.beats.length, 8);
  assert.equal(first.characters.length, 3);
  assert.match(first.story.logline, /must/);
  assert.equal(first.characters[0]!.role, 'protagonist');
  assert.ok(first.characters[0]!.personality.length >= 3);
  assert.ok(first.characters[0]!.lockedTraits.includes('face'));
  assert.throws(() => generateStory({ idea: 'a' }), /too short/i);
});

test('all 13 style presets carry visual, camera, lighting, animation and audio data', () => {
  assert.equal(STYLE_IDS.length, 13);
  for (const id of STYLE_IDS) {
    const preset = STYLE_PRESETS[id];
    assert.equal(preset.id, id);
    assert.ok(preset.visual.palettes.length > 0);
    assert.ok(preset.camera.preferredLenses.length > 0);
    assert.ok(preset.camera.movementBias.length > 0);
    assert.ok(preset.lighting.style.length > 0);
    assert.ok(preset.animation.mode.length > 0);
    assert.ok(preset.audio.musicStyle.length > 0);
    assert.ok(preset.promptFragments.length > 0);
  }
});

test('camera movement follows the action and always has a reason', () => {
  const rng = createRng(7);
  const chase = movementFor({
    action: 'the hero runs through the market',
    emotion: 'fear',
    shotIndex: 1,
    style: 'action',
    charactersInShot: 1,
    rng,
  });
  assert.ok(['tracking', 'steadicam', 'handheld'].includes(chase.movement), chase.movement);
  assert.match(chase.reason, /camera/i);

  const plan = cameraForShot({
    action: 'the hero decides to go back',
    emotion: 'resolve',
    shotIndex: 2,
    style: 'drama',
    charactersInShot: 2,
    rng,
  });
  assert.ok(SHOT_SIZES.includes(plan.shotSize));
  assert.ok(CAMERA_MOVEMENTS.includes(plan.movement));
  assert.ok(plan.lensMm >= 14);
  assert.ok(plan.movementReason.length > 10);
  assert.ok(plan.composition.length > 10);
});

test('script has scene structure and dialogue revision keeps the line id', () => {
  const { story, characters } = generateStory({ idea: IDEA, seed: 3 });
  const script = writeScript({ story, characters, durationMinutes: 2, seed: 3 });
  assert.equal(script.scenes.length, story.beats.length);
  assert.ok(script.scenes.every((scene) => scene.dialogue.length > 0));
  assert.ok(script.scenes.every((scene) => scene.action.length > 10));

  const line = script.scenes[0]!.dialogue[0]!;
  const shorter = reviseDialogueLine(line, 'lebih pendek');
  assert.equal(shorter.line.id, line.id);
  assert.ok(shorter.line.text.length <= line.text.length);
  const firmer = reviseDialogueLine(line, 'lebih tegas');
  assert.match(firmer.line.text, /^No\./);
  assert.equal(firmer.line.emotion, 'firm');
  const softer = reviseDialogueLine(line, 'lebih lembut');
  assert.equal(softer.line.emotion, 'restrained');
  const unknown = reviseDialogueLine(line, 'pakai bahasa gaul');
  assert.match(unknown.line.text, /pakai bahasa gaul/);

  const issues = checkScriptContinuity(script, characters);
  assert.equal(issues.filter((issue) => issue.severity === 'error').length, 0);
});

test('continuity check finds an unknown speaker', () => {
  const { story, characters } = generateStory({ idea: IDEA, seed: 4 });
  const script = writeScript({ story, characters, seed: 4 });
  script.scenes[0]!.dialogue.push({
    id: 'line-bad',
    characterId: 'char-ghost',
    text: 'I am here.',
    emotion: 'calm',
    subtext: '',
    pace: 'medium',
  });
  const issues = checkScriptContinuity(script, characters);
  assert.ok(issues.some((issue) => issue.code === 'UNKNOWN_SPEAKER'));
});

test('storyboard shots carry every required generation field', () => {
  const { story, characters } = generateStory({ idea: IDEA, seed: 5 });
  const script = writeScript({ story, characters, seed: 5 });
  const scenes = buildStoryboard({ story, script, characters, seed: 5, shotsPerScene: 4 });
  assert.equal(scenes.length, story.beats.length);
  for (const scene of scenes) {
    assert.ok(scene.shots.length >= 3);
    const total = scene.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0);
    assert.ok(Math.abs(total - scene.durationSeconds) < 0.1, `${scene.id} ${total} vs ${scene.durationSeconds}`);
    for (const shot of scene.shots) {
      assert.ok(shot.id.startsWith('shot-'));
      assert.equal(shot.sceneId, scene.id);
      assert.ok(shot.camera.movementReason.length > 5);
      assert.ok(shot.lighting.key.length > 0);
      assert.ok(shot.palette.name.length > 0);
      assert.ok(shot.visualPrompt.includes('lighting:'));
      assert.ok(shot.animation.mode === '2d' || shot.animation.mode === '3d');
      assert.ok(shot.negativePrompt.includes('no watermark'));
      assert.equal(shot.continuityReference.length > 0, true);
    }
  }
  assert.equal(scenes[0]!.shots[0]!.continuityReference, scenes[0]!.id);
  assert.equal(scenes[0]!.shots[1]!.continuityReference, scenes[0]!.shots[0]!.id);
});

test('cinematography plan covers each scene and explains each shot', () => {
  const { story, characters } = generateStory({ idea: IDEA, seed: 6 });
  const script = writeScript({ story, characters, seed: 6 });
  const scenes = buildStoryboard({ story, script, characters, seed: 6 });
  const plan = buildCinematographyPlan(scenes, story.styleId);
  assert.equal(plan.sceneLook.length, scenes.length);
  assert.ok(plan.rules.length >= 3);
  for (const look of plan.sceneLook) {
    assert.ok(look.lensSet.length > 0);
    assert.ok(look.coverage.length > 0);
    assert.ok(look.coverage.every((entry) => entry.reason.length > 5));
  }
});

test('character changes need a reason and face stays locked', () => {
  const character = createCharacter({
    id: 'char-t',
    name: 'Tara',
    role: 'protagonist',
    genre: 'action',
    rng: createRng(1),
  });
  assert.equal(
    validateAppearanceChange(character, { characterId: character.id, field: 'costume', value: 'x', reason: 'ok' }).allowed,
    false,
  );
  assert.equal(
    validateAppearanceChange(character, { characterId: character.id, field: 'face', value: 'new', reason: 'the story needs a new face' }).allowed,
    false,
  );
  assert.equal(
    validateAppearanceChange(character, {
      characterId: character.id,
      field: 'costume',
      value: 'torn jacket',
      reason: 'battle damage after the bridge fight',
    }).allowed,
    true,
  );
  assert.equal(
    validateAppearanceChange(character, {
      characterId: character.id,
      field: 'hair',
      value: 'wet and flat',
      reason: 'rain during the chase',
    }).allowed,
    true,
  );

  const scene = {
    id: 'scene-1',
    index: 0,
    title: 'x',
    summary: 'x',
    location: 'x',
    timeOfDay: 'day',
    mood: 'calm',
    objective: 'x',
    conflict: 'x',
    outcome: 'x',
    characterIds: [character.id],
    durationSeconds: 4,
    transitionIn: 'cut',
    transitionOut: 'cut',
    shots: [
      {
        id: 'shot-1',
        sceneId: 'scene-1',
        index: 0,
        characterIds: [character.id],
        environment: 'x',
        action: 'x',
        dialogue: [],
        narration: '',
        sound: [],
        camera: {
          shotSize: 'medium' as const,
          angle: 'eye-level' as const,
          movement: 'static' as const,
          movementReason: 'hold',
          lensMm: 35,
          depthOfField: 'medium' as const,
          composition: 'x',
          focus: 'x',
          framing: 'x',
        },
        lighting: {
          style: 'x',
          key: 'x',
          fill: 'x',
          backlight: 'x',
          colorTemperature: 'x',
          contrast: 'x',
          mood: 'x',
          practicals: [],
        },
        palette: { name: 'x', colors: [], saturation: 'natural', contrast: 'medium' as const },
        durationSeconds: 4,
        visualPrompt: 'x',
        negativePrompt: 'x',
        continuityReference: 'scene-1',
        animation: {
          mode: '3d' as const,
          characterMotions: [],
          expressions: [],
          lipSync: [],
          sceneTransitions: [],
          motionContinuity: [],
        },
      },
    ],
  };
  const issues = consistencyIssues([character], [scene]);
  assert.ok(issues.some((issue) => issue.code === 'CHARACTER_NO_REFERENCE'));
  assert.ok(!issues.some((issue) => issue.code === 'UNKNOWN_CHARACTER'));
});

test('animation and audio plans are timed and complete', () => {
  assert.ok(estimateSpeechSeconds('one two three four', 'medium') > 1);
  const visemes = textToVisemes('Halo, dunia', 0, 'medium');
  assert.ok(visemes.length > 5);
  assert.ok(visemes.every((entry) => entry.durationSeconds > 0));
  assert.equal(visemes[0]!.viseme.length > 0, true);

  const { story, characters } = generateStory({ idea: IDEA, seed: 8 });
  const script = writeScript({ story, characters, seed: 8 });
  const scenes = buildStoryboard({ story, script, characters, seed: 8 });
  const audio = planAudio({ scenes, characters, styleId: story.styleId });
  assert.equal(audio.voices.length, characters.length);
  assert.equal(audio.music.length, scenes.length);
  assert.ok(audio.dialogueTiming.length > 0);
  assert.ok(audio.dialogueTiming.every((timing) => timing.endSeconds > timing.startSeconds));
  const speakers = new Set(audio.dialogueTiming.map((timing) => timing.characterId));
  for (const speaker of speakers) {
    assert.ok(audio.voices.some((voice) => voice.characterId === speaker));
  }

  const shot = scenes[0]!.shots.find((entry) => entry.dialogue.length > 0) ?? scenes[0]!.shots[0]!;
  const animation = buildAnimationPlan({ shot, characters, styleId: story.styleId });
  assert.ok(animation.characterMotions.length > 0);
  assert.ok(animation.motionContinuity.length > 0);
  if (shot.dialogue.length > 0) {
    assert.equal(animation.lipSync.length, shot.dialogue.length);
    assert.ok(animation.lipSync[0]!.visemes.length > 0);
  }
});

test('quality review reports real missing pieces without touching the network', () => {
  const film = createFilmProject({ idea: IDEA });
  const report = reviewFilm(film);
  assert.equal(report.ok, false);
  assert.ok(report.issues.some((issue) => issue.code === 'NO_STORY'));
  assert.ok(report.issues.some((issue) => issue.code === 'NO_SCENES'));

  const { story, characters } = generateStory({ idea: IDEA, seed: 9 });
  const script = writeScript({ story, characters, seed: 9 });
  film.story = story;
  film.script = script;
  film.characters = characters;
  film.scenes = buildStoryboard({ story, script, characters, seed: 9 });
  const later = reviewFilm(film);
  assert.equal(later.ok, true, later.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.message).join('; '));
  assert.ok(later.issues.some((issue) => issue.code === 'SHOTS_NOT_GENERATED'));
});
