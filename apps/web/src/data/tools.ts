export type ToolCategory = 'pdf-image' | 'office' | 'media';

export interface ToolDefinition {
  id: string;
  title: string;
  description: string;
  path: string;
  category: ToolCategory;
  offline: boolean;
  badge?: string;
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'combine-pdf',
    title: 'Combine Images & PDFs',
    description:
      'Mix JPG, PNG, WebP images and PDF files together in any order to create one PDF without converting twice.',
    path: '/combine-pdf',
    category: 'pdf-image',
    offline: true,
    badge: 'New',
  },
  {
    id: 'merge-pdf',
    title: 'Merge PDF',
    description:
      'Combine multiple PDF documents into a single file in your desired order.',
    path: '/merge-pdf',
    category: 'pdf-image',
    offline: true,
  },
  {
    id: 'split-pdf',
    title: 'Split PDF',
    description:
      'Extract specific page ranges, custom page lists, or split all pages into individual files.',
    path: '/split-pdf',
    category: 'pdf-image',
    offline: true,
  },
  {
    id: 'organize-pdf',
    title: 'Organize PDF Pages',
    description:
      'Rotate, reorder, or delete individual PDF pages with live page thumbnails.',
    path: '/organize-pdf',
    category: 'pdf-image',
    offline: true,
    badge: 'New',
  },
  {
    id: 'jpg-to-pdf',
    title: 'JPG to PDF',
    description:
      'Convert multiple JPG, JPEG, PNG, or WebP images into a single formatted PDF document.',
    path: '/jpg-to-pdf',
    category: 'pdf-image',
    offline: true,
  },
  {
    id: 'pdf-to-jpg',
    title: 'PDF to JPG',
    description:
      'Convert all pages of a PDF document into high-resolution JPG images.',
    path: '/pdf-to-jpg',
    category: 'pdf-image',
    offline: true,
  },
  {
    id: 'pdf-to-png',
    title: 'PDF to PNG',
    description:
      'Extract PDF pages into lossless PNG images with crisp detail.',
    path: '/pdf-to-png',
    category: 'pdf-image',
    offline: true,
  },
  {
    id: 'unlock-pdf',
    title: 'Unlock PDF',
    description:
      'Decrypt and remove password protection or restrictions from your PDF files.',
    path: '/unlock-pdf',
    category: 'pdf-image',
    offline: true,
  },
  {
    id: 'compress-pdf',
    title: 'Compress PDF',
    description:
      'Reduce PDF file size locally with selectable quality presets and size comparison.',
    path: '/compress-pdf',
    category: 'pdf-image',
    offline: true,
    badge: 'New',
  },
  {
    id: 'compress-image',
    title: 'Compress Image',
    description:
      'Batch compress JPG, PNG, and WebP images with custom quality and max dimensions.',
    path: '/compress-image',
    category: 'pdf-image',
    offline: true,
    badge: 'New',
  },
  {
    id: 'image-converter',
    title: 'Image Converter',
    description:
      'Batch convert images between JPG, PNG, and WebP formats locally in your browser.',
    path: '/image-converter',
    category: 'pdf-image',
    offline: true,
    badge: 'New',
  },
  {
    id: 'excel-to-pdf',
    title: 'Excel to PDF',
    description:
      'Convert .xlsx, .xls, and .csv spreadsheets into clean, paginated PDF tables.',
    path: '/excel-to-pdf',
    category: 'office',
    offline: true,
    badge: 'New',
  },
  {
    id: 'word-to-pdf',
    title: 'Word to PDF',
    description:
      'Convert .docx Word documents into downloadable PDF files directly in your browser.',
    path: '/word-to-pdf',
    category: 'office',
    offline: true,
    badge: 'New',
  },
  {
    id: 'pdf-to-excel',
    title: 'PDF to Excel',
    description:
      'Extract tabular text from PDFs into structured .xlsx Excel spreadsheets.',
    path: '/pdf-to-excel',
    category: 'office',
    offline: true,
    badge: 'New',
  },
  {
    id: 'pdf-to-word',
    title: 'PDF to Word',
    description:
      'Extract text and headings from PDF documents into editable .docx Word files.',
    path: '/pdf-to-word',
    category: 'office',
    offline: true,
    badge: 'New',
  },
  {
    id: 'media-downloader',
    title: 'Video, MP3 & Image Downloader',
    description:
      'Download MP4 videos, MP3 audio, or post images from YouTube, Facebook, and Instagram.',
    path: '/media-downloader',
    category: 'media',
    offline: false,
    badge: 'Online',
  },
];
