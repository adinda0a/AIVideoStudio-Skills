/**
 * Adapter presets for common platform classes.
 *
 * These are configurations, not claims of integration. Each one is disabled
 * until the user sets its base URL and key. Response paths follow the most
 * common JSON shapes; a vendor that differs is a JSON edit, not new code.
 *
 * Muse note: Meta publishes no official Muse *video* API (checked against
 * developer.meta.ai, December 2026). Meta Model API does serve Muse Image and
 * Muse Voice Transcribe through compatible endpoints, so only those are
 * preset here. Third-party Muse video bridges (for example useapi.net) are
 * not preset, because they depend on a paid third-party account.
 */

import type { HttpAdapterConfig } from './http.js';

const VIDEO_OUTPUT = ['video'] as const;

export const BRIDGE_PRESETS: HttpAdapterConfig[] = [
  {
    id: 'http-video-generic',
    name: 'Generic video generation provider',
    vendor: 'generic',
    version: '1.0.0',
    baseUrlEnv: 'AIVS_BRIDGE_VIDEO_BASE_URL',
    path: '/v1/videos',
    auth: { type: 'bearer', envVar: 'AIVS_BRIDGE_VIDEO_API_KEY' },
    commands: [
      'text-to-video',
      'image-to-video',
      'video-to-video',
      'scene-generation',
      'camera-movement',
      'animation',
      'character-generation',
    ],
    features: ['negative-prompt', 'seed-control', 'style-reference', 'character-reference', 'camera-control', 'async-job'],
    outputs: [...VIDEO_OUTPUT],
    bodyMap: {
      prompt: 'prompt',
      negative_prompt: 'negativePrompt',
      image_url: 'imageUri',
      video_url: 'videoUri',
      duration: 'durationSeconds',
      aspect_ratio: 'aspectRatio',
      seed: 'seed',
      reference_character: 'characterId',
      camera: 'camera',
      style: 'style',
    },
    response: {
      uri: ['uri', 'url', 'video_url', 'data.uri', 'data.url', 'data.0.url', 'output.url'],
      jobId: ['jobId', 'job_id', 'id', 'data.id'],
    },
    notes: 'Set AIVS_BRIDGE_VIDEO_BASE_URL and AIVS_BRIDGE_VIDEO_API_KEY. Edit bodyMap/response in JSON for the vendor.',
  },
  {
    id: 'meta-model-image',
    name: 'Meta Model API image (Muse Image)',
    vendor: 'Meta',
    version: '1.0.0',
    docsUrl: 'https://dev.meta.ai/docs',
    baseUrl: 'https://api.meta.ai/v1',
    path: '/images/generations',
    auth: { type: 'bearer', envVar: 'META_API_KEY' },
    commands: ['text-to-image'],
    features: ['style-reference'],
    outputs: ['image'],
    body: { model: 'muse-image' },
    bodyMap: { prompt: 'prompt', size: 'resolution' },
    response: { uri: ['data.0.url', 'data.0.b64_json', 'url'] },
    notes: 'Official Meta Model API image endpoint. The video model does not exist in the official API.',
  },
  {
    id: 'http-image-generic',
    name: 'Generic image generation provider',
    vendor: 'generic',
    version: '1.0.0',
    baseUrlEnv: 'AIVS_BRIDGE_IMAGE_BASE_URL',
    path: '/v1/images/generations',
    auth: { type: 'bearer', envVar: 'AIVS_BRIDGE_IMAGE_API_KEY' },
    commands: ['text-to-image', 'image-edit'],
    features: ['negative-prompt', 'seed-control', 'style-reference'],
    outputs: ['image'],
    bodyMap: { prompt: 'prompt', negative_prompt: 'negativePrompt', image: 'imageUri', size: 'resolution' },
    response: { uri: ['data.0.url', 'data.0.b64_json', 'data.0.uri', 'url', 'uri'] },
  },
  {
    id: 'http-tts-generic',
    name: 'Generic text-to-speech provider',
    vendor: 'generic',
    version: '1.0.0',
    baseUrlEnv: 'AIVS_BRIDGE_TTS_BASE_URL',
    path: '/v1/audio/speech',
    auth: { type: 'bearer', envVar: 'AIVS_BRIDGE_TTS_API_KEY' },
    commands: ['voice-generation', 'dialogue'],
    features: ['voice-cloning'],
    outputs: ['audio'],
    bodyMap: { input: 'text', voice: 'voice', language: 'language', speed: 'voice.speed', format: 'target.format' },
    response: { uri: ['uri', 'url', 'audio_url', 'data.url'] },
  },
  {
    id: 'http-stt-generic',
    name: 'Generic speech-to-text provider',
    vendor: 'generic',
    version: '1.0.0',
    baseUrlEnv: 'AIVS_BRIDGE_STT_BASE_URL',
    path: '/v1/audio/transcriptions',
    auth: { type: 'bearer', envVar: 'AIVS_BRIDGE_STT_API_KEY' },
    commands: ['speech-to-text'],
    features: [],
    outputs: ['text'],
    bodyMap: { audio_url: 'audioUri', video_url: 'videoUri', language: 'language' },
    response: { text: ['text', 'transcript', 'data.text'] },
    notes: 'JSON body. Vendors that require multipart upload need a dedicated adapter.',
  },
  {
    id: 'http-music-generic',
    name: 'Generic music and sound provider',
    vendor: 'generic',
    version: '1.0.0',
    baseUrlEnv: 'AIVS_BRIDGE_MUSIC_BASE_URL',
    path: '/v1/music',
    auth: { type: 'bearer', envVar: 'AIVS_BRIDGE_MUSIC_API_KEY' },
    commands: ['music-generation', 'sound-effects'],
    features: ['seed-control', 'async-job'],
    outputs: ['audio'],
    bodyMap: { prompt: 'prompt', duration: 'durationSeconds', seed: 'seed' },
    response: { uri: ['uri', 'url', 'audio_url', 'data.0.url', 'output.url'], jobId: ['id', 'job_id'] },
  },
];
