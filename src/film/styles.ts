/**
 * Film style presets.
 *
 * Every preset is a starting point for one genre: visual design, camera,
 * lighting, animation and audio. The descriptions are original and generic.
 * No copyrighted character, costume or studio asset is copied.
 */

import type { CameraMovement, FilmGenre, ShotSize } from './types.js';

export interface StylePreset {
  id: FilmGenre;
  name: string;
  description: string;
  visual: {
    palettes: string[];
    contrast: 'low' | 'medium' | 'high';
    grain: 'none' | 'fine' | 'heavy';
    colorGrading: string;
    textures: string[];
    referenceStyle: string;
  };
  camera: {
    preferredLenses: number[];
    movementBias: CameraMovement[];
    shotBias: ShotSize[];
    composition: string;
  };
  lighting: {
    style: string;
    key: string;
    contrast: string;
    notes: string;
  };
  animation: {
    mode: '2d' | '3d' | 'live-action';
    frameRate: string;
    style: string;
    notes: string;
  };
  audio: {
    musicStyle: string;
    ambience: string;
    sfx: string;
    mixNotes: string;
  };
  promptFragments: string[];
}

export const STYLE_PRESETS: Record<FilmGenre, StylePreset> = {
  anime: {
    id: 'anime',
    name: 'Japanese Anime Film',
    description: 'Hand-drawn feel, clean line work, expressive faces and painted backgrounds.',
    visual: {
      palettes: ['sky blue and warm cream', 'teal shadows and coral highlights', 'dusk purple and amber'],
      contrast: 'medium',
      grain: 'none',
      colorGrading: 'soft pastel highlights, clean saturation',
      textures: ['painted background', 'cel shading', 'line art'],
      referenceStyle: 'original anime feature look',
    },
    camera: {
      preferredLenses: [24, 35, 50],
      movementBias: ['pan', 'tracking', 'push-in'],
      shotBias: ['wide', 'medium', 'close-up'],
      composition: 'layered foreground, character placed off-center',
    },
    lighting: {
      style: 'painterly natural light',
      key: 'soft warm key from the sky',
      contrast: 'gentle rim light on hair',
      notes: 'Light carries emotion; avoid flat lighting in key beats.',
    },
    animation: {
      mode: '2d',
      frameRate: '24 fps on twos for action, ones for dialogue',
      style: 'cel animation with painted backgrounds',
      notes: 'Hold expressions, then use a single strong action.',
    },
    audio: {
      musicStyle: 'orchestral piano with strings',
      ambience: 'wind, cicadas, distant city',
      sfx: 'clean foley, stylized impacts',
      mixNotes: 'Dialogue forward; music swells only at transitions.',
    },
    promptFragments: ['anime film still', 'clean line art', 'painted background', 'cel shading', 'expressive eyes'],
  },
  'cinematic-anime': {
    id: 'cinematic-anime',
    name: 'Cinematic Anime',
    description: 'Anime craft with film lensing, deep staging and dramatic light.',
    visual: {
      palettes: ['deep navy and ember orange', 'cold steel and blood red', 'moon silver and indigo'],
      contrast: 'high',
      grain: 'fine',
      colorGrading: 'film print emulation, deep blacks',
      textures: ['volumetric light', 'detailed matte painting', 'anamorphic flare'],
      referenceStyle: 'cinematic animated feature look',
    },
    camera: {
      preferredLenses: [24, 35, 85],
      movementBias: ['dolly-in', 'crane', 'orbit', 'tracking'],
      shotBias: ['extreme-wide', 'medium', 'close-up'],
      composition: 'strong silhouettes, negative space, foreground framing',
    },
    lighting: {
      style: 'dramatic chiaroscuro',
      key: 'hard side key',
      contrast: 'deep shadow with bright rim',
      notes: 'Use one light source per scene to keep the look readable.',
    },
    animation: {
      mode: '2d',
      frameRate: '24 fps with animated camera layers',
      style: 'detailed 2D with 3D camera moves',
      notes: 'Parallax layers sell depth.',
    },
    audio: {
      musicStyle: 'cinematic orchestral with taiko',
      ambience: 'room tone, rain, wind',
      sfx: 'layered impacts with tail reverb',
      mixNotes: 'Wide stereo for scale, tight mono for intimacy.',
    },
    promptFragments: ['cinematic anime frame', 'volumetric light', 'deep staging', 'anamorphic flare', 'film grain'],
  },
  tokusatsu: {
    id: 'tokusatsu',
    name: 'Tokusatsu',
    description: 'Live-action hero spectacle with practical effects, armor and giant battles.',
    visual: {
      palettes: ['primary red and silver', 'charcoal and electric blue', 'sunset orange and steel'],
      contrast: 'high',
      grain: 'fine',
      colorGrading: 'punchy primaries, slightly lifted blacks',
      textures: ['miniature set', 'suit fabric', 'practical smoke'],
      referenceStyle: 'original suit hero production',
    },
    camera: {
      preferredLenses: [18, 24, 35, 50],
      movementBias: ['handheld', 'crane', 'push-in', 'orbit'],
      shotBias: ['wide', 'full', 'full', 'close-up'],
      composition: 'hero low in frame against sky, strong diagonal action',
    },
    lighting: {
      style: 'practical stage lighting',
      key: 'hard key with colored side light',
      contrast: 'high contrast, visible beams',
      notes: 'Lightning and explosions are motivated sources.',
    },
    animation: {
      mode: 'live-action',
      frameRate: '24 fps',
      style: 'suit performance with practical effects',
      notes: 'Weight and impact matter more than speed.',
    },
    audio: {
      musicStyle: 'brass fanfare with electric guitar',
      ambience: 'city ruins, wind, fire',
      sfx: 'metal clangs, energy hum, explosion tail',
      mixNotes: 'Impact hits land on the cut; dialogue stays clear.',
    },
    promptFragments: ['tokusatsu style', 'practical miniature set', 'armored hero suit', 'dynamic low angle', 'practical smoke'],
  },
  superhero: {
    id: 'superhero',
    name: 'Superhero Film',
    description: 'Mythic scale, clear silhouettes and heroic framing.',
    visual: {
      palettes: ['royal blue and gold', 'crimson and gunmetal', 'sunrise amber and teal'],
      contrast: 'high',
      grain: 'fine',
      colorGrading: 'rich primaries with filmic rolloff',
      textures: ['city scale', 'fabric detail', 'energy glow'],
      referenceStyle: 'original hero film look',
    },
    camera: {
      preferredLenses: [18, 24, 35, 85],
      movementBias: ['crane', 'orbit', 'push-in', 'steadicam'],
      shotBias: ['extreme-wide', 'full', 'medium', 'close-up'],
      composition: 'hero centered for resolve, off-center for doubt',
    },
    lighting: {
      style: 'sculpted heroic light',
      key: 'top-side key',
      contrast: 'strong rim and glow',
      notes: 'Use cool ambient with warm hero key.',
    },
    animation: {
      mode: '3d',
      frameRate: '24 fps with motion blur',
      style: 'photoreal 3D with practical plates',
      notes: 'Keep cape and hair simulation continuous across shots.',
    },
    audio: {
      musicStyle: 'full orchestra with choir',
      ambience: 'city crowd, wind at height',
      sfx: 'whoosh, impact, energy charge',
      mixNotes: 'Big dynamic range; protect dialogue in action.',
    },
    promptFragments: ['superhero film still', 'heroic low angle', 'sculpted rim light', 'city scale', 'energy glow'],
  },
  fantasy: {
    id: 'fantasy',
    name: 'Fantasy Film',
    description: 'Mythic landscapes, ancient textures and natural magic.',
    visual: {
      palettes: ['moss green and gold', 'twilight violet and silver', 'earth brown and lantern amber'],
      contrast: 'medium',
      grain: 'fine',
      colorGrading: 'painterly, warm highlights',
      textures: ['stone', 'foliage', 'mist', 'handmade props'],
      referenceStyle: 'original high fantasy look',
    },
    camera: {
      preferredLenses: [24, 35, 50],
      movementBias: ['crane', 'tracking', 'steadicam'],
      shotBias: ['extreme-wide', 'wide', 'medium'],
      composition: 'small figure in vast landscape',
    },
    lighting: {
      style: 'natural mythic light',
      key: 'soft sun through mist',
      contrast: 'gentle, with glowing sources',
      notes: 'Magic light must have a visible source.',
    },
    animation: {
      mode: '3d',
      frameRate: '24 fps',
      style: 'photoreal environments with stylized magic',
      notes: 'Keep creature weight consistent.',
    },
    audio: {
      musicStyle: 'folk instruments with orchestra',
      ambience: 'forest, wind, distant horns',
      sfx: 'stone, cloth, soft magic shimmer',
      mixNotes: 'Leave space for quiet moments.',
    },
    promptFragments: ['high fantasy film still', 'vast landscape', 'mist and god rays', 'ancient stone', 'practical costume detail'],
  },
  'sci-fi': {
    id: 'sci-fi',
    name: 'Science Fiction',
    description: 'Designed futures, hard surfaces and controlled light.',
    visual: {
      palettes: ['cyan and charcoal', 'white and deep blue', 'amber warning light and steel'],
      contrast: 'high',
      grain: 'none',
      colorGrading: 'clean cool grade with warm accents',
      textures: ['brushed metal', 'glass', 'holographic light'],
      referenceStyle: 'original near-future design',
    },
    camera: {
      preferredLenses: [14, 24, 35, 50],
      movementBias: ['dolly-in', 'tracking', 'orbit', 'static'],
      shotBias: ['extreme-wide', 'medium', 'close-up'],
      composition: 'symmetry for control, tilt for unease',
    },
    lighting: {
      style: 'designed practical light',
      key: 'cool key with colored practicals',
      contrast: 'controlled, with deep shadows',
      notes: 'Every light has a source in the set.',
    },
    animation: {
      mode: '3d',
      frameRate: '24 fps',
      style: 'hard-surface 3D with live plates',
      notes: 'Keep screen graphics readable and stable.',
    },
    audio: {
      musicStyle: 'synthetic texture with low pulse',
      ambience: 'engine hum, air system, distant alarms',
      sfx: 'servo, interface beeps, airlock',
      mixNotes: 'Sub bass for scale; keep dialogue centered.',
    },
    promptFragments: ['science fiction film still', 'designed interior', 'cool practical light', 'brushed metal', 'volumetric haze'],
  },
  adventure: {
    id: 'adventure',
    name: 'Adventure Film',
    description: 'Movement, wide horizons and physical danger.',
    visual: {
      palettes: ['sun gold and deep green', 'ocean blue and sand', 'storm grey and orange'],
      contrast: 'medium',
      grain: 'fine',
      colorGrading: 'warm, saturated, natural',
      textures: ['dust', 'water spray', 'canvas', 'rock'],
      referenceStyle: 'original expedition look',
    },
    camera: {
      preferredLenses: [18, 24, 35],
      movementBias: ['tracking', 'handheld', 'crane'],
      shotBias: ['extreme-wide', 'wide', 'full', 'medium'],
      composition: 'diagonal movement through frame',
    },
    lighting: {
      style: 'golden hour natural',
      key: 'low warm sun',
      contrast: 'long shadows',
      notes: 'Weather changes the light; keep continuity notes.',
    },
    animation: {
      mode: 'live-action',
      frameRate: '24 fps',
      style: 'practical location work',
      notes: 'Stunts need clear geography.',
    },
    audio: {
      musicStyle: 'percussion and strings',
      ambience: 'wind, water, wildlife',
      sfx: 'footsteps, rope, splashes',
      mixNotes: 'Keep effects wide, dialogue close.',
    },
    promptFragments: ['adventure film still', 'wide horizon', 'golden hour', 'dust in the air', 'practical location'],
  },
  horror: {
    id: 'horror',
    name: 'Horror Film',
    description: 'Restraint, negative space and light that hides more than it shows.',
    visual: {
      palettes: ['black and cold green', 'sodium amber and shadow', 'desaturated blue'],
      contrast: 'high',
      grain: 'heavy',
      colorGrading: 'crushed blacks, sickly highlights',
      textures: ['peeling paint', 'wet surfaces', 'dust'],
      referenceStyle: 'original quiet horror look',
    },
    camera: {
      preferredLenses: [24, 35, 50],
      movementBias: ['static', 'push-in', 'handheld'],
      shotBias: ['wide', 'medium', 'close-up'],
      composition: 'empty space at the edge of frame',
    },
    lighting: {
      style: 'motivated darkness',
      key: 'single practical source',
      contrast: 'deep shadow, small highlights',
      notes: 'Show less. Let sound carry the threat.',
    },
    animation: {
      mode: 'live-action',
      frameRate: '24 fps',
      style: 'practical with minimal enhancement',
      notes: 'Keep creature motion incomplete and brief.',
    },
    audio: {
      musicStyle: 'dissonant strings and low drones',
      ambience: 'house settle, wind, distant steps',
      sfx: 'creaks, breath, cloth',
      mixNotes: 'Silence is a tool; do not fill every gap.',
    },
    promptFragments: ['horror film still', 'single practical light', 'deep shadow', 'empty frame edge', 'heavy grain'],
  },
  action: {
    id: 'action',
    name: 'Action Film',
    description: 'Clear geography, hard impacts and readable speed.',
    visual: {
      palettes: ['steel and fire orange', 'teal and concrete', 'night blue and neon'],
      contrast: 'high',
      grain: 'fine',
      colorGrading: 'punchy, slightly cool shadows',
      textures: ['concrete', 'sparks', 'dust', 'glass'],
      referenceStyle: 'original action film look',
    },
    camera: {
      preferredLenses: [18, 24, 35, 50],
      movementBias: ['tracking', 'handheld', 'push-in'],
      shotBias: ['wide', 'full', 'medium', 'close-up'],
      composition: 'clear screen direction, readable exits',
    },
    lighting: {
      style: 'hard directional light',
      key: 'side key with practical accents',
      contrast: 'high, crisp edges',
      notes: 'Keep faces readable during motion.',
    },
    animation: {
      mode: 'live-action',
      frameRate: '24 fps, 48 fps plates for slow motion',
      style: 'practical stunts with selective CG',
      notes: 'Preserve screen direction across cuts.',
    },
    audio: {
      musicStyle: 'driving percussion and bass',
      ambience: 'traffic, crowd, room tone',
      sfx: 'impacts, debris, breath',
      mixNotes: 'Impact on the frame cut; dialogue ducked only briefly.',
    },
    promptFragments: ['action film still', 'hard side light', 'readable action geography', 'debris in air', 'motion blur'],
  },
  drama: {
    id: 'drama',
    name: 'Drama Film',
    description: 'Human faces, quiet rooms and honest light.',
    visual: {
      palettes: ['warm beige and olive', 'cool grey and amber', 'muted earth tones'],
      contrast: 'low',
      grain: 'fine',
      colorGrading: 'natural skin tones, soft rolloff',
      textures: ['fabric', 'wood', 'window light'],
      referenceStyle: 'original character drama look',
    },
    camera: {
      preferredLenses: [35, 50, 85],
      movementBias: ['static', 'steadicam', 'push-in'],
      shotBias: ['medium', 'close-up', 'over-the-shoulder', 'full'],
      composition: 'negative space between people',
    },
    lighting: {
      style: 'soft window light',
      key: 'large soft source',
      contrast: 'gentle, with falloff',
      notes: 'Let the room shape the face.',
    },
    animation: {
      mode: 'live-action',
      frameRate: '24 fps',
      style: 'natural performance',
      notes: 'Hold the frame; let the actor carry it.',
    },
    audio: {
      musicStyle: 'solo piano and cello',
      ambience: 'room tone, street through glass',
      sfx: 'cups, cloth, footsteps',
      mixNotes: 'Dialogue is the score; keep music under it.',
    },
    promptFragments: ['drama film still', 'soft window light', 'natural skin tones', 'quiet room', 'shallow focus'],
  },
  'animation-2d': {
    id: 'animation-2d',
    name: '2D Animation',
    description: 'Graphic 2D animation with strong shapes and clean motion.',
    visual: {
      palettes: ['flat primary colors', 'pastel and ink', 'bold black and yellow'],
      contrast: 'medium',
      grain: 'none',
      colorGrading: 'flat fills, clear separations',
      textures: ['paper', 'ink lines', 'painted sky'],
      referenceStyle: 'original 2D animation look',
    },
    camera: {
      preferredLenses: [35, 50],
      movementBias: ['pan', 'zoom', 'static'],
      shotBias: ['wide', 'medium', 'close-up'],
      composition: 'graphic staging, clear silhouette',
    },
    lighting: {
      style: 'graphic light shapes',
      key: 'painted light and shadow shapes',
      contrast: 'stylized blocks',
      notes: 'Light is design, not physics.',
    },
    animation: {
      mode: '2d',
      frameRate: '24 fps, on twos',
      style: 'hand-keyed 2D',
      notes: 'Use anticipation and overshoot.',
    },
    audio: {
      musicStyle: 'playful orchestral',
      ambience: 'stylized room tone',
      sfx: 'cartoon foley',
      mixNotes: 'Keep the mix bright and clear.',
    },
    promptFragments: ['2D animation frame', 'clean shapes', 'flat color', 'graphic staging', 'ink line'],
  },
  'animation-3d': {
    id: 'animation-3d',
    name: '3D Animation',
    description: 'Stylized 3D with appealing shapes and clear staging.',
    visual: {
      palettes: ['candy bright', 'forest green and gold', 'space purple and cyan'],
      contrast: 'medium',
      grain: 'none',
      colorGrading: 'stylized, high clarity',
      textures: ['soft surfaces', 'fabric', 'painted metal'],
      referenceStyle: 'original stylized 3D look',
    },
    camera: {
      preferredLenses: [24, 35, 50],
      movementBias: ['dolly-in', 'orbit', 'tracking', 'crane'],
      shotBias: ['wide', 'full', 'medium', 'close-up'],
      composition: 'clear silhouettes, appealing curves',
    },
    lighting: {
      style: 'stylized three-point light',
      key: 'soft key with colored bounce',
      contrast: 'controlled, readable',
      notes: 'Keep character eyes readable in every shot.',
    },
    animation: {
      mode: '3d',
      frameRate: '24 fps',
      style: 'stylized character animation',
      notes: 'Strong poses, clear arcs, weight on contact.',
    },
    audio: {
      musicStyle: 'bright orchestral',
      ambience: 'designed ambience',
      sfx: 'soft impacts, whooshes',
      mixNotes: 'Keep voices warm and centered.',
    },
    promptFragments: ['stylized 3D animation frame', 'appealing shapes', 'soft key light', 'clear silhouette', 'colorful'],
  },
  'realistic-cinematic': {
    id: 'realistic-cinematic',
    name: 'Realistic Cinematic Film',
    description: 'Photoreal images, motivated light and film grammar.',
    visual: {
      palettes: ['natural earth and sky', 'warm tungsten and blue hour', 'muted grey and green'],
      contrast: 'medium',
      grain: 'fine',
      colorGrading: 'film print emulation, natural skin',
      textures: ['real locations', 'practical props', 'atmosphere'],
      referenceStyle: 'original photoreal film look',
    },
    camera: {
      preferredLenses: [24, 35, 50, 85],
      movementBias: ['static', 'dolly-in', 'tracking', 'steadicam'],
      shotBias: ['extreme-wide', 'wide', 'medium', 'close-up'],
      composition: 'motivated framing, clean eyelines',
    },
    lighting: {
      style: 'motivated naturalism',
      key: 'window or sky key',
      contrast: 'soft with shaped falloff',
      notes: 'Every source is visible or implied.',
    },
    animation: {
      mode: 'live-action',
      frameRate: '24 fps',
      style: 'photoreal with minimal effects',
      notes: 'Keep continuity of light and wardrobe.',
    },
    audio: {
      musicStyle: 'minimal score',
      ambience: 'real location tone',
      sfx: 'natural foley',
      mixNotes: 'Natural dynamics, clear dialogue.',
    },
    promptFragments: ['photoreal cinematic film still', 'motivated light', 'shallow depth of field', 'natural skin tones', 'film grain'],
  },
};

export const STYLE_IDS = Object.keys(STYLE_PRESETS) as FilmGenre[];

export function stylePreset(id: FilmGenre): StylePreset {
  return STYLE_PRESETS[id] ?? STYLE_PRESETS['realistic-cinematic'];
}
