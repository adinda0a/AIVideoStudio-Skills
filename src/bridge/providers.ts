/**
 * Presets for real, documented provider APIs.
 *
 * Every entry below follows the vendor's public documentation and needs only
 * an environment variable to become usable. A preset is NOT a claim that the
 * integration works: the provider is NOT VERIFIED until a real request
 * succeeds. Each entry names what it supports, what it does not, and its
 * documented limits.
 *
 * Sources (checked December 2026):
 * - Runway: docs.dev.runwayml.com/api
 * - Luma: docs.lumalabs.ai/reference/creategeneration
 * - Replicate: replicate.com/docs/reference/api
 * - OpenAI images: platform.openai.com/docs/api-reference/images
 * - OpenAI speech: platform.openai.com/docs/api-reference/audio
 * - ElevenLabs: elevenlabs.io/docs/api-reference/text-to-speech/convert
 * - Deepgram: developers.deepgram.com/reference/speech-to-text-api/listen
 *
 * Not preset on purpose:
 * - Meta Muse Video: no official public video endpoint was found.
 * - fal.ai queue: the status URL needs the model path and the current adapter
 *   only fills {jobId}. Add a dedicated path template before claiming support.
 * - Stability AI and OpenAI image edits/transcriptions: they need multipart
 *   upload, which the JSON adapter does not send.
 * - Suno and similar music services: no stable public API contract.
 */

import type { HttpAdapterConfig } from './adapters/http.js';

const ASYNC_NOTE =
  'Asynchronous vendor: the create call returns a job id. The job runner polls the documented status endpoint.';

export const REAL_PROVIDER_PRESETS: HttpAdapterConfig[] = [
  {
    id: 'openai-image',
    name: 'OpenAI image generation',
    vendor: 'OpenAI',
    version: '1.0.0',
    docsUrl: 'https://platform.openai.com/docs/api-reference/images',
    baseUrl: 'https://api.openai.com/v1',
    path: '/images/generations',
    auth: { type: 'bearer', envVar: 'OPENAI_API_KEY' },
    commands: ['text-to-image', 'image-edit'],
    features: ['style-reference'],
    outputs: ['image'],
    body: { model: 'gpt-image-1', size: '1024x1024' },
    bodyMap: { prompt: 'prompt', size: 'extras.size' },
    response: {
      uri: ['data.0.url', 'data.0.uri'],
      b64: ['data.0.b64_json'],
      b64MimeType: 'image/png',
    },
    healthPath: '/models',
    pricing: { usdPerRequest: 0.04, currency: 'USD' },
    notes:
      'GPT-image models return base64; the adapter turns it into a data URI. image-edit needs multipart upload, so only text-to-image is sent correctly. Size is fixed unless extras.size is set.',
  },
  {
    id: 'openai-tts',
    name: 'OpenAI text to speech',
    vendor: 'OpenAI',
    version: '1.0.0',
    docsUrl: 'https://platform.openai.com/docs/api-reference/audio/createSpeech',
    baseUrl: 'https://api.openai.com/v1',
    path: '/audio/speech',
    auth: { type: 'bearer', envVar: 'OPENAI_API_KEY' },
    commands: ['voice-generation', 'dialogue'],
    features: ['voice-cloning'],
    outputs: ['audio'],
    body: { model: 'tts-1', response_format: 'mp3', voice: 'alloy' },
    bodyMap: { input: 'text', voice: 'voice.voiceId', speed: 'voice.speed' },
    binary: true,
    binaryMime: 'audio/mpeg',
    healthPath: '/models',
    pricing: { usdPerThousandCharacters: 0.015, currency: 'USD' },
    notes: 'Returns raw MP3 bytes. The adapter stores them as a data URI; the asset store decodes it to a file.',
  },
  {
    id: 'elevenlabs-tts',
    name: 'ElevenLabs text to speech',
    vendor: 'ElevenLabs',
    version: '1.0.0',
    docsUrl: 'https://elevenlabs.io/docs/api-reference/text-to-speech/convert',
    baseUrl: 'https://api.elevenlabs.io',
    pathEnv: 'AIVS_ELEVENLABS_PATH',
    path: '/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM',
    auth: { type: 'header', headerName: 'xi-api-key', envVar: 'ELEVENLABS_API_KEY' },
    commands: ['voice-generation', 'dialogue'],
    features: ['voice-cloning', 'seed-control'],
    outputs: ['audio'],
    body: { model_id: 'eleven_multilingual_v2', output_format: 'mp3_44100_128' },
    bodyMap: { text: 'text', seed: 'seed' },
    binary: true,
    binaryMime: 'audio/mpeg',
    healthPath: '/v1/user',
    notes:
      'AIVS_ELEVENLABS_PATH selects the voice, for example /v1/text-to-speech/<voiceId>. output_format is a query parameter in the vendor API; the body value here is only a hint.',
  },
  {
    id: 'deepgram-stt',
    name: 'Deepgram speech to text',
    vendor: 'Deepgram',
    version: '1.0.0',
    docsUrl: 'https://developers.deepgram.com/reference/speech-to-text-api/listen',
    baseUrl: 'https://api.deepgram.com',
    path: '/v1/listen?model=nova-3&smart_format=true&punctuate=true',
    auth: { type: 'header', headerName: 'authorization', envVar: 'DEEPGRAM_API_KEY', prefix: 'Token' },
    commands: ['speech-to-text'],
    features: [],
    outputs: ['text'],
    bodyMap: { url: 'audioUri', language: 'language' },
    response: {
      text: ['results.channels.0.alternatives.0.transcript'],
      durationSeconds: ['metadata.duration'],
    },
    healthPath: '/v1/auth/token',
    notes: 'Sends a JSON body with the media URL. Local files must be reachable by the provider as an HTTPS URL.',
  },
  {
    id: 'replicate-image',
    name: 'Replicate image model',
    vendor: 'Replicate',
    version: '1.0.0',
    docsUrl: 'https://replicate.com/docs/reference/api',
    baseUrl: 'https://api.replicate.com',
    path: '/v1/predictions',
    auth: { type: 'bearer', envVar: 'REPLICATE_API_TOKEN' },
    commands: ['text-to-image', 'image-edit', 'image-enhancement', 'background-removal'],
    features: ['seed-control', 'style-reference', 'negative-prompt', 'async-job', 'webhook'],
    outputs: ['image'],
    bodyMap: {
      'input.prompt': 'prompt',
      'input.negative_prompt': 'negativePrompt',
      'input.image': 'imageUri',
      'input.aspect_ratio': 'aspectRatio',
      'input.seed': 'seed',
    },
    bodyEnv: { version: 'REPLICATE_IMAGE_MODEL_VERSION' },
    response: { uri: ['output.0', 'output.0.url', 'output'], jobId: ['id'] },
    poll: {
      statusPath: '/v1/predictions/{jobId}',
      statusPathInBody: 'status',
      workingValues: ['starting', 'processing'],
      successValues: ['succeeded'],
      failureValues: ['failed', 'canceled'],
      uriPaths: ['output.0', 'output.0.url', 'output'],
      progressPath: 'metrics.progress',
      cancel: { path: '/v1/predictions/{jobId}/cancel', method: 'POST' },
      webhookField: 'webhook',
    },
    healthPath: '/v1/account',
    notes:
      'Set REPLICATE_IMAGE_MODEL_VERSION to a pinned version string (owner/model:hash). Output files may require the same bearer token to download.',
    ...{ async: true },
  },
  {
    id: 'replicate-video',
    name: 'Replicate video model',
    vendor: 'Replicate',
    version: '1.0.0',
    docsUrl: 'https://replicate.com/docs/reference/api',
    baseUrl: 'https://api.replicate.com',
    path: '/v1/predictions',
    auth: { type: 'bearer', envVar: 'REPLICATE_API_TOKEN' },
    commands: ['text-to-video', 'image-to-video'],
    features: ['seed-control', 'negative-prompt', 'async-job', 'webhook'],
    outputs: ['video'],
    bodyMap: {
      'input.prompt': 'prompt',
      'input.negative_prompt': 'negativePrompt',
      'input.image': 'imageUri',
      'input.duration': 'durationSeconds',
      'input.aspect_ratio': 'aspectRatio',
      'input.seed': 'seed',
    },
    bodyEnv: { version: 'REPLICATE_VIDEO_MODEL_VERSION' },
    response: { uri: ['output.0', 'output.0.url', 'output'], jobId: ['id'] },
    poll: {
      statusPath: '/v1/predictions/{jobId}',
      statusPathInBody: 'status',
      workingValues: ['starting', 'processing'],
      successValues: ['succeeded'],
      failureValues: ['failed', 'canceled'],
      uriPaths: ['output.0', 'output.0.url', 'output'],
      progressPath: 'metrics.progress',
      cancel: { path: '/v1/predictions/{jobId}/cancel', method: 'POST' },
      webhookField: 'webhook',
    },
    jobTimeoutSeconds: 900,
    healthPath: '/v1/account',
    notes:
      'Set REPLICATE_VIDEO_MODEL_VERSION to a pinned version string. Input names differ per model; edit bodyMap for the chosen model.',
    ...{ async: true },
  },
  {
    id: 'runway-video',
    name: 'Runway video generation',
    vendor: 'Runway',
    version: '1.0.0',
    docsUrl: 'https://docs.dev.runwayml.com/api',
    baseUrl: 'https://api.dev.runwayml.com',
    path: '/v1/text_to_video',
    pathEnv: 'AIVS_RUNWAY_PATH',
    headers: { 'x-runway-version': '2024-11-06' },
    auth: { type: 'bearer', envVar: 'RUNWAY_API_KEY' },
    commands: ['text-to-video', 'image-to-video'],
    features: ['seed-control', 'async-job'],
    outputs: ['video'],
    body: { model: 'gen4_turbo' },
    bodyMap: {
      promptText: 'prompt',
      promptImage: 'imageUri',
      duration: 'durationSeconds',
      ratio: 'aspectRatio',
      seed: 'seed',
    },
    response: { jobId: ['id'] },
    poll: {
      statusPath: '/v1/tasks/{jobId}',
      statusPathInBody: 'status',
      workingValues: ['PENDING', 'THROTTLED', 'RUNNING'],
      successValues: ['SUCCEEDED'],
      failureValues: ['FAILED', 'CANCELLED'],
      uriPaths: ['output.0', 'output.0.url', 'output'],
      progressPath: 'progress',
    },
    jobTimeoutSeconds: 900,
    notes:
      'AIVS_RUNWAY_PATH selects the endpoint, for example /v1/image_to_video. Model fields differ per model; the default body targets gen4_turbo.',
    ...{ async: true },
  },
  {
    id: 'luma-video',
    name: 'Luma Dream Machine video',
    vendor: 'Luma',
    version: '1.0.0',
    docsUrl: 'https://docs.lumalabs.ai/reference/creategeneration',
    baseUrl: 'https://api.lumalabs.ai/dream-machine/v1',
    path: '/generations/video',
    auth: { type: 'bearer', envVar: 'LUMA_API_KEY' },
    commands: ['text-to-video'],
    features: ['seed-control', 'async-job', 'webhook'],
    outputs: ['video'],
    bodyMap: { prompt: 'prompt', aspect_ratio: 'aspectRatio', model: 'extras.model' },
    response: { jobId: ['id'] },
    poll: {
      statusPath: '/generations/{jobId}',
      statusPathInBody: 'state',
      workingValues: ['queued', 'dreaming'],
      successValues: ['completed'],
      failureValues: ['failed'],
      uriPaths: ['assets.video'],
      webhookField: 'callback_url',
    },
    jobTimeoutSeconds: 900,
    notes:
      'Preset for text-to-video only. Image-to-video needs Luma keyframes, which the current body map cannot express. Duration is vendor-specific.',
    ...{ async: true },
  },
];

export const PROVIDER_ENV_VARS: Record<string, string> = {
  'openai-image': 'OPENAI_API_KEY',
  'openai-tts': 'OPENAI_API_KEY',
  'elevenlabs-tts': 'ELEVENLABS_API_KEY',
  'deepgram-stt': 'DEEPGRAM_API_KEY',
  'replicate-image': 'REPLICATE_API_TOKEN + REPLICATE_IMAGE_MODEL_VERSION',
  'replicate-video': 'REPLICATE_API_TOKEN + REPLICATE_VIDEO_MODEL_VERSION',
  'runway-video': 'RUNWAY_API_KEY',
  'luma-video': 'LUMA_API_KEY',
};

export { ASYNC_NOTE };
