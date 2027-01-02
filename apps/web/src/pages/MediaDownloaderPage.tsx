import { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Loader2, Music, Video, WifiOff } from 'lucide-react';
import JSZip from 'jszip';
import { ToolLayout } from '../components/ToolLayout';

interface DownloadJobState {
  jobId: string;
  status: 'queued' | 'downloading' | 'processing' | 'ready' | 'error';
  progress: number;
  stage: string;
  error?: string;
}

interface MediaFormat {
  id: string;
  label: string;
  type: 'mp4' | 'mp3';
  ext: string;
}

interface ExtractedImageItem {
  url: string;
  ext?: string;
}

interface MediaInfoResponse {
  title: string;
  thumbnail?: string;
  duration?: string;
  extractor?: string;
  mediaType?: 'video' | 'image';
  images?: ExtractedImageItem[];
  formats?: MediaFormat[];
}

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ||
  'http://localhost:3001';

export function MediaDownloaderPage() {
  const [url, setUrl] = useState('');
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [info, setInfo] = useState<MediaInfoResponse | null>(null);
  const [selectedType, setSelectedType] = useState<'mp4' | 'm4a' | 'mp3' | 'image'>('mp4');
  const [selectedQuality, setSelectedQuality] = useState('720');
  const [error, setError] = useState<string | null>(null);
  const [downloadJob, setDownloadJob] = useState<DownloadJobState | null>(null);
  const [downloadingImages, setDownloadingImages] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const lastFetchedUrlRef = useRef<string>('');
  const infoAbortRef = useRef<AbortController | null>(null);

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const isDownloading =
    downloadingImages ||
    (downloadJob !== null &&
      (downloadJob.status === 'queued' ||
        downloadJob.status === 'downloading' ||
        downloadJob.status === 'processing'));

  const stopEvents = () => {
    if (eventSourceRef.current !== null) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopEvents();
      infoAbortRef.current?.abort();
    };
  }, []);

  const triggerDirectUrlDownload = (downloadUrl: string) => {
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const triggerFileDownload = (jobId: string) => {
    triggerDirectUrlDownload(
      `${API_BASE}/api/media/jobs/${encodeURIComponent(jobId)}/file`
    );
  };

  const getProxyImageUrl = (
    imageUrl: string,
    download = false,
    filename?: string
  ) => {
    const params = new URLSearchParams({ url: imageUrl });
    if (download) params.set('download', '1');
    if (filename) params.set('filename', filename);
    return `${API_BASE}/api/media/image?${params.toString()}`;
  };

  const prewarmJob = async (
    targetUrl: string,
    format: 'mp4' | 'm4a' | 'mp3',
    quality: string
  ) => {
    try {
      await fetch(`${API_BASE}/api/media/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl, format, quality }),
      });
    } catch {
      // Background pre-warm is best-effort
    }
  };

  const fetchInfoForUrl = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed || isOffline) return;

    infoAbortRef.current?.abort();
    const controller = new AbortController();
    infoAbortRef.current = controller;

    lastFetchedUrlRef.current = trimmed;
    setLoadingInfo(true);
    setError(null);
    setInfo(null);

    try {
      const res = await fetch(`${API_BASE}/api/media/info`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
        signal: controller.signal,
      });

      const data = (await res.json()) as MediaInfoResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch media info.');
      }
      setInfo(data);
      if (data.mediaType === 'image') {
        setSelectedType('image');
        setSelectedQuality('best');
      } else {
        const nextType = selectedType === 'image' ? 'mp4' : selectedType;
        const nextQuality = selectedType === 'image' ? '720' : selectedQuality;
        if (selectedType === 'image') {
          setSelectedType('mp4');
          setSelectedQuality('720');
        }
        void prewarmJob(trimmed, nextType, nextQuality);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      lastFetchedUrlRef.current = '';
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the media server. Please try again in a few seconds.'
      );
    } finally {
      if (infoAbortRef.current === controller) {
        setLoadingInfo(false);
      }
    }
  };

  useEffect(() => {
    const trimmed = url.trim();
    if (!trimmed || isOffline || trimmed === lastFetchedUrlRef.current) {
      return;
    }
    let isValidHttp = false;
    try {
      const parsed = new URL(trimmed);
      isValidHttp =
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        Boolean(parsed.hostname);
    } catch {
      isValidHttp = false;
    }
    if (!isValidHttp) return;

    const timer = window.setTimeout(() => {
      void fetchInfoForUrl(trimmed);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [url, isOffline]);

  const handleFetchInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetchInfoForUrl(url);
  };

  const handleDownloadSingleImage = (img: ExtractedImageItem, index?: number) => {
    const base = (info?.title || 'image')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .trim()
      .slice(0, 60);
    const name = index !== undefined ? `${base || 'image'}-${index + 1}` : base || 'image';
    triggerDirectUrlDownload(getProxyImageUrl(img.url, true, name));
  };

  const handleDownloadImages = async (images: ExtractedImageItem[], title?: string) => {
    if (images.length === 0) return;
    if (images.length === 1) {
      handleDownloadSingleImage(images[0]);
      return;
    }

    setDownloadingImages(true);
    setError(null);
    try {
      const zip = new JSZip();
      const baseTitle =
        (title || 'images')
          .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
          .trim()
          .slice(0, 50) || 'images';

      await Promise.all(
        images.map(async (img, idx) => {
          const res = await fetch(getProxyImageUrl(img.url, false));
          if (!res.ok) {
            throw new Error(`Failed to download image ${idx + 1}.`);
          }
          const contentType = res.headers.get('content-type') || '';
          const ext = contentType.includes('png')
            ? 'png'
            : contentType.includes('webp')
              ? 'webp'
              : img.ext || 'jpg';
          const blob = await res.blob();
          zip.file(`${baseTitle}-${idx + 1}.${ext}`, blob);
        })
      );

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const blobUrl = URL.createObjectURL(zipBlob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${baseTitle}-images.zip`;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to bundle images into ZIP.'
      );
    } finally {
      setDownloadingImages(false);
    }
  };

  const handleDownload = async () => {
    if (!url.trim() || isDownloading) return;

    if (selectedType === 'image') {
      const images =
        info?.images && info.images.length > 0
          ? info.images
          : info?.thumbnail
            ? [{ url: info.thumbnail }]
            : [];
      if (images.length > 0) {
        await handleDownloadImages(images, info?.title);
        return;
      }

      setDownloadingImages(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/api/media/info`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: url.trim() }),
        });
        const data = (await res.json()) as MediaInfoResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Failed to fetch media info.');
        }
        setInfo(data);
        const fetchedImages =
          data.images && data.images.length > 0
            ? data.images
            : data.thumbnail
              ? [{ url: data.thumbnail }]
              : [];
        if (fetchedImages.length === 0) {
          throw new Error('No downloadable images found for this post.');
        }
        setDownloadingImages(false);
        await handleDownloadImages(fetchedImages, data.title);
      } catch (err) {
        setDownloadingImages(false);
        setError(
          err instanceof Error ? err.message : 'Could not download images.'
        );
      }
      return;
    }

    stopEvents();
    setError(null);
    setDownloadJob({
      jobId: '',
      status: 'queued',
      progress: 0,
      stage: 'Starting download...',
    });

    try {
      const res = await fetch(`${API_BASE}/api/media/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          format: selectedType,
          quality: selectedQuality,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not start download.');
      }

      const jobId = String(data.jobId);
      setDownloadJob({
        jobId,
        status: data.status,
        progress: data.progress ?? 0,
        stage: data.stage || 'Starting download...',
      });

      if (data.status === 'ready') {
        triggerFileDownload(jobId);
        return;
      }

      const events = new EventSource(
        `${API_BASE}/api/media/jobs/${encodeURIComponent(jobId)}/events`
      );
      eventSourceRef.current = events;

      events.onmessage = (event) => {
        try {
          const statusData = JSON.parse(event.data) as DownloadJobState;
          setDownloadJob(statusData);

          if (statusData.status === 'ready') {
            stopEvents();
            triggerFileDownload(jobId);
          } else if (statusData.status === 'error') {
            stopEvents();
            setError(statusData.error || 'Could not download this media.');
            setDownloadJob(null);
          }
        } catch {
          // Ignore malformed event payload
        }
      };

      events.onerror = () => {
        stopEvents();
        setError('Lost connection while preparing your download.');
        setDownloadJob(null);
      };
    } catch (err) {
      stopEvents();
      setDownloadJob(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the media server. Please try again in a few seconds.'
      );
    }
  };

  const isImagePost = info?.mediaType === 'image';
  const extractedImages =
    info?.images && info.images.length > 0
      ? info.images
      : info?.thumbnail
        ? [{ url: info.thumbnail }]
        : [];

  return (
    <ToolLayout
      title="Video, MP3 & Image Downloader"
      description="Download MP4 videos, MP3 audio, or post images from YouTube, Facebook, and Instagram."
      offline={false}
      left={
        <div className="space-y-4">
          {isOffline && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-4 flex items-center gap-3 text-sm text-amber-800 dark:text-amber-200">
              <WifiOff className="w-5 h-5 shrink-0" />
              <span>
                You are currently offline. Connect to the internet to fetch and
                download online videos.
              </span>
            </div>
          )}

          <form
            onSubmit={handleFetchInfo}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-4"
          >
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">
                Paste YouTube, Facebook, or Instagram URL (Videos, Reels, or Posts)
              </span>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full h-12 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </label>

            <button
              type="submit"
              disabled={!url.trim() || loadingInfo || isOffline}
              className="w-full sm:w-auto px-6 h-11 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {loadingInfo ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Fetching Info...
                </>
              ) : (
                'Fetch Media Info'
              )}
            </button>
          </form>

          {error && (
            <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {info && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 sm:p-5 flex flex-col sm:flex-row gap-4">
              {info.thumbnail && (
                <img
                  src={
                    info.images?.some((img) => img.url === info.thumbnail)
                      ? getProxyImageUrl(info.thumbnail)
                      : info.thumbnail
                  }
                  alt={info.title}
                  className="w-full sm:w-44 h-28 object-cover rounded-xl shrink-0 bg-slate-100 dark:bg-slate-800"
                />
              )}
              <div className="space-y-1 min-w-0">
                <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {info.extractor || 'Media'}
                  {isImagePost ? ' · Photo Post' : ''}
                </span>
                <h3 className="font-semibold text-base line-clamp-2">{info.title}</h3>
                {info.duration && (
                  <p className="text-xs text-slate-500">Duration: {info.duration}</p>
                )}
              </div>
            </div>
          )}

          {info && extractedImages.length > 0 && (isImagePost || selectedType === 'image') && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  {extractedImages.length === 1
                    ? 'Post Image'
                    : `Carousel Images (${extractedImages.length})`}
                </h3>
                {extractedImages.length > 1 && (
                  <button
                    type="button"
                    disabled={downloadingImages}
                    onClick={() => handleDownloadImages(extractedImages, info.title)}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download All (ZIP)
                  </button>
                )}
              </div>

              <div
                className={
                  extractedImages.length === 1
                    ? 'grid grid-cols-1'
                    : 'grid grid-cols-2 sm:grid-cols-3 gap-3'
                }
              >
                {extractedImages.map((img, idx) => (
                  <div
                    key={img.url}
                    className="group relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                  >
                    <img
                      src={getProxyImageUrl(img.url)}
                      alt={`${info.title} (${idx + 1})`}
                      className={`w-full object-cover ${
                        extractedImages.length === 1 ? 'max-h-80 object-contain' : 'h-36'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadSingleImage(
                          img,
                          extractedImages.length > 1 ? idx : undefined
                        )
                      }
                      className="absolute bottom-2 right-2 px-2.5 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1 shadow-sm cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {extractedImages.length > 1 ? `#${idx + 1}` : 'Save'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold">Download Format</h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              disabled={isImagePost}
              onClick={() => {
                setSelectedType('mp4');
                setSelectedQuality('720');
              }}
              className={`h-11 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                selectedType === 'mp4'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <Video className="w-4 h-4 shrink-0" />
              MP4
            </button>
            <button
              type="button"
              disabled={isImagePost}
              onClick={() => {
                setSelectedType('m4a');
                setSelectedQuality('best');
              }}
              className={`h-11 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                selectedType === 'm4a'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <Music className="w-4 h-4 shrink-0" />
              M4A
            </button>
            <button
              type="button"
              disabled={isImagePost}
              onClick={() => {
                setSelectedType('mp3');
                setSelectedQuality('192');
              }}
              className={`h-11 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                selectedType === 'mp3'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <Music className="w-4 h-4 shrink-0" />
              MP3
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedType('image');
                setSelectedQuality('best');
              }}
              className={`h-11 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                selectedType === 'image'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <ImageIcon className="w-4 h-4 shrink-0" />
              Image
            </button>
          </div>

          {selectedType === 'mp4' || selectedType === 'mp3' ? (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">
                {selectedType === 'mp4' ? 'Video Resolution' : 'Audio Bitrate'}
              </span>
              <select
                value={selectedQuality}
                onChange={(e) => setSelectedQuality(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {selectedType === 'mp4' ? (
                  <>
                    <option value="1080">1080p Full HD</option>
                    <option value="720">720p HD (Recommended)</option>
                    <option value="480">480p SD</option>
                    <option value="360">360p Compact</option>
                  </>
                ) : (
                  <>
                    <option value="320">320 kbps (Best)</option>
                    <option value="192">192 kbps (Standard)</option>
                    <option value="128">128 kbps (Compact)</option>
                  </>
                )}
              </select>
            </label>
          ) : selectedType === 'm4a' ? (
            <p className="text-xs text-slate-600 dark:text-slate-300 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-2.5">
              Downloads original AAC audio (.m4a) with no re-encoding — much faster than MP3.
            </p>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-300 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-2.5">
              Downloads full-resolution image(s) from public Facebook &amp; Instagram posts (multi-image carousels download as a ZIP).
            </p>
          )}

          <button
            type="button"
            disabled={!url.trim() || isOffline || isDownloading}
            onClick={handleDownload}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {downloadingImages ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Preparing Images...
              </>
            ) : isDownloading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Preparing {selectedType.toUpperCase()}... ({downloadJob?.progress ?? 0}%)
              </>
            ) : selectedType === 'image' ? (
              <>
                <Download className="w-4 h-4" />
                {extractedImages.length > 1
                  ? `Download All (${extractedImages.length} Images)`
                  : 'Download Image'}
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Download {selectedType.toUpperCase()}
              </>
            )}
          </button>

          {downloadJob && (
            <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-slate-700 dark:text-slate-200">
                  {downloadJob.stage}
                </span>
                <span className="tabular-nums text-blue-600 dark:text-blue-400">
                  {downloadJob.progress}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${Math.max(4, downloadJob.progress)}%` }}
                />
              </div>
            </div>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Supports public links from YouTube, Facebook, and Instagram (videos, reels, and photo posts).
          </p>
        </div>
      }
    />
  );
}
