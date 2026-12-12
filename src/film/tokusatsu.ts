/**
 * Tokusatsu production system.
 *
 * The system builds original suit-hero material: hero design, armor, a
 * transformation sequence, a monster, a giant battle and practical-effect
 * inspired visuals. Nothing is copied from an existing franchise.
 */

import { round } from './random.js';

export interface ArmorPiece {
  name: string;
  material: string;
  function: string;
  color: string;
}

export interface TokusatsuHero {
  name: string;
  motif: string;
  primaryColor: string;
  secondaryColor: string;
  silhouette: string;
  armor: ArmorPiece[];
  helmet: string;
  chestEmblem: string;
  belt: string;
  prompt: string;
}

export interface TransformationStep {
  index: number;
  title: string;
  action: string;
  camera: string;
  effect: string;
  durationSeconds: number;
}

export interface TokusatsuMonster {
  name: string;
  origin: string;
  silhouette: string;
  attack: string;
  weakness: string;
  scaleMeters: number;
  prompt: string;
}

export interface BattleBeat {
  index: number;
  action: string;
  camera: string;
  effects: string[];
  sound: string[];
  durationSeconds: number;
}

export interface TokusatsuDesign {
  hero: TokusatsuHero;
  transformation: TransformationStep[];
  monster: TokusatsuMonster;
  battle: BattleBeat[];
  effects: string[];
  soundDesign: string[];
}

export interface TokusatsuInput {
  heroName: string;
  motif?: string;
  primaryColor?: string;
  secondaryColor?: string;
  monsterName?: string;
  giant?: boolean;
}

const ARMOR_TEMPLATES: ArmorPiece[] = [
  { name: 'Chest plate', material: 'brushed alloy', function: 'absorbs impact and holds the core', color: 'primary' },
  { name: 'Shoulder guards', material: 'layered resin', function: 'deflects glancing blows', color: 'secondary' },
  { name: 'Forearm bracers', material: 'reinforced alloy', function: 'mounts the tool and weapon', color: 'primary' },
  { name: 'Shin guards', material: 'flexible polymer', function: 'keeps the kick stable', color: 'secondary' },
  { name: 'Utility belt', material: 'woven strap and metal', function: 'holds the transformation device', color: 'accent' },
];

export function buildTokusatsuDesign(input: TokusatsuInput): TokusatsuDesign {
  const motif = input.motif ?? 'storm falcon';
  const primary = input.primaryColor ?? 'deep red';
  const secondary = input.secondaryColor ?? 'silver';
  const heroName = input.heroName;
  const monsterName = input.monsterName ?? 'Iron Moth';
  const giant = input.giant ?? true;

  const hero: TokusatsuHero = {
    name: heroName,
    motif,
    primaryColor: primary,
    secondaryColor: secondary,
    silhouette: `sharp ${motif} crest, broad shoulders, tapered waist, long boots`,
    armor: ARMOR_TEMPLATES.map((piece) => ({
      ...piece,
      color: piece.color === 'primary' ? primary : piece.color === 'secondary' ? secondary : 'black',
    })),
    helmet: `${motif} helmet with a clear visor, no exposed face`,
    chestEmblem: `stylized ${motif} emblem in ${secondary}`,
    belt: 'transformation belt with a rotating core',
    prompt: [
      'original suit hero',
      `${primary} and ${secondary} armor`,
      `${motif} motif`,
      'practical suit texture',
      'full body',
      'neutral background for reference',
    ].join(', '),
  };

  const transformation: TransformationStep[] = [
    {
      index: 1,
      title: 'Trigger',
      action: `${heroName} raises the belt device and presses the core.`,
      camera: 'close-up on the hand, then whip pan to the face',
      effect: 'core light pulses, wind lifts dust',
      durationSeconds: 1.2,
    },
    {
      index: 2,
      title: 'Energy ring',
      action: 'A ring of light expands from the belt and passes through the body.',
      camera: 'low-angle orbit around the hero',
      effect: 'practical light ring, smoke, sparks',
      durationSeconds: 1.8,
    },
    {
      index: 3,
      title: 'Armor assembly',
      action: 'Armor plates lock on from the boots upward.',
      camera: 'fast tilt up with match cuts on each plate',
      effect: 'mechanical snap, metal glint, lens flare',
      durationSeconds: 2.4,
    },
    {
      index: 4,
      title: 'Helmet',
      action: 'The helmet closes; the visor lights up.',
      camera: 'extreme close-up, then pull out to full body',
      effect: 'visor glow, steam release',
      durationSeconds: 1.2,
    },
    {
      index: 5,
      title: 'Pose',
      action: `${heroName} lands in the ready stance as the light fades.`,
      camera: 'low-angle wide, hold for the hero pose',
      effect: 'dust settles, embers drift',
      durationSeconds: 1.4,
    },
  ];

  const monster: TokusatsuMonster = {
    name: monsterName,
    origin: `a ${motif} machine twisted by a failed experiment`,
    silhouette: 'asymmetric shoulders, long arms, jagged spine',
    attack: 'launches heated metal shards in a wide arc',
    weakness: 'the glowing joint under the left shoulder',
    scaleMeters: giant ? 42 : 2.4,
    prompt: [
      'original monster design',
      'asymmetric silhouette',
      'practical suit texture',
      'jagged metal growths',
      giant ? 'giant scale next to small buildings' : 'man-sized creature',
      'neutral background for reference',
    ].join(', '),
  };

  const battle: BattleBeat[] = [
    {
      index: 1,
      action: 'The monster strikes first; the hero blocks with the forearm bracers.',
      camera: 'handheld wide, low angle',
      effects: ['sparks', 'dust burst'],
      sound: ['metal clang', 'low impact'],
      durationSeconds: 2.5,
    },
    {
      index: 2,
      action: 'The hero rolls under the attack and answers with a knee strike.',
      camera: 'tracking shot at ground level',
      effects: ['debris', 'practical smoke'],
      sound: ['cloth', 'body hit'],
      durationSeconds: 2.2,
    },
    {
      index: 3,
      action: 'The monster throws the hero through a miniature wall.',
      camera: 'crane up as the wall breaks',
      effects: ['miniature wall collapse', 'dust cloud'],
      sound: ['crash', 'rubble'],
      durationSeconds: 3,
    },
    {
      index: 4,
      action: 'The hero finds the glowing joint and charges the finisher.',
      camera: 'push-in on the hero, cut to the joint',
      effects: ['charging glow', 'wind', 'embers'],
      sound: ['rising hum', 'heartbeat'],
      durationSeconds: 3,
    },
    {
      index: 5,
      action: 'The finisher lands; the monster falls and the dust clears.',
      camera: 'wide static shot, then crane out',
      effects: ['large practical explosion', 'falling debris'],
      sound: ['explosion with long tail', 'silence beat'],
      durationSeconds: 4,
    },
  ];

  return {
    hero,
    transformation,
    monster,
    battle,
    effects: [
      'practical light ring',
      'sparks from hidden charges',
      'miniature set with forced perspective',
      'smoke and dust for scale',
      'wire work for the leap',
      'lens flare from a real light source',
    ],
    soundDesign: [
      'belt core hum with a rising pitch',
      'metal snap on each armor plate',
      'layered explosion with a long reverb tail',
      'heavy footstep thuds for the giant',
      'brass hit on the hero pose',
    ],
  };
}

/** Seconds for the full transformation, used to time the scene. */
export function transformationDuration(steps: TransformationStep[]): number {
  return round(steps.reduce((sum, step) => sum + step.durationSeconds, 0));
}

export function tokusatsuPromptBlock(design: TokusatsuDesign): string {
  return [
    design.hero.prompt,
    `${design.hero.motif} motif`,
    design.monster.prompt,
    'practical effects inspired',
    'dynamic low angle action camera',
  ].join('; ');
}
