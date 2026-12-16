import express, { Request, Response } from 'express';
import cors from 'cors';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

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

app.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/media/info', async (req: Request, res: Response) => {
  const url = String(req.body?.url || '').trim();
  if (!isValidMediaUrl(url)) {
    res.status(400).json({ error: 'Please provide a valid HTTP/HTTPS URL.' });
    return;
  }

  try {
    const { stdout } = await execFileAsync(
      'yt-dlp',
      ['--dump-single-json', '--no-warnings', '--no-playlist', url],
      { maxBuffer: 10 * 1024 * 1024 }
    );

    const data = JSON.parse(stdout);
    res.json({
      title: data.title || 'Untitled Media',
      thumbnail: data.thumbnail,
      duration: formatDuration(data.duration),
      extractor: data.extractor_key || data.extractor || 'Video',
    });
  } catch (err) {
    console.error('yt-dlp info error:', err);
    res.status(500).json({
      error: 'Could not fetch media details. Make sure the link is public and try again.',
    });
  }
});

app.get('/api/media/download', async (req: Request, res: Response) => {
  const url = String(req.query.url || '').trim();
  const format = req.query.format === 'mp3' ? 'mp3' : 'mp4';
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
  const args: string[] = ['--no-playlist', '--no-warnings', '-o', outputTemplate];

  if (format === 'mp3') {
    const bitrate = ['128', '192', '320'].includes(quality) ? quality : '192';
    args.push(
      '-x',
      '--audio-format',
      'mp3',
      '--audio-quality',
      `${bitrate}K`,
      url
    );
  } else {
    const maxHeight = ['360', '480', '720', '1080'].includes(quality)
      ? quality
      : '720';
    args.push(
      '-f',
      `bestvideo[height<=${maxHeight}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${maxHeight}][ext=mp4]/best`,
      '--merge-output-format',
      'mp4',
      url
    );
  }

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

      res.setHeader(
        'Content-Type',
        format === 'mp3' ? 'audio/mpeg' : 'video/mp4'
      );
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

app.listen(PORT, () => {
  console.log(`Media API listening on port ${PORT}`);
});
