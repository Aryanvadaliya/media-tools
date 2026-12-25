import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable, { CellInput } from 'jspdf-autotable';
import mammoth from 'mammoth';
import html2canvas from 'html2canvas';
import { Document, HeadingLevel, Packer, PageBreak, Paragraph, TextRun } from 'docx';
import { pdfjsLib } from '../pdf/pdfjs';
import { ocrPdfPage } from './ocr';

export interface ExcelToPdfOptions {
  pageSize: 'a4' | 'letter';
  orientation: 'portrait' | 'landscape';
  allSheets?: boolean;
  selectedSheets?: string[];
  preserveStyling?: boolean;
  autoFitColumns?: boolean;
  autoFitRows?: boolean;
}

type RgbTuple = [number, number, number];

interface ParsedCell {
  text: string;
  colSpan?: number;
  rowSpan?: number;
  skip?: boolean;
  fillColor?: RgbTuple;
  textColor?: RgbTuple;
  bold?: boolean;
  italic?: boolean;
  fontSize?: number;
  halign?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  hasBorder?: boolean;
}

interface ParsedSheet {
  name: string;
  colCount: number;
  colWidths: number[];
  rowHeights: (number | undefined)[];
  rows: ParsedCell[][];
}

function argbToRgb(argb?: string): RgbTuple | undefined {
  if (!argb) return undefined;
  const hex = argb.length === 8 ? argb.slice(2) : argb;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return undefined;
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function mapHAlign(h?: string): 'left' | 'center' | 'right' | undefined {
  if (h === 'center' || h === 'centerContinuous') return 'center';
  if (h === 'right') return 'right';
  if (h === 'left') return 'left';
  return undefined;
}

function mapVAlign(v?: string): 'top' | 'middle' | 'bottom' | undefined {
  if (v === 'middle') return 'middle';
  if (v === 'bottom') return 'bottom';
  if (v === 'top') return 'top';
  return undefined;
}

function parseA1Range(ref: string): {
  top: number;
  left: number;
  bottom: number;
  right: number;
} | null {
  const match = ref.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i);
  if (!match) return null;
  const colToNum = (col: string) =>
    col
      .toUpperCase()
      .split('')
      .reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0);
  return {
    left: colToNum(match[1]),
    top: Number(match[2]),
    right: colToNum(match[3]),
    bottom: Number(match[4]),
  };
}

export async function getExcelSheetNames(file: File): Promise<string[]> {
  const buffer = await file.arrayBuffer();
  const isXlsx = file.name.toLowerCase().endsWith('.xlsx');

  if (isXlsx) {
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer);
      return wb.worksheets.map((ws) => ws.name);
    } catch {
      // Fallback to SheetJS
    }
  }

  const workbook = XLSX.read(buffer, { type: 'array' });
  return workbook.SheetNames;
}

async function parseExcelSheets(
  file: File,
  options: ExcelToPdfOptions
): Promise<ParsedSheet[]> {
  const buffer = await file.arrayBuffer();
  const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
  const preserveStyling = options.preserveStyling ?? true;

  const filterSheetNames = (allNames: string[]) => {
    if (options.selectedSheets && options.selectedSheets.length > 0) {
      const selected = new Set(options.selectedSheets);
      const matched = allNames.filter((n) => selected.has(n));
      if (matched.length > 0) return matched;
    }
    return options.allSheets === false ? allNames.slice(0, 1) : allNames;
  };

  if (isXlsx) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const targetNames = filterSheetNames(wb.worksheets.map((ws) => ws.name));

    return targetNames.map((name) => {
      const ws = wb.getWorksheet(name)!;
      const rowCount = ws.rowCount;
      const colCount = Math.max(ws.columnCount, 1);

      const mergeMasters = new Map<string, { rowSpan: number; colSpan: number }>();
      const mergeSkipped = new Set<string>();
      const merges = (ws.model as { merges?: string[] }).merges || [];
      for (const ref of merges) {
        const range = parseA1Range(ref);
        if (!range) continue;
        mergeMasters.set(`${range.top}:${range.left}`, {
          rowSpan: range.bottom - range.top + 1,
          colSpan: range.right - range.left + 1,
        });
        for (let r = range.top; r <= range.bottom; r++) {
          for (let c = range.left; c <= range.right; c++) {
            if (r !== range.top || c !== range.left) {
              mergeSkipped.add(`${r}:${c}`);
            }
          }
        }
      }

      const colWidths: number[] = [];
      for (let c = 1; c <= colCount; c++) {
        const w = ws.getColumn(c).width;
        colWidths.push(typeof w === 'number' && w > 0 ? w * 5.2 : 60);
      }

      const rowHeights: (number | undefined)[] = [];
      const rows: ParsedCell[][] = [];

      for (let r = 1; r <= rowCount; r++) {
        const row = ws.getRow(r);
        rowHeights.push(typeof row.height === 'number' ? row.height : undefined);
        const parsedRow: ParsedCell[] = [];

        for (let c = 1; c <= colCount; c++) {
          const key = `${r}:${c}`;
          if (mergeSkipped.has(key)) {
            parsedRow.push({ text: '', skip: true });
            continue;
          }

          const cell = row.getCell(c);
          const mergeInfo = mergeMasters.get(key);
          const text = cell.text ?? '';

          if (!preserveStyling) {
            parsedRow.push({
              text,
              colSpan: mergeInfo?.colSpan,
              rowSpan: mergeInfo?.rowSpan,
            });
            continue;
          }

          let fillColor: RgbTuple | undefined;
          if (cell.fill?.type === 'pattern' && cell.fill.pattern !== 'none') {
            fillColor = argbToRgb(cell.fill.fgColor?.argb);
          }

          const textColor = argbToRgb(cell.font?.color?.argb);
          const border = cell.border;
          const hasBorder = Boolean(
            border &&
              (border.top?.style ||
                border.right?.style ||
                border.bottom?.style ||
                border.left?.style)
          );

          parsedRow.push({
            text,
            colSpan: mergeInfo?.colSpan,
            rowSpan: mergeInfo?.rowSpan,
            fillColor,
            textColor,
            bold: Boolean(cell.font?.bold),
            italic: Boolean(cell.font?.italic),
            fontSize: cell.font?.size ? Math.min(Math.max(cell.font.size * 0.78, 7), 18) : undefined,
            halign: mapHAlign(cell.alignment?.horizontal),
            valign: mapVAlign(cell.alignment?.vertical),
            hasBorder,
          });
        }

        rows.push(parsedRow);
      }

      return { name, colCount, colWidths, rowHeights, rows };
    });
  }

  const workbook = XLSX.read(buffer, { type: 'array' });
  const targetNames = filterSheetNames(workbook.SheetNames);

  return targetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const ref = sheet['!ref'];
    const range = ref ? XLSX.utils.decode_range(ref) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
    const colCount = Math.max(range.e.c - range.s.c + 1, 1);

    const mergeMasters = new Map<string, { rowSpan: number; colSpan: number }>();
    const mergeSkipped = new Set<string>();
    for (const m of sheet['!merges'] || []) {
      mergeMasters.set(`${m.s.r}:${m.s.c}`, {
        rowSpan: m.e.r - m.s.r + 1,
        colSpan: m.e.c - m.s.c + 1,
      });
      for (let r = m.s.r; r <= m.e.r; r++) {
        for (let c = m.s.c; c <= m.e.c; c++) {
          if (r !== m.s.r || c !== m.s.c) {
            mergeSkipped.add(`${r}:${c}`);
          }
        }
      }
    }

    const colWidths: number[] = [];
    for (let c = 0; c < colCount; c++) {
      const colInfo = sheet['!cols']?.[c];
      const wch = colInfo?.wch;
      colWidths.push(typeof wch === 'number' && wch > 0 ? wch * 5.2 : 60);
    }

    const rowHeights: (number | undefined)[] = [];
    const rows: ParsedCell[][] = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const rowInfo = sheet['!rows']?.[r];
      rowHeights.push(rowInfo?.hpt);
      const parsedRow: ParsedCell[] = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const key = `${r}:${c}`;
        if (mergeSkipped.has(key)) {
          parsedRow.push({ text: '', skip: true });
          continue;
        }
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[addr];
        const mergeInfo = mergeMasters.get(key);
        const text = cell?.w ?? (cell?.v !== undefined ? String(cell.v) : '');
        parsedRow.push({
          text,
          colSpan: mergeInfo?.colSpan,
          rowSpan: mergeInfo?.rowSpan,
        });
      }
      rows.push(parsedRow);
    }

    return { name, colCount, colWidths, rowHeights, rows };
  });
}

function computeColumnWidths(sheet: ParsedSheet, availableWidth: number, autoFitColumns: boolean): number[] {
  const weights = new Array<number>(sheet.colCount).fill(28);

  if (autoFitColumns) {
    for (const row of sheet.rows) {
      row.forEach((cell, idx) => {
        if (cell.skip || (cell.colSpan && cell.colSpan > 1)) return;
        const lines = cell.text.split('\n');
        const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
        const est = Math.min(Math.max(longest * 4.8 + 12, 26), 220);
        if (est > weights[idx]) weights[idx] = est;
      });
    }
  } else {
    for (let i = 0; i < sheet.colCount; i++) {
      weights[i] = sheet.colWidths[i] || 60;
    }
  }

  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return weights;

  if (autoFitColumns || total > availableWidth) {
    const scale = availableWidth / total;
    return weights.map((w) => Math.max(18, w * scale));
  }

  return weights;
}

export async function excelToPdf(
  file: File,
  options: ExcelToPdfOptions
): Promise<Blob> {
  const sheets = await parseExcelSheets(file, options);
  if (sheets.length === 0) {
    throw new Error('No worksheets selected or found in this file.');
  }

  const doc = new jsPDF({
    orientation: options.orientation,
    unit: 'pt',
    format: options.pageSize,
  });

  const margin = 32;
  const pageW = doc.internal.pageSize.getWidth();
  const availableWidth = pageW - margin * 2;
  const preserveStyling = options.preserveStyling ?? true;
  const autoFitColumns = options.autoFitColumns ?? true;
  const autoFitRows = options.autoFitRows ?? true;

  sheets.forEach((sheet, idx) => {
    if (idx > 0) doc.addPage();

    doc.setFontSize(12);
    doc.setTextColor(30, 41, 59);
    doc.text(sheet.name, margin, 28);

    const colWidths = computeColumnWidths(sheet, availableWidth, autoFitColumns);
    const columnStyles: Record<number, { cellWidth: number }> = {};
    colWidths.forEach((w, i) => {
      columnStyles[i] = { cellWidth: w };
    });

    const body: CellInput[][] = sheet.rows.map((row, rIdx) => {
      const targetRowHeight = !autoFitRows ? sheet.rowHeights[rIdx] : undefined;
      return row
        .filter((cell) => !cell.skip)
        .map((cell) => {
          const fontStyle =
            cell.bold && cell.italic
              ? 'bolditalic'
              : cell.bold
                ? 'bold'
                : cell.italic
                  ? 'italic'
                  : 'normal';

          return {
            content: cell.text,
            colSpan: cell.colSpan,
            rowSpan: cell.rowSpan,
            styles: {
              fontSize: cell.fontSize ?? 8.5,
              fontStyle,
              cellPadding: 4,
              overflow: autoFitRows ? 'linebreak' : 'ellipsize',
              minCellHeight: targetRowHeight,
              halign: cell.halign ?? 'left',
              valign: cell.valign ?? 'middle',
              fillColor: preserveStyling && cell.fillColor ? cell.fillColor : [255, 255, 255],
              textColor: preserveStyling && cell.textColor ? cell.textColor : [15, 23, 42],
              lineWidth: preserveStyling && cell.hasBorder ? 0.5 : 0.25,
              lineColor: preserveStyling && cell.hasBorder ? [100, 116, 139] : [226, 232, 240],
            },
          };
        });
    });

    autoTable(doc, {
      startY: 40,
      body,
      theme: 'grid',
      columnStyles,
      margin: { left: margin, right: margin, top: margin, bottom: margin },
    });
  });

  return doc.output('blob');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function excelToPrintHtml(
  file: File,
  options: ExcelToPdfOptions
): Promise<string> {
  const sheets = await parseExcelSheets(file, options);
  if (sheets.length === 0) {
    throw new Error('No worksheets selected or found in this file.');
  }

  const preserveStyling = options.preserveStyling ?? true;
  const autoFitColumns = options.autoFitColumns ?? true;
  const autoFitRows = options.autoFitRows ?? true;

  const tablesHtml = sheets
    .map((sheet, idx) => {
      const rowsHtml = sheet.rows
        .map((row, rIdx) => {
          const rowH = !autoFitRows && sheet.rowHeights[rIdx] ? `height:${sheet.rowHeights[rIdx]}pt;` : '';
          const cellsHtml = row
            .filter((c) => !c.skip)
            .map((cell) => {
              const attrs: string[] = [];
              if (cell.colSpan && cell.colSpan > 1) attrs.push(`colspan="${cell.colSpan}"`);
              if (cell.rowSpan && cell.rowSpan > 1) attrs.push(`rowspan="${cell.rowSpan}"`);

              const styles: string[] = [];
              if (preserveStyling) {
                if (cell.fillColor) styles.push(`background-color:rgb(${cell.fillColor.join(',')})`);
                if (cell.textColor) styles.push(`color:rgb(${cell.textColor.join(',')})`);
                if (cell.bold) styles.push('font-weight:700');
                if (cell.italic) styles.push('font-style:italic');
                if (cell.fontSize) styles.push(`font-size:${cell.fontSize}pt`);
                if (cell.halign) styles.push(`text-align:${cell.halign}`);
                if (cell.valign) styles.push(`vertical-align:${cell.valign}`);
                if (cell.hasBorder) styles.push('border:1px solid #64748b');
              }
              if (!autoFitRows) {
                styles.push('white-space:nowrap;overflow:hidden;text-overflow:ellipsis');
              }

              return `<td ${attrs.join(' ')} style="${styles.join(';')}">${escapeHtml(cell.text).replace(/\n/g, '<br/>')}</td>`;
            })
            .join('');
          return `<tr style="${rowH}">${cellsHtml}</tr>`;
        })
        .join('');

      return `
        <section class="${idx > 0 ? 'page-break' : ''}">
          <h2>${escapeHtml(sheet.name)}</h2>
          <table class="${autoFitColumns ? 'fit-cols' : 'auto-cols'}">
            <tbody>${rowsHtml}</tbody>
          </table>
        </section>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: ${options.pageSize} ${options.orientation}; margin: 10mm; }
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; }
    h2 { font-size: 13px; margin: 0 0 8px; }
    table { border-collapse: collapse; font-size: 11px; }
    table.fit-cols { width: 100%; table-layout: auto; }
    table.auto-cols { width: auto; }
    td { border: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: middle; }
    .page-break { page-break-before: always; margin-top: 16px; }
  </style>
</head>
<body>${tablesHtml}</body>
</html>`;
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
