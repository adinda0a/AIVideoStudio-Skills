/**
 * Media asset registry.
 *
 * Every generated or imported file gets a record with real metadata. Files are
 * copied into the library, so a temporary provider URL never becomes the only
 * copy of the media. Records are JSON on disk and survive a restart.
 */

import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, resolve } from 'node:path';
import { SkillError } from '../core/errors.js';
import {
  extensionOf,
  kindFromExtension,
  mimeFromExtension,
  probeMedia,
  type MediaKind,
  type ProbeResult,
} from './probe.js';

export type AssetKind = Exclude<MediaKind, 'other'> | 'other';

export interface AssetSource {
  provider?: string;
  adapterId?: string;
  jobId?: string;
  prompt?: string;
  pageUrl?: string;
}

export interface AssetHistoryEntry {
  at: string;
  action: 'import' | 'download' | 'rename' | 'duplicate' | 'delete' | 'relink' | 'metadata';
  detail?: string;
}

export interface AssetRecord {
  id: string;
  kind: AssetKind;
  label: string;
  fileName: string;
  /** Absolute path of the library copy. */
  path: string;
  mimeType?: string;
  bytes: number;
  sha256: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  fps?: number;
  aspectRatio?: string;
  codec?: string;
  sourceUrl?: string;
  source: AssetSource;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  history: AssetHistoryEntry[];
  /** Metadata the provider claimed, kept next to the probed values. */
  providerMetadata?: Record<string, unknown>;
  thumbnailPath?: string;
}

export interface AddAssetOptions {
  label?: string;
  fileName?: string;
  mimeType?: string;
  sourceUrl?: string;
  source?: AssetSource;
  tags?: string[];
  /** Provider metadata. Probed values win when both exist. */
  metadata?: Record<string, unknown>;
  thumbnailPath?: string;
}

export interface DownloadOptions extends AddAssetOptions {
  headers?: Record<string, string>;
  /** Maximum accepted size in bytes. Default 200 MB. */
  maxBytes?: number;
}

export type AssetErrorCode =
  | 'ASSET_NOT_FOUND'
  | 'INVALID_ASSET'
  | 'ASSET_APPROVAL_REQUIRED'
  | 'DOWNLOAD_FAILED'
  | 'UNSUPPORTED_SOURCE';

export class AssetError extends SkillError {
  readonly assetCode: AssetErrorCode;

  constructor(code: AssetErrorCode, message: string, details?: unknown) {
    super(code as never, message, details);
    this.name = 'AssetError';
    this.assetCode = code;
  }
}

export interface AssetStoreOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  maxBytes?: number;
}

export class MediaAssetStore {
  readonly rootDir: string;
  private readonly recordsDir: string;
  private readonly filesDir: string;
  private readonly fetchImpl: typeof fetch | undefined;
  private readonly clock: () => number;
  private readonly maxBytes: number;
  private ready?: Promise<void>;

  constructor(rootDir: string, options: AssetStoreOptions = {}) {
    this.rootDir = resolve(rootDir);
    this.recordsDir = resolve(this.rootDir, 'records');
    this.filesDir = resolve(this.rootDir, 'files');
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
    this.clock = options.now ?? Date.now;
    this.maxBytes = options.maxBytes ?? 200 * 1024 * 1024;
  }

  private async ensure(): Promise<void> {
    this.ready ??= Promise.all([
      mkdir(this.recordsDir, { recursive: true }),
      mkdir(this.filesDir, { recursive: true }),
    ]).then(() => undefined);
    await this.ready;
  }

  /** Import a file from disk. The original is copied, never moved. */
  async importFile(sourcePath: string, options: AddAssetOptions = {}): Promise<AssetRecord> {
    const absolute = resolve(sourcePath);
    let info;
    try {
      info = await stat(absolute);
    } catch {
      throw new AssetError('INVALID_ASSET', `Cannot read ${absolute}.`, { path: absolute });
    }
    if (!info.isFile()) throw new AssetError('INVALID_ASSET', `${absolute} is not a file.`, { path: absolute });
    if (info.size > this.maxBytes) {
      throw new AssetError('INVALID_ASSET', `File is larger than ${this.maxBytes} bytes.`, { bytes: info.size });
    }
    const bytes = await readFile(absolute);
    return this.addBuffer(bytes, {
      ...options,
      fileName: options.fileName ?? basename(absolute),
    });
  }

  /** Save a buffer as a real library file. */
  async addBuffer(bytes: Buffer, options: AddAssetOptions = {}): Promise<AssetRecord> {
    await this.ensure();
    if (bytes.length === 0) throw new AssetError('INVALID_ASSET', 'The media is empty.', {});
    const probe = probeMedia(bytes, options.fileName ?? options.mimeType ?? '');
    const mimeType = probe.mimeType ?? options.mimeType;
    const extension = chooseExtension(options.fileName, mimeType, probe.kind);
    const id = `asset-${randomUUID().slice(0, 12)}`;
    const fileName = `${id}${extension ? `.${extension}` : ''}`;
    const target = resolve(this.filesDir, fileName);
    await writeFile(target, bytes);
    const now = new Date(this.clock()).toISOString();
    const record: AssetRecord = {
      id,
      kind: probe.kind,
      label: options.label ?? stripExtension(options.fileName ?? `Asset ${id.slice(-4)}`),
      fileName,
      path: target,
      ...(mimeType ? { mimeType } : {}),
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      ...(probe.width !== undefined ? { width: probe.width } : {}),
      ...(probe.height !== undefined ? { height: probe.height } : {}),
      ...(probe.durationSeconds !== undefined ? { durationSeconds: probe.durationSeconds } : {}),
      ...(probe.fps !== undefined ? { fps: probe.fps } : {}),
      ...(probe.codec !== undefined ? { codec: probe.codec } : {}),
      ...(probe.width && probe.height ? { aspectRatio: aspectRatioOf(probe.width, probe.height) } : {}),
      ...(options.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
      source: { ...(options.source ?? {}) },
      tags: [...(options.tags ?? [])],
      createdAt: now,
      updatedAt: now,
      history: [{ at: now, action: options.sourceUrl ? 'download' : 'import', detail: `Saved ${bytes.length} bytes.` }],
      ...(options.metadata ? { providerMetadata: options.metadata } : {}),
      ...(options.thumbnailPath ? { thumbnailPath: options.thumbnailPath } : {}),
    };
    await this.save(record);
    return record;
  }

  /**
   * Download a provider URL or decode a data URI. The result is always a real
   * library file, so the app can reopen it after a restart.
   */
  async download(url: string, options: DownloadOptions = {}): Promise<AssetRecord> {
    const trimmed = url.trim();
    if (trimmed.startsWith('data:')) {
      const parsed = decodeDataUri(trimmed);
      return this.addBuffer(parsed.bytes, {
        ...options,
        mimeType: options.mimeType ?? parsed.mimeType,
        fileName: options.fileName ?? `download.${extensionForMime(parsed.mimeType)}`,
        sourceUrl: undefined,
      });
    }
    if (!/^https?:\/\//i.test(trimmed) && !/^file:/i.test(trimmed)) {
      throw new AssetError('UNSUPPORTED_SOURCE', `Only http(s) URLs and data URIs can be downloaded: ${trimmed.slice(0, 80)}`, {
        url: trimmed.slice(0, 200),
      });
    }
    if (trimmed.startsWith('file:')) {
      return this.importFile(new URL(trimmed).pathname, options);
    }
    if (!this.fetchImpl) {
      throw new AssetError('DOWNLOAD_FAILED', 'No fetch implementation is available.', {});
    }
    let response: Response;
    try {
      response = await this.fetchImpl(trimmed, {
        headers: { accept: '*/*', ...(options.headers ?? {}) },
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      throw new AssetError('DOWNLOAD_FAILED', `Cannot download the asset: ${error instanceof Error ? error.message : String(error)}`, {
        url: trimmed,
      });
    }
    if (!response.ok) {
      throw new AssetError('DOWNLOAD_FAILED', `The media URL answered HTTP ${response.status}.`, {
        status: response.status,
        url: trimmed,
      });
    }
    const declared = Number(response.headers.get('content-length') ?? '0');
    if (declared > (options.maxBytes ?? this.maxBytes)) {
      throw new AssetError('DOWNLOAD_FAILED', `The media is larger than the limit (${declared} bytes).`, {
        bytes: declared,
      });
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > (options.maxBytes ?? this.maxBytes)) {
      throw new AssetError('DOWNLOAD_FAILED', `The media is larger than the limit (${bytes.length} bytes).`, {
        bytes: bytes.length,
      });
    }
    const contentType = response.headers.get('content-type')?.split(';')[0]?.trim();
    const fileName =
      options.fileName ??
      (basename(new URL(trimmed).pathname) || `download.${extensionForMime(contentType ?? '')}`);
    return this.addBuffer(bytes, {
      ...options,
      fileName,
      ...(contentType && !contentType.includes('octet-stream') ? { mimeType: contentType } : {}),
      sourceUrl: trimmed,
    });
  }

  async get(assetId: string): Promise<AssetRecord> {
    const record = await this.find(assetId);
    if (!record) throw new AssetError('ASSET_NOT_FOUND', `Asset "${assetId}" does not exist.`, { assetId });
    return record;
  }

  async find(assetId: string): Promise<AssetRecord | undefined> {
    if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(assetId)) return undefined;
    try {
      return JSON.parse(await readFile(resolve(this.recordsDir, `${assetId}.json`), 'utf8')) as AssetRecord;
    } catch {
      return undefined;
    }
  }

  async list(limit = 100): Promise<AssetRecord[]> {
    await this.ensure();
    let names: string[];
    try {
      names = await readdir(this.recordsDir);
    } catch {
      return [];
    }
    const records: AssetRecord[] = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const record = await this.find(name.slice(0, -'.json'.length));
      if (record) records.push(record);
    }
    records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return records.slice(0, Math.max(1, limit));
  }

  /** Search labels, prompts, providers and tags. */
  async search(query: string, limit = 50): Promise<AssetRecord[]> {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return this.list(limit);
    const all = await this.list(1000);
    return all
      .filter((record) =>
        [record.label, record.kind, record.mimeType ?? '', record.source.prompt ?? '', record.source.provider ?? '', ...record.tags]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
      .slice(0, Math.max(1, limit));
  }

  async rename(assetId: string, label: string): Promise<AssetRecord> {
    const record = await this.get(assetId);
    const trimmed = label.trim();
    if (trimmed.length === 0) throw new AssetError('INVALID_ASSET', 'The new name is empty.', { assetId });
    const previous = record.label;
    record.label = trimmed;
    this.touch(record, 'rename', `"${previous}" -> "${trimmed}"`);
    return this.save(record);
  }

  async duplicate(assetId: string, label?: string): Promise<AssetRecord> {
    const record = await this.get(assetId);
    const bytes = await readFile(record.path);
    return this.addBuffer(bytes, {
      label: label ?? `${record.label} copy`,
      fileName: record.fileName,
      ...(record.mimeType ? { mimeType: record.mimeType } : {}),
      ...(record.sourceUrl ? { sourceUrl: record.sourceUrl } : {}),
      source: { ...record.source },
      tags: [...record.tags],
      ...(record.providerMetadata ? { metadata: record.providerMetadata } : {}),
    });
  }

  /** Delete a record and its library file. Needs explicit approval. */
  async delete(assetId: string, options: { approved?: boolean } = {}): Promise<{ deleted: string; file: boolean }> {
    const record = await this.get(assetId);
    if (options.approved !== true) {
      throw new AssetError('ASSET_APPROVAL_REQUIRED', `Deleting "${record.label}" needs approval.`, { assetId });
    }
    let file = false;
    try {
      await unlink(record.path);
      file = true;
    } catch {
      file = false;
    }
    await unlink(resolve(this.recordsDir, `${record.id}.json`)).catch(() => undefined);
    return { deleted: record.id, file };
  }

  /** Point a record at a new file, for example after the user moved it. */
  async relink(assetId: string, newPath: string): Promise<AssetRecord> {
    const record = await this.get(assetId);
    const absolute = resolve(newPath);
    const info = await stat(absolute).catch(() => undefined);
    if (!info?.isFile()) throw new AssetError('INVALID_ASSET', `Cannot read ${absolute}.`, { path: absolute });
    record.path = absolute;
    record.bytes = info.size;
    this.touch(record, 'relink', absolute);
    return this.save(record);
  }

  /** Assets whose library file is missing. */
  async missing(): Promise<AssetRecord[]> {
    const records = await this.list(1000);
    const result: AssetRecord[] = [];
    for (const record of records) {
      const info = await stat(record.path).catch(() => undefined);
      if (!info?.isFile()) result.push(record);
    }
    return result;
  }

  /** Validate that an asset record and its file are intact. */
  async validate(assetId: string): Promise<{ valid: boolean; issues: string[]; record?: AssetRecord }> {
    return this.validateAsset(assetId);
  }
  async validateAsset(assetId: string): Promise<{ valid: boolean; issues: string[]; record?: AssetRecord }> {
    const record = await this.find(assetId);
    if (!record) return { valid: false, issues: [`Asset ${assetId} not found.`] };
    const issues: string[] = [];
    const info = await stat(record.path).catch(() => undefined);
    if (!info?.isFile()) issues.push('Library file is missing.');
    else {
      if (info.size !== record.bytes) issues.push(`Size mismatch: ${info.size} vs ${record.bytes}.`);
      const bytes = await readFile(record.path).catch(() => undefined);
      if (bytes) {
        const hash = createHash('sha256').update(bytes).digest('hex');
        if (hash !== record.sha256) issues.push('SHA-256 mismatch: file changed.');
        const probe = probeMedia(bytes, record.fileName);
        if (record.mimeType && probe.mimeType && probe.mimeType !== record.mimeType) {
          issues.push(`MIME mismatch: ${probe.mimeType} vs ${record.mimeType}.`);
        }
        if (record.kind !== 'other' && probe.kind !== 'other' && probe.kind !== record.kind) {
          issues.push(`Kind mismatch: ${probe.kind} vs ${record.kind}.`);
        }
      } else {
        issues.push('Cannot read library file.');
      }
    }
    if (!record.id || !record.path) issues.push('Record is incomplete.');
    return { valid: issues.length === 0, issues, record };
  }
  async checkIntegrity(assetId: string): Promise<{ valid: boolean; issues: string[] }> {
    const result = await this.validateAsset(assetId);
    return { valid: result.valid, issues: result.issues };
  }
  async integrityCheck(assetId: string): Promise<{ valid: boolean; issues: string[] }> {
    return this.checkIntegrity(assetId);
  }
  async verify(assetId: string): Promise<{ valid: boolean; issues: string[] }> {
    return this.checkIntegrity(assetId);
  }
  async exists(assetId: string): Promise<boolean> {
    const record = await this.find(assetId);
    if (!record) return false;
    const info = await stat(record.path).catch(() => undefined);
    return info?.isFile() === true;
  }
  async fileExists(assetId: string): Promise<boolean> {
    return this.exists(assetId);
  }
  async findDuplicates(): Promise<Array<{ sha256: string; assetIds: string[] }>> {
    const all = await this.list(1000);
    const groups = new Map<string, string[]>();
    for (const record of all) {
      const list = groups.get(record.sha256) ?? [];
      list.push(record.id);
      groups.set(record.sha256, list);
    }
    return [...groups.entries()]
      .filter(([, ids]) => ids.length > 1)
      .map(([sha256, assetIds]) => ({ sha256, assetIds }));
  }
  async duplicates(): Promise<Array<{ sha256: string; assetIds: string[] }>> {
    return this.findDuplicates();
  }
  async recover(assetId: string): Promise<AssetRecord> {
    const record = await this.get(assetId);
    const info = await stat(record.path).catch(() => undefined);
    if (info?.isFile()) return record;
    if (!record.sourceUrl) {
      throw new AssetError('ASSET_NOT_FOUND', `Asset ${assetId} cannot be recovered: no source URL.`, { assetId });
    }
    return this.download(record.sourceUrl, {
      label: record.label,
      ...(record.mimeType ? { mimeType: record.mimeType } : {}),
      source: { ...record.source },
      tags: [...record.tags],
      ...(record.providerMetadata ? { metadata: record.providerMetadata } : {}),
    });
  }
  async recoverAsset(assetId: string): Promise<AssetRecord> {
    return this.recover(assetId);
  }
  async repair(assetId: string): Promise<AssetRecord> {
    return this.recover(assetId);
  }

  async history(assetId: string): Promise<AssetHistoryEntry[]> {
    return (await this.get(assetId)).history;
  }

  /** Delete records whose files are gone. Needs approval. */
  async removeMissing(options: { approved?: boolean } = {}): Promise<string[]> {
    if (options.approved !== true) {
      throw new AssetError('ASSET_APPROVAL_REQUIRED', 'Removing missing asset records needs approval.', {});
    }
    const missing = await this.missing();
    for (const record of missing) {
      await unlink(resolve(this.recordsDir, `${record.id}.json`)).catch(() => undefined);
    }
    return missing.map((record) => record.id);
  }

  pathFor(assetId: string): string {
    return resolve(this.filesDir, `${assetId}.json`);
  }

  private async save(record: AssetRecord): Promise<AssetRecord> {
    await this.ensure();
    record.updatedAt = new Date(this.clock()).toISOString();
    const target = resolve(this.recordsDir, `${record.id}.json`);
    const temporary = `${target}.tmp`;
    await writeFile(temporary, JSON.stringify(record, null, 2), 'utf8');
    await rename(temporary, target);
    return record;
  }

  private touch(record: AssetRecord, action: AssetHistoryEntry['action'], detail?: string): void {
    record.history.push({
      at: new Date(this.clock()).toISOString(),
      action,
      ...(detail ? { detail } : {}),
    });
  }
}

export function decodeDataUri(uri: string): { bytes: Buffer; mimeType: string } {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(uri);
  if (!match) throw new AssetError('UNSUPPORTED_SOURCE', 'The data URI is malformed.', {});
  const mimeType = match[1] ?? 'application/octet-stream';
  const payload = match[3] ?? '';
  const bytes = match[2] ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8');
  if (bytes.length === 0) throw new AssetError('INVALID_ASSET', 'The data URI has no bytes.', {});
  return { bytes, mimeType };
}

export function aspectRatioOf(width: number, height: number): string {
  const divisor = gcd(Math.round(width), Math.round(height));
  if (divisor === 0) return `${width}:${height}`;
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function stripExtension(name: string): string {
  const extension = extname(name);
  return extension.length > 0 ? name.slice(0, -extension.length) : name;
}

function chooseExtension(fileName: string | undefined, mimeType: string | undefined, kind: MediaKind): string {
  const fromUrl = fileName ? extensionOf(fileName) : '';
  if (fromUrl.length > 0) return fromUrl;
  const fromMime = extensionForMime(mimeType ?? '');
  if (fromMime.length > 0) return fromMime;
  return kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : kind === 'image' ? 'png' : '';
}

export function extensionForMime(mimeType: string): string {
  const map: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/wav': 'wav',
    'audio/ogg': 'ogg',
  };
  return map[mimeType] ?? '';
}

export { kindFromExtension, mimeFromExtension, probeMedia };
export type { ProbeResult };
