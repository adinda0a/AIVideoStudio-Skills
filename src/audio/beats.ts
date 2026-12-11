/**
 * Beat detection on decoded PCM samples.
 *
 * The Android app decodes audio with Media3 (or MediaCodec) and hands the
 * samples to this module through the API. The algorithm is a real
 * energy-flux onset detector followed by tempo estimation from the onset
 * intervals; it does not need any network provider.
 */

import type { BeatMarker } from '../timeline/model.js';
import { round } from '../timeline/math.js';
import { SkillError } from '../core/errors.js';

export interface BeatDetectorOptions {
  /** Analysis window length in seconds. Default 0.02 (20 ms). */
  windowSeconds?: number;
  /** A frame is an onset when its energy exceeds the local mean by this factor. */
  threshold?: number;
  minBpm?: number;
  maxBpm?: number;
}

export interface BeatDetectionResult {
  bpm: number;
  beats: BeatMarker[];
  onsetCount: number;
  algorithm: 'energy-flux-v1';
}

const DEFAULTS = {
  windowSeconds: 0.02,
  threshold: 1.35,
  minBpm: 60,
  maxBpm: 190,
};

export function detectBeats(
  samples: ArrayLike<number>,
  sampleRate: number,
  options: BeatDetectorOptions = {},
): BeatDetectionResult {
  const config = { ...DEFAULTS, ...options };
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) {
    throw new SkillError('INVALID_PARAMETERS', 'sampleRate must be at least 8000 Hz.', { sampleRate });
  }
  if (samples.length < sampleRate * 0.5) {
    throw new SkillError('MEDIA_REQUIRED', 'At least 0.5 seconds of audio samples are required for beat detection.', {
      samples: samples.length,
    });
  }

  const windowSize = Math.max(64, Math.round(sampleRate * config.windowSeconds));
  const frameEnergies = energyPerFrame(samples, windowSize);
  const onsets = detectOnsets(frameEnergies, config.threshold);
  if (onsets.length < 2) {
    throw new SkillError('SKILL_FAILED', 'No clear beat was found in the audio. Try a section with drums.', {
      onsetCount: onsets.length,
    });
  }

  const intervals = onsets.slice(1).map((frame, index) => (frame - onsets[index]!) * config.windowSeconds);
  const bpm = estimateTempo(intervals, config.minBpm, config.maxBpm);
  const firstOnset = onsets[0]! * config.windowSeconds;
  const beats = buildBeatGrid(frameEnergies, windowSize / sampleRate, firstOnset, bpm, samples.length / sampleRate);

  return {
    bpm,
    beats,
    onsetCount: onsets.length,
    algorithm: 'energy-flux-v1',
  };
}

function energyPerFrame(samples: ArrayLike<number>, windowSize: number): number[] {
  const frames: number[] = [];
  for (let offset = 0; offset + windowSize <= samples.length; offset += windowSize) {
    let sum = 0;
    for (let i = 0; i < windowSize; i += 1) {
      const value = samples[offset + i]!;
      sum += value * value;
    }
    frames.push(Math.sqrt(sum / windowSize));
  }
  return frames;
}

function detectOnsets(energies: number[], threshold: number): number[] {
  // Positive energy flux: a rise in energy marks the start of a transient.
  const flux = energies.map((value, index) => (index === 0 ? value : Math.max(0, value - energies[index - 1]!)));
  const onsets: number[] = [];
  const history = 12;
  for (let index = 0; index < flux.length; index += 1) {
    const start = Math.max(0, index - history);
    const window = flux.slice(start, index);
    const localMean = window.reduce((sum, value) => sum + value, 0) / Math.max(1, window.length);
    const isPeak = flux[index]! > (flux[index - 1] ?? 0) && flux[index]! >= (flux[index + 1] ?? 0);
    const gate = Math.max(localMean * threshold, 0.004);
    const isOnset = flux[index]! > gate && isPeak;
    // Enforce a minimum gap of 100 ms between onsets.
    if (isOnset && (onsets.length === 0 || index - onsets[onsets.length - 1]! >= 5)) {
      onsets.push(index);
    }
  }
  return onsets;
}

function estimateTempo(intervals: number[], minBpm: number, maxBpm: number): number {
  const valid = intervals
    .filter((interval) => interval > 0.15 && interval < 1.5)
    .map((interval) => {
      let bpm = 60 / interval;
      while (bpm < minBpm) bpm *= 2;
      while (bpm > maxBpm) bpm /= 2;
      return bpm;
    })
    .sort((a, b) => a - b);
  if (valid.length === 0) {
    throw new SkillError('SKILL_FAILED', 'Could not estimate a tempo from the detected onsets.', {});
  }
  const median = valid[Math.floor(valid.length / 2)]!;
  return round(median, 1);
}

function buildBeatGrid(
  energies: number[],
  frameSeconds: number,
  firstOnset: number,
  bpm: number,
  duration: number,
): BeatMarker[] {
  const period = 60 / bpm;
  const beats: BeatMarker[] = [];
  for (let time = firstOnset; time <= duration; time += period) {
    const frame = Math.min(energies.length - 1, Math.max(0, Math.round(time / frameSeconds)));
    const peak = Math.max(...energies.slice(Math.max(0, frame - 2), frame + 3), 0.0001);
    beats.push({ time: round(time), strength: round(Math.min(1, peak), 3) });
  }
  return beats;
}
