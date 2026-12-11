/**
 * A sample project used by the CLI and the web console.
 * One video clip, one audio clip, and one unused asset.
 * No media file is read or written, so nothing is rendered and no user file is touched.
 */

import { createClip, createProject, type Project } from './timeline/model.js';

export function createDemoProject(): Project {
  const project = createProject('Demo AIVideoStudio');
  project.assets = [
    { id: 'asset-main', uri: 'content://media/external/video/1', kind: 'video', duration: 12, width: 1920, height: 1080, hasAudio: true, label: 'Interview take 1' },
    { id: 'asset-broll', uri: 'content://media/external/video/2', kind: 'video', duration: 10, width: 1920, height: 1080, hasAudio: true, label: 'B-roll city' },
    { id: 'asset-music', uri: 'content://media/external/audio/3', kind: 'audio', duration: 30, hasAudio: true, label: 'Music bed' },
  ];
  const main = createClip('asset-main', 0, 8, 'Interview take 1');
  const music = createClip('asset-music', 0, 12, 'Music bed');
  music.volume = 0.6;
  project.tracks[0]!.clips = [main];
  const audioTrack = project.tracks.find((track) => track.kind === 'audio');
  if (audioTrack) audioTrack.clips = [music];
  project.subtitles.cues = [];
  return project;
}
