import express, { Request, Response } from 'express';
import cors from 'cors';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import {
  extractSocialImages,
  isLikelyPhotoOnlyUrl,
  isSocialUrl,
  type ExtractedImageItem,
} from './socialImages.js';

const execFileAsync = promisify(execFile);

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin) || ALLOWED_ORIGINS.includes('*')) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
  })
);
app.use(express.json());

type JobStatus = 'queued' | 'downloading' | 'processing' | 'ready' | 'error';
type MediaFormatType = 'mp4' | 'mp3' | 'm4a';

interface YtDlpFormat {
  url?: string;
  ext?: string;
  height?: number;
  vcodec?: string;
  acodec?: string;
  protocol?: string;
  abr?: number;
  tbr?: number;
  http_headers?: Record<string, string>;
}

interface CachedMediaInfo {
  title: string;
  thumbnail?: string;
  duration?: string;
  extractor: string;
  mediaType: 'video' | 'image';
  images: ExtractedImageItem[];
  formats: YtDlpFormat[];
  expiresAt: number;
}

interface DownloadJob {
  id: string;
  key: string;
  status: JobStatus;
  progress: number;
  stage: string;
  format: MediaFormatType;
  jobDir: string;
  filePath?: string;
  fileName?: string;
  directUrl?: string;
  directHeaders?: Record<string, string>;
  error?: string;
  cleanupTimer?: NodeJS.Timeout;
  listeners: Set<(job: DownloadJob) => void>;
}

const jobs = new Map<string, DownloadJob>();
const jobsByKey = new Map<string, string>();
const infoCache = new Map<string, CachedMediaInfo>();
const inFlightInfo = new Map<string, Promise<CachedMediaInfo>>();
const allowedProxyImages = new Map<string, number>();
const JOB_TTL_MS = 15 * 60 * 1000;
const INFO_CACHE_TTL_MS = 10 * 60 * 1000;

function registerProxyImages(images: ExtractedImageItem[], expiresAt: number) {
  const now = Date.now();
  for (const [key, exp] of allowedProxyImages) {
    if (exp < now) allowedProxyImages.delete(key);
  }
  for (const img of images) {
    allowedProxyImages.set(img.url, expiresAt);
  }
}

const TRACKING_PARAMS = [
  'si',
  'igsh',
  'igshid',
  'fbclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'feature',
];

function normalizeMediaUrl(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.hostname === 'youtu.be') {
      const videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      if (videoId) {
        const canonical = new URL('https://www.youtube.com/watch');
        canonical.searchParams.set('v', videoId);
        return canonical.toString();
      }
    }
    for (const param of TRACKING_PARAMS) {
      parsed.searchParams.delete(param);
    }
    return parsed.toString();
  } catch {
    return raw.trim();
  }
}

function isValidMediaUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatDuration(seconds?: number): string | undefined {
  if (!seconds || !Number.isFinite(seconds)) return undefined;
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function buildYtDlpArgs(
  url: string,
  format: MediaFormatType,
  quality: string,
  outputTemplate: string,
  withProgress = false
): string[] {
  const args: string[] = [
    '-4',
    '--no-playlist',
    '--no-warnings',
    '--socket-timeout',
    '10',
    '--extractor-retries',
    '1',
    '--concurrent-fragments',
    '8',
    '--http-chunk-size',
    '10M',
  ];
  if (withProgress) {
    args.push('--newline');
  }
  args.push('-o', outputTemplate);

  if (format === 'mp3') {
    const bitrate = ['128', '192', '320'].includes(quality) ? quality : '192';
    const audioSelector =
      bitrate === '320'
        ? 'bestaudio'
        : `bestaudio[abr<=${bitrate}]/bestaudio`;
    args.push(
      '-f',
      audioSelector,
      '-x',
      '--audio-format',
      'mp3',
      '--audio-quality',
      `${bitrate}K`,
      '--postprocessor-args',
      'ffmpeg:-threads 0',
      url
    );
  } else if (format === 'm4a') {
    args.push('-f', 'bestaudio[ext=m4a]/bestaudio', url);
  } else {
    const maxHeight = ['360', '480', '720', '1080'].includes(quality) ? quality : '720';
    args.push(
      '-f',
      `best[height<=${maxHeight}][ext=mp4][acodec!=none][vcodec!=none]/bestvideo[height<=${maxHeight}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${maxHeight}][ext=mp4]/best`,
      '--merge-output-format',
      'mp4',
      url
    );
  }

  return args;
}

function getContentType(format: MediaFormatType): string {
  if (format === 'mp3') return 'audio/mpeg';
  if (format === 'm4a') return 'audio/mp4';
  return 'video/mp4';
}

function sanitizeFileName(title: string, ext: string): string {
  const clean = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 80);
  return `${clean || 'media'}.${ext}`;
}

function findDirectStream(
  cached: CachedMediaInfo | undefined,
  format: MediaFormatType,
  quality: string
): { url: string; headers?: Record<string, string>; fileName: string } | null {
  if (!cached || cached.expiresAt < Date.now() || format === 'mp3') {
    return null;
  }

  const isProgressive = (f: YtDlpFormat) =>
    Boolean(f.url) && (f.protocol === 'https' || f.protocol === 'http');

  if (format === 'm4a') {
    const audioCandidates = cached.formats
      .filter(
        (f) =>
          isProgressive(f) &&
          f.ext === 'm4a' &&
          f.vcodec === 'none' &&
          f.acodec &&
          f.acodec !== 'none'
      )
      .sort((a, b) => (b.abr || b.tbr || 0) - (a.abr || a.tbr || 0));

    const match = audioCandidates[0];
    if (!match?.url) return null;
    return {
      url: match.url,
      headers: match.http_headers,
      fileName: sanitizeFileName(cached.title, 'm4a'),
    };
  }

  const maxHeight = Number(['360', '480', '720', '1080'].includes(quality) ? quality : '720');
  const videoCandidates = cached.formats
    .filter(
      (f) =>
        isProgressive(f) &&
        f.ext === 'mp4' &&
        f.vcodec !== 'none' &&
        f.acodec !== 'none' &&
        Boolean(f.vcodec || f.height) &&
        (f.height ?? 0) <= maxHeight
    )
    .sort(
      (a, b) =>
        (b.height || 0) - (a.height || 0) || (b.tbr || 0) - (a.tbr || 0)
    );

  const match = videoCandidates[0];
  if (!match?.url) return null;
  return {
    url: match.url,
    headers: match.http_headers,
    fileName: sanitizeFileName(cached.title, 'mp4'),
  };
}

function notifyJobListeners(job: DownloadJob) {
  for (const listener of job.listeners) {
    listener(job);
  }
}

async function cleanupJob(job: DownloadJob) {
  if (job.cleanupTimer) {
    clearTimeout(job.cleanupTimer);
    job.cleanupTimer = undefined;
  }
  job.listeners.clear();
  jobs.delete(job.id);
  if (jobsByKey.get(job.key) === job.id) {
    jobsByKey.delete(job.key);
  }
  await fs.rm(job.jobDir, { recursive: true, force: true }).catch(() => {});
}

function scheduleJobCleanup(job: DownloadJob) {
  if (job.cleanupTimer) {
    clearTimeout(job.cleanupTimer);
  }
  job.cleanupTimer = setTimeout(() => {
    void cleanupJob(job);
  }, JOB_TTL_MS);
}

app.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

function serializeInfoResponse(entry: CachedMediaInfo) {
  return {
    title: entry.title,
    thumbnail: entry.thumbnail,
    duration: entry.duration,
    extractor: entry.extractor,
    mediaType: entry.mediaType,
    images: entry.images,
  };
}

async function fetchYtDlpMediaInfo(url: string): Promise<CachedMediaInfo> {
  const { stdout } = await execFileAsync(
    'yt-dlp',
    [
      '-4',
      '--dump-single-json',
      '--no-warnings',
      '--no-playlist',
      '--socket-timeout',
      '10',
      '--extractor-retries',
      '1',
      '--extractor-args',
      'youtube:player_skip=webpage,configs',
      url,
    ],
    { maxBuffer: 10 * 1024 * 1024 }
  );

  const data = JSON.parse(stdout);
  const expiresAt = Date.now() + INFO_CACHE_TTL_MS;
  const images: ExtractedImageItem[] = data.thumbnail
    ? [{ url: String(data.thumbnail) }]
    : [];

  return {
    title: data.title || 'Untitled Media',
    thumbnail: data.thumbnail,
    duration: formatDuration(data.duration),
    extractor: data.extractor_key || data.extractor || 'Video',
    mediaType: 'video',
    images,
    formats: Array.isArray(data.formats) ? data.formats : [],
    expiresAt,
  };
}

app.post('/api/media/info', async (req: Request, res: Response) => {
  const rawUrl = String(req.body?.url || '').trim();
  if (!isValidMediaUrl(rawUrl)) {
    res.status(400).json({ error: 'Please provide a valid HTTP/HTTPS URL.' });
    return;
  }
  const url = normalizeMediaUrl(rawUrl);

  const cached = infoCache.get(url);
  if (cached && cached.expiresAt > Date.now()) {
    registerProxyImages(cached.images, cached.expiresAt);
    res.json(serializeInfoResponse(cached));
    return;
  }

  try {
    let pending = inFlightInfo.get(url);
    if (!pending) {
      pending = (async () => {
        let entry: CachedMediaInfo | null = null;

        if (isLikelyPhotoOnlyUrl(url)) {
          const social = await extractSocialImages(url);
          if (social && social.images.length > 0) {
            entry = {
              title: social.title,
              thumbnail: social.images[0].url,
              extractor: social.extractor,
              mediaType: 'image',
              images: social.images,
              formats: [],
              expiresAt: Date.now() + INFO_CACHE_TTL_MS,
            };
          }
        }

        if (!entry) {
          try {
            entry = await fetchYtDlpMediaInfo(url);
          } catch (ytErr) {
            if (isSocialUrl(url)) {
              const social = await extractSocialImages(url);
              if (social && social.images.length > 0) {
                entry = {
                  title: social.title,
                  thumbnail: social.images[0].url,
                  extractor: social.extractor,
                  mediaType: 'image',
                  images: social.images,
                  formats: [],
                  expiresAt: Date.now() + INFO_CACHE_TTL_MS,
                };
              }
            }
            if (!entry) {
              throw ytErr;
            }
          }
        }

        registerProxyImages(entry.images, entry.expiresAt);
        infoCache.set(url, entry);
        return entry;
      })();
      inFlightInfo.set(url, pending);
      pending.finally(() => {
        if (inFlightInfo.get(url) === pending) {
          inFlightInfo.delete(url);
        }
      });
    }

    const entry = await pending;
    res.json(serializeInfoResponse(entry));
  } catch (err) {
    console.error('media info error:', err);
    res.status(500).json({
      error: 'Could not fetch media details. Make sure the link is public and try again.',
    });
  }
});

app.get('/api/media/image', async (req: Request, res: Response) => {
  const imageUrl = String(req.query.url || '').trim();
  const shouldDownload =
    req.query.download === '1' || req.query.download === 'true';
  const requestedName = String(req.query.filename || '').trim();

  if (!isValidMediaUrl(imageUrl)) {
    res.status(400).json({ error: 'Invalid image URL.' });
    return;
  }

  const expiresAt = allowedProxyImages.get(imageUrl);
  if (!expiresAt || expiresAt < Date.now()) {
    res.status(403).json({
      error: 'Image link expired or not authorized. Please fetch media info again.',
    });
    return;
  }

  try {
    const upstream = await fetch(imageUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
      },
      redirect: 'follow',
    });

    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: 'Upstream image is unavailable.' });
      return;
    }

    const rawType = upstream.headers.get('content-type') || 'image/jpeg';
    const contentType = rawType.split(';')[0].trim().toLowerCase();
    if (
      !contentType.startsWith('image/') &&
      contentType !== 'application/octet-stream'
    ) {
      res.status(415).json({ error: 'Upstream URL did not return an image.' });
      return;
    }

    const ext =
      contentType === 'image/png'
        ? 'png'
        : contentType === 'image/webp'
          ? 'webp'
          : contentType === 'image/gif'
            ? 'gif'
            : 'jpg';

    res.setHeader(
      'Content-Type',
      contentType.startsWith('image/') ? contentType : 'image/jpeg'
    );
    res.setHeader('Cache-Control', 'private, max-age=600');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    if (shouldDownload) {
      const baseName = requestedName.replace(/\.(jpg|jpeg|png|webp|gif)$/i, '');
      const fileName = sanitizeFileName(baseName || 'image', ext);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`
      );
    }

    const stream = Readable.fromWeb(
      upstream.body as unknown as NodeReadableStream
    );
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  } catch (err) {
    console.error('image proxy error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to fetch image.' });
    }
  }
});

app.get('/api/media/download', async (req: Request, res: Response) => {
  const url = String(req.query.url || '').trim();
  const format: MediaFormatType =
    req.query.format === 'mp3'
      ? 'mp3'
      : req.query.format === 'm4a'
        ? 'm4a'
        : 'mp4';
  const quality = String(req.query.quality || (format === 'mp3' ? '192' : '720'));

  if (!isValidMediaUrl(url)) {
    res.status(400).json({ error: 'Invalid media URL.' });
    return;
  }

  const jobDir = path.join(os.tmpdir(), `media-${crypto.randomUUID()}`);
  await fs.mkdir(jobDir, { recursive: true });

  const cleanup = async () => {
    await fs.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  };

  const outputTemplate = path.join(jobDir, '%(title).80s.%(ext)s');
  const args = buildYtDlpArgs(url, format, quality, outputTemplate);

  const proc = spawn('yt-dlp', args);
  let stderr = '';
  proc.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  proc.on('error', async (err) => {
    console.error('yt-dlp spawn error:', err);
    await cleanup();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Unable to process this media link right now.' });
    }
  });

  proc.on('close', async (code) => {
    if (code !== 0) {
      console.error('yt-dlp download failed:', stderr.trim());
      await cleanup();
      if (!res.headersSent) {
        res
          .status(500)
          .json({ error: 'Could not download this media. Make sure the link is public and try again.' });
      }
      return;
    }

    try {
      const files = await fs.readdir(jobDir);
      if (files.length === 0) {
        await cleanup();
        if (!res.headersSent) {
          res.status(500).json({ error: 'No output file generated.' });
        }
        return;
      }

      const fileName = files[0];
      const filePath = path.join(jobDir, fileName);
      const stat = await fs.stat(filePath);

      res.setHeader('Content-Type', getContentType(format));
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`
      );

      const stream = createReadStream(filePath);
      stream.on('close', cleanup);
      stream.on('error', cleanup);
      res.on('close', cleanup);
      stream.pipe(res);
    } catch (err) {
      await cleanup();
      if (!res.headersSent) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to stream file.',
        });
      }
    }
  });
});

app.post('/api/media/jobs', async (req: Request, res: Response) => {
  const rawUrl = String(req.body?.url || '').trim();
  const format: MediaFormatType =
    req.body?.format === 'mp3'
      ? 'mp3'
      : req.body?.format === 'm4a'
        ? 'm4a'
        : 'mp4';
  const quality = String(req.body?.quality || (format === 'mp3' ? '192' : '720'));

  if (!isValidMediaUrl(rawUrl)) {
    res.status(400).json({ error: 'Invalid media URL.' });
    return;
  }
  const url = normalizeMediaUrl(rawUrl);
  const jobKey = `${url}|${format}|${quality}`;

  const existingJobId = jobsByKey.get(jobKey);
  if (existingJobId) {
    const existing = jobs.get(existingJobId);
    if (existing && existing.status !== 'error') {
      scheduleJobCleanup(existing);
      res.status(202).json({
        jobId: existing.id,
        status: existing.status,
        progress: existing.progress,
        stage: existing.stage,
      });
      return;
    }
  }

  const id = crypto.randomUUID();
  const jobDir = path.join(os.tmpdir(), `media-${id}`);

  const direct = findDirectStream(infoCache.get(url), format, quality);
  if (direct) {
    const job: DownloadJob = {
      id,
      key: jobKey,
      status: 'ready',
      progress: 100,
      stage: 'Ready! Starting download...',
      format,
      jobDir,
      fileName: direct.fileName,
      directUrl: direct.url,
      directHeaders: direct.headers,
      listeners: new Set(),
    };
    jobs.set(id, job);
    jobsByKey.set(jobKey, id);
    scheduleJobCleanup(job);

    res.status(202).json({
      jobId: job.id,
      status: job.status,
      progress: job.progress,
      stage: job.stage,
    });
    return;
  }

  await fs.mkdir(jobDir, { recursive: true });

  const job: DownloadJob = {
    id,
    key: jobKey,
    status: 'queued',
    progress: 0,
    stage: 'Starting download...',
    format,
    jobDir,
    listeners: new Set(),
  };
  jobs.set(id, job);
  jobsByKey.set(jobKey, id);
  scheduleJobCleanup(job);

  const outputTemplate = path.join(jobDir, '%(title).80s.%(ext)s');
  const args = buildYtDlpArgs(url, format, quality, outputTemplate, true);
  const proc = spawn('yt-dlp', args);

  let stdoutBuffer = '';
  let stderr = '';

  proc.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk.toString();
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || '';

    for (const line of lines) {
      const progressMatch = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
      if (progressMatch) {
        const pct = Math.min(95, Math.max(0, Math.round(Number(progressMatch[1]))));
        const nextProgress = Math.max(job.progress, pct);
        if (job.status !== 'downloading' || nextProgress !== job.progress) {
          job.status = 'downloading';
          job.progress = nextProgress;
          job.stage = 'Downloading media...';
          notifyJobListeners(job);
        }
      } else if (
        line.includes('[Merger]') ||
        line.includes('[ExtractAudio]') ||
        line.includes('[Fixup')
      ) {
        const nextStage =
          format === 'mp3' ? 'Converting to MP3...' : 'Merging video & audio...';
        if (job.status !== 'processing' || job.stage !== nextStage) {
          job.status = 'processing';
          job.progress = Math.max(job.progress, 95);
          job.stage = nextStage;
          notifyJobListeners(job);
        }
      }
    }
  });

  proc.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  proc.on('error', async (err) => {
    console.error('yt-dlp job spawn error:', err);
    job.status = 'error';
    job.error = 'Unable to process this media link right now.';
    notifyJobListeners(job);
    scheduleJobCleanup(job);
  });

  proc.on('close', async (code) => {
    if (code !== 0) {
      console.error('yt-dlp job failed:', stderr.trim());
      job.status = 'error';
      job.error = 'Could not download this media. Make sure the link is public and try again.';
      notifyJobListeners(job);
      scheduleJobCleanup(job);
      return;
    }

    try {
      const files = await fs.readdir(jobDir);
      if (files.length === 0) {
        job.status = 'error';
        job.error = 'No output file generated.';
        notifyJobListeners(job);
        scheduleJobCleanup(job);
        return;
      }

      job.fileName = files[0];
      job.filePath = path.join(jobDir, files[0]);
      job.status = 'ready';
      job.progress = 100;
      job.stage = 'Ready! Starting download...';
      notifyJobListeners(job);
      scheduleJobCleanup(job);
    } catch (err) {
      job.status = 'error';
      job.error = err instanceof Error ? err.message : 'Failed to prepare file.';
      notifyJobListeners(job);
      scheduleJobCleanup(job);
    }
  });

  res.status(202).json({
    jobId: job.id,
    status: job.status,
    progress: job.progress,
    stage: job.stage,
  });
});

app.get('/api/media/jobs/:jobId', (req: Request, res: Response) => {
  const job = jobs.get(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ error: 'Download job not found or expired.' });
    return;
  }

  res.json({
    jobId: job.id,
    status: job.status,
    progress: job.progress,
    stage: job.stage,
    fileName: job.fileName,
    error: job.error,
  });
});

app.get('/api/media/jobs/:jobId/events', (req: Request, res: Response) => {
  const job = jobs.get(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ error: 'Download job not found or expired.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendUpdate = (current: DownloadJob) => {
    const payload = JSON.stringify({
      jobId: current.id,
      status: current.status,
      progress: current.progress,
      stage: current.stage,
      fileName: current.fileName,
      error: current.error,
    });
    res.write(`data: ${payload}\n\n`);
    if (current.status === 'ready' || current.status === 'error') {
      job.listeners.delete(sendUpdate);
      res.end();
    }
  };

  sendUpdate(job);
  if (job.status === 'ready' || job.status === 'error') {
    return;
  }

  job.listeners.add(sendUpdate);
  req.on('close', () => {
    job.listeners.delete(sendUpdate);
  });
});

app.get('/api/media/jobs/:jobId/file', async (req: Request, res: Response) => {
  const job = jobs.get(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ error: 'Download job not found or expired.' });
    return;
  }
  if (job.status !== 'ready' || !job.fileName || (!job.filePath && !job.directUrl)) {
    res.status(409).json({ error: 'File is not ready yet.' });
    return;
  }

  try {
    res.setHeader('Content-Type', getContentType(job.format));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(job.fileName)}`
    );

    if (job.directUrl) {
      const upstream = await fetch(job.directUrl, {
        headers: job.directHeaders,
      });
      if (!upstream.ok || !upstream.body) {
        await cleanupJob(job);
        res.status(502).json({ error: 'Upstream media stream unavailable.' });
        return;
      }

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      const stream = Readable.fromWeb(
        upstream.body as unknown as NodeReadableStream
      );
      const finalize = () => {
        void cleanupJob(job);
      };
      stream.on('close', finalize);
      stream.on('error', finalize);
      res.on('close', finalize);
      stream.pipe(res);
      return;
    }

    const stat = await fs.stat(job.filePath!);
    res.setHeader('Content-Length', String(stat.size));

    const stream = createReadStream(job.filePath!);
    const finalize = () => {
      void cleanupJob(job);
    };
    stream.on('close', finalize);
    stream.on('error', finalize);
    res.on('close', finalize);
    stream.pipe(res);
  } catch (err) {
    await cleanupJob(job);
    if (!res.headersSent) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to stream file.',
      });
    }
  }
});

app.listen(PORT, () => {
  console.log(`Media API listening on port ${PORT}`);
});
