import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import mammoth from 'mammoth';
import html2canvas from 'html2canvas';
import { Document, HeadingLevel, Packer, PageBreak, Paragraph, TextRun } from 'docx';
import { pdfjsLib } from '../pdf/pdfjs';
import { ocrPdfPage } from './ocr';

export interface ExcelToPdfOptions {
  pageSize: 'a4' | 'letter';
  orientation: 'portrait' | 'landscape';
  allSheets: boolean;
}

export async function excelToPdf(
  file: File,
  options: ExcelToPdfOptions
): Promise<Blob> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = options.allSheets
    ? workbook.SheetNames
    : workbook.SheetNames.slice(0, 1);

  if (sheetNames.length === 0) {
    throw new Error('No worksheets found in this file.');
  }

  const doc = new jsPDF({
    orientation: options.orientation,
    unit: 'pt',
    format: options.pageSize,
  });

  sheetNames.forEach((name, idx) => {
    if (idx > 0) doc.addPage();
    const sheet = workbook.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
      header: 1,
      defval: '',
    });

    doc.setFontSize(13);
    doc.text(name, 40, 36);

    const cleanRows = rows.map((row) =>
      row.map((cell) => (cell === null || cell === undefined ? '' : String(cell)))
    );

    const head = cleanRows.length > 0 ? [cleanRows[0]] : [];
    const body = cleanRows.length > 1 ? cleanRows.slice(1) : [];

    autoTable(doc, {
      startY: 50,
      head,
      body,
      styles: { fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' },
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
      margin: { left: 36, right: 36, top: 36, bottom: 36 },
    });
  });

  return doc.output('blob');
}

export async function wordToPdf(
  file: File,
  pageSize: 'a4' | 'letter' = 'a4'
): Promise<Blob> {
  const arrayBuffer = await file.arrayBuffer();
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer });

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.padding = '48px';
  container.style.background = '#ffffff';
  container.style.color = '#111827';
  container.style.fontFamily = 'Inter, Arial, sans-serif';
  container.style.fontSize = '14px';
  container.style.lineHeight = '1.6';
  container.innerHTML = `
    <style>
      h1 { font-size: 24px; font-weight: 700; margin: 0 0 12px; }
      h2 { font-size: 19px; font-weight: 700; margin: 16px 0 8px; }
      h3 { font-size: 16px; font-weight: 600; margin: 12px 0 6px; }
      p { margin: 0 0 10px; }
      table { width: 100%; border-collapse: collapse; margin: 12px 0; }
      th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }
      ul, ol { margin: 0 0 10px 20px; }
      img { max-width: 100%; height: auto; }
    </style>
    ${html}
  `;

  document.body.appendChild(container);

  try {
    const canvas = await html2canvas(container, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
    });

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: pageSize,
    });

    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const imgW = pageW;
    const imgH = (canvas.height * imgW) / canvas.width;

    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    let heightLeft = imgH;
    let position = 0;

    doc.addImage(imgData, 'JPEG', 0, position, imgW, imgH);
    heightLeft -= pageH;

    while (heightLeft > 5) {
      position -= pageH;
      doc.addPage();
      doc.addImage(imgData, 'JPEG', 0, position, imgW, imgH);
      heightLeft -= pageH;
    }

    return doc.output('blob');
  } finally {
    container.remove();
  }
}

interface PositionedText {
  str: string;
  x: number;
  y: number;
  height: number;
}

function groupIntoLines(items: PositionedText[], yTolerance = 4): PositionedText[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PositionedText[][] = [];

  for (const item of sorted) {
    if (!item.str.trim()) continue;
    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(lastLine[0].y - item.y) <= yTolerance) {
      lastLine.push(item);
    } else {
      lines.push([item]);
    }
  }

  lines.forEach((line) => line.sort((a, b) => a.x - b.x));
  return lines;
}

export async function pdfToExcel(
  file: File,
  onProgress?: (percent: number) => void,
  enableOcr = true
): Promise<Blob> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const workbook = XLSX.utils.book_new();

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();

    const items: PositionedText[] = [];
    for (const raw of content.items) {
      if ('str' in raw && raw.str.trim()) {
        items.push({
          str: raw.str,
          x: raw.transform[4],
          y: raw.transform[5],
          height: raw.height || 10,
        });
      }
    }

    let sheetRows: string[][];
    if (items.length > 0) {
      const lines = groupIntoLines(items);
      sheetRows = lines.map((line) => {
        const cells: string[] = [];
        let prevX = -1;
        for (const item of line) {
          if (prevX >= 0 && item.x - prevX < 12 && cells.length > 0) {
            cells[cells.length - 1] += ` ${item.str.trim()}`;
          } else {
            cells.push(item.str.trim());
          }
          prevX = item.x + item.str.length * 4;
        }
        return cells;
      });
    } else if (enableOcr) {
      const ocrLines = await ocrPdfPage(page);
      sheetRows = ocrLines.map((line) =>
        line.split(/\s{2,}|\t/).map((cell) => cell.trim()).filter(Boolean)
      );
    } else {
      sheetRows = [];
    }

    const worksheet = XLSX.utils.aoa_to_sheet(
      sheetRows.length > 0 ? sheetRows : [['(No extractable text on this page)']]
    );
    XLSX.utils.book_append_sheet(workbook, worksheet, `Page ${i}`);
    onProgress?.(Math.round((i / pdf.numPages) * 100));
  }

  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function pdfToWord(
  file: File,
  onProgress?: (percent: number) => void,
  enableOcr = true
): Promise<Blob> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const paragraphs: Paragraph[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();

    const items: PositionedText[] = [];
    for (const raw of content.items) {
      if ('str' in raw && raw.str.trim()) {
        items.push({
          str: raw.str,
          x: raw.transform[4],
          y: raw.transform[5],
          height: raw.height || 11,
        });
      }
    }

    if (items.length > 0) {
      const lines = groupIntoLines(items);
      for (const line of lines) {
        const text = line.map((t) => t.str.trim()).join(' ').trim();
        if (!text) continue;
        const avgHeight =
          line.reduce((sum, t) => sum + t.height, 0) / line.length;

        if (avgHeight >= 16) {
          paragraphs.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_2,
              children: [new TextRun({ text, bold: true })],
            })
          );
        } else {
          paragraphs.push(
            new Paragraph({
              children: [new TextRun(text)],
            })
          );
        }
      }
    } else if (enableOcr) {
      const ocrLines = await ocrPdfPage(page);
      for (const text of ocrLines) {
        paragraphs.push(
          new Paragraph({
            children: [new TextRun(text)],
          })
        );
      }
    }

    if (i < pdf.numPages) {
      paragraphs.push(new Paragraph({ children: [new PageBreak()] }));
    }

    onProgress?.(Math.round((i / pdf.numPages) * 100));
  }

  const doc = new Document({
    sections: [
      {
        children:
          paragraphs.length > 0
            ? paragraphs
            : [new Paragraph('No extractable text found in this PDF.')],
      },
    ],
  });

  return Packer.toBlob(doc);
}
