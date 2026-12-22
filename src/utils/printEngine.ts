import type {
  DownGapLevel,
  GeneratedOrder,
  IdPair,
  OutputFormat,
  PrintOrientation,
  PrintSettings,
  UploadedCardSide,
} from '../types/order';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const MAX_IDS_PER_A4_PAGE = 5;

export const SIDE_GAP_PRESETS: Array<{ label: string; px: number }> = [
  { label: 'None', px: 0 },
  { label: 'Small', px: 54 },
  { label: 'Medium', px: 90 },
  { label: 'Large', px: 140 },
];

export const DOWN_GAP_LEVELS: Record<DownGapLevel, { label: string; px: number }> = {
  1: { label: 'Level 1', px: 9 },
  2: { label: 'Level 2', px: 15 },
  3: { label: 'Level 3', px: 21 },
  4: { label: 'Level 4', px: 27 },
};

export const TOP_MARGIN_PRESETS: number[] = [0, 15, 30, 60, 120];

export const SIZE_PRESETS: Array<{ label: string; wCm: number; hCm: number }> = [
  { label: 'Standard Print (8.95 × 5.7 cm)', wCm: 8.95, hCm: 5.7 },
  { label: 'CR80 Card (8.56 × 5.4 cm)', wCm: 8.56, hCm: 5.4 },
  { label: 'Wide Pouch (9.0 × 6.0 cm)', wCm: 9.0, hCm: 6.0 },
];

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  layoutMode: 'default',
  sheetLayout: 'strip',
  dpi: 300,
  cardWidthCm: 8.95,
  cardHeightCm: 5.7,
  sideGapPx: 54,
  downGapLevel: 4,
  topMarginPx: 15,
  format: 'jpg',
  cardBorder: true,
  cropMarks: false,
  foldLine: false,
  fitMode: 'contain',
  quality: 0.95,
  reverseStyle: 'swap',
};

export function cmToPx(cm: number, dpi: number): number {
  return Math.round(((cm * 10) / 25.4) * dpi);
}

export function mmToPx(mm: number, dpi: number): number {
  return Math.round((mm / 25.4) * dpi);
}

export function getSideGapLabel(px: number): string {
  const match = SIDE_GAP_PRESETS.find((p) => p.px === px);
  return match ? `${match.label.toLowerCase()} (${px}px)` : `custom (${px}px)`;
}

export function getDownGapPx(level: DownGapLevel): number {
  return DOWN_GAP_LEVELS[level].px;
}

export function getDownGapLabel(level: DownGapLevel): string {
  const entry = DOWN_GAP_LEVELS[level];
  return `${entry.label} (${entry.px}px)`;
}

export function cycleSideGap(currentPx: number): number {
  const idx = SIDE_GAP_PRESETS.findIndex((p) => p.px === currentPx);
  if (idx === -1) return SIDE_GAP_PRESETS[1].px;
  return SIDE_GAP_PRESETS[(idx + 1) % SIDE_GAP_PRESETS.length].px;
}

export function cycleDownGap(current: DownGapLevel): DownGapLevel {
  return (((current % 4) + 1) as DownGapLevel);
}

export function cycleTopMargin(currentPx: number): number {
  const idx = TOP_MARGIN_PRESETS.indexOf(currentPx);
  if (idx === -1) return TOP_MARGIN_PRESETS[1];
  return TOP_MARGIN_PRESETS[(idx + 1) % TOP_MARGIN_PRESETS.length];
}

export function formatSettingsSummary(settings: PrintSettings): string {
  return (
    `Layout Settings (Auto-Saved)\n` +
    `Mode: ${settings.layoutMode.toUpperCase()}\n` +
    `Size: ${settings.cardWidthCm} x ${settings.cardHeightCm} cm\n` +
    `Gap (Sides): ${getSideGapLabel(settings.sideGapPx)}\n` +
    `Gap (Down): ${getDownGapLabel(settings.downGapLevel)}\n` +
    `Margin Top: ${settings.topMarginPx}px\n` +
    `Format: ${settings.format.toUpperCase()} (${settings.dpi} DPI)`
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function getOrientationLabel(orientation: PrintOrientation): string {
  switch (orientation) {
    case 'normal':
      return 'Normal';
    case 'reverse':
      return 'Reverse';
    case 'flip_reverse':
      return 'Flip + Reverse';
  }
}

export function getOrientationDescription(
  orientation: PrintOrientation,
  reverseStyle: PrintSettings['reverseStyle']
): string {
  switch (orientation) {
    case 'normal':
      return 'Front on left, Back on right, upright standard print.';
    case 'reverse':
      return reverseStyle === 'swap'
        ? 'Back on left, Front on right (swapped sides).'
        : 'Front on left, Back on right, rotated 180° upside down.';
    case 'flip_reverse':
      return reverseStyle === 'swap'
        ? 'Horizontally mirrored with Back on left and Front on right.'
        : 'Horizontally mirrored and rotated 180° for film/transfer printing.';
  }
}

export function getPairStatusLabel(pair: IdPair): 'Ready' | 'Front only' | 'Back only' {
  if (pair.front && pair.back) return 'Ready';
  if (pair.front) return 'Front only';
  return 'Back only';
}

export function getActivePairs(pairs: IdPair[]): IdPair[] {
  return pairs.filter((p) => Boolean(p.front || p.back));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image data.'));
    img.src = src;
  });
}

export function readCardFile(file: File): Promise<UploadedCardSide> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error(`"${file.name}" is not a supported image file.`));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      try {
        const img = await loadImage(dataUrl);
        resolve({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          dataUrl,
          fileName: file.name || 'id_photo.jpg',
          fileSizeBytes: file.size,
          width: img.naturalWidth,
          height: img.naturalHeight,
          rotation: 0,
        });
      } catch (err) {
        reject(err);
      }
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Injects a true JFIF APP0 DPI density header into a JPEG Blob.
 */
export async function injectJpegDpi(blob: Blob, dpi: number): Promise<Blob> {
  const buffer = await blob.arrayBuffer();
  const data = new Uint8Array(buffer);

  if (data.length < 20 || data[0] !== 0xff || data[1] !== 0xd8) {
    return blob;
  }

  const clampedDpi = Math.max(72, Math.min(1200, Math.round(dpi)));
  const hi = (clampedDpi >> 8) & 0xff;
  const lo = clampedDpi & 0xff;

  const hasJfif =
    data[2] === 0xff &&
    data[3] === 0xe0 &&
    data[6] === 0x4a &&
    data[7] === 0x46 &&
    data[8] === 0x49 &&
    data[9] === 0x46 &&
    data[10] === 0x00;

  if (hasJfif) {
    const copy = new Uint8Array(data);
    copy[13] = 1;
    copy[14] = hi;
    copy[15] = lo;
    copy[16] = hi;
    copy[17] = lo;
    return new Blob([copy], { type: 'image/jpeg' });
  }

  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01,
    0x01,
    hi, lo,
    hi, lo,
    0x00, 0x00,
  ]);

  const out = new Uint8Array(data.length + app0.length);
  out.set(data.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(data.subarray(2), 2 + app0.length);
  return new Blob([out], { type: 'image/jpeg' });
}

interface DrawCardOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  fitMode: PrintSettings['fitMode'];
  mirrorHorizontal: boolean;
  rotate180: boolean;
  drawBorder: boolean;
  drawCropMarks: boolean;
  dpi: number;
}

function drawCardOnCanvas(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  side: UploadedCardSide,
  opts: DrawCardOptions
): void {
  const { x, y, w, h, fitMode, mirrorHorizontal, rotate180, drawBorder, drawCropMarks, dpi } = opts;

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, w, h);

  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.translate(cx, cy);

  if (mirrorHorizontal) {
    ctx.scale(-1, 1);
  }
  if (rotate180) {
    ctx.rotate(Math.PI);
  }

  const userRot = (side.rotation * Math.PI) / 180;
  ctx.rotate(userRot);

  const isRotated90 = side.rotation === 90 || side.rotation === 270;
  const targetW = isRotated90 ? h : w;
  const targetH = isRotated90 ? w : h;

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const slotRatio = targetW / targetH;

  let drawW = targetW;
  let drawH = targetH;

  if (fitMode === 'cover') {
    if (imgRatio > slotRatio) {
      drawH = targetH;
      drawW = targetH * imgRatio;
    } else {
      drawW = targetW;
      drawH = targetW / imgRatio;
    }
  } else {
    if (imgRatio > slotRatio) {
      drawW = targetW;
      drawH = targetW / imgRatio;
    } else {
      drawH = targetH;
      drawW = targetH * imgRatio;
    }
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (drawBorder) {
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.lineWidth = Math.max(1, Math.round(dpi / 220));
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.restore();
  }

  if (drawCropMarks) {
    const markLen = mmToPx(2.5, dpi);
    const offset = mmToPx(0.8, dpi);
    ctx.save();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = Math.max(1, Math.round(dpi / 180));

    ctx.beginPath();
    ctx.moveTo(x - offset - markLen, y);
    ctx.lineTo(x - offset, y);
    ctx.moveTo(x, y - offset - markLen);
    ctx.lineTo(x, y - offset);

    ctx.moveTo(x + w + offset, y);
    ctx.lineTo(x + w + offset + markLen, y);
    ctx.moveTo(x + w, y - offset - markLen);
    ctx.lineTo(x + w, y - offset);

    ctx.moveTo(x - offset - markLen, y + h);
    ctx.lineTo(x - offset, y + h);
    ctx.moveTo(x, y + h + offset);
    ctx.lineTo(x, y + h + offset + markLen);

    ctx.moveTo(x + w + offset, y + h);
    ctx.lineTo(x + w + offset + markLen, y + h);
    ctx.moveTo(x + w, y + h + offset);
    ctx.lineTo(x + w, y + h + offset + markLen);
    ctx.stroke();
    ctx.restore();
  }
}

export function buildOrderFileName(
  idCount: number,
  orientation: PrintOrientation,
  format: OutputFormat,
  pageNumber: number,
  totalPages: number,
  timestamp: number
): string {
  const modeSlug = orientation === 'flip_reverse' ? 'flip_reverse' : orientation;
  const pageSuffix = totalPages > 1 ? `_p${pageNumber}of${totalPages}` : '';
  return `pub_${idCount}ids_${modeSlug}${pageSuffix}_${timestamp}.${format}`;
}

export function computeSheetDimensions(
  settings: PrintSettings,
  count: number
): { widthPx: number; heightPx: number; cardW: number; cardH: number; sideGap: number; downGap: number; topMargin: number; sideMargin: number } {
  const scale = settings.dpi / 300;
  const cardW = cmToPx(settings.cardWidthCm, settings.dpi);
  const cardH = cmToPx(settings.cardHeightCm, settings.dpi);
  const sideGap = Math.round(settings.sideGapPx * scale);
  const downGap = Math.round(getDownGapPx(settings.downGapLevel) * scale);
  const topMargin = Math.round(settings.topMarginPx * scale);
  const sideMargin = Math.round(Math.max(15, settings.topMarginPx) * scale);

  if (settings.sheetLayout === 'a4') {
    return {
      widthPx: mmToPx(A4_WIDTH_MM, settings.dpi),
      heightPx: mmToPx(A4_HEIGHT_MM, settings.dpi),
      cardW,
      cardH,
      sideGap,
      downGap,
      topMargin: Math.max(topMargin, mmToPx(8, settings.dpi)),
      sideMargin,
    };
  }

  const rows = Math.max(1, count);
  return {
    widthPx: sideMargin * 2 + cardW * 2 + sideGap,
    heightPx: topMargin + cardH * rows + downGap * (rows - 1) + Math.max(topMargin, Math.round(15 * scale)),
    cardW,
    cardH,
    sideGap,
    downGap,
    topMargin,
    sideMargin,
  };
}

/**
 * Generates real 300/600 DPI print-ready JPG or PNG order sheet(s).
 * Supports Front-only, Back-only, AND Front+Back pairs (in any order).
 */
export async function generateOrderSheets(
  pairs: IdPair[],
  orientation: PrintOrientation,
  settings: PrintSettings
): Promise<GeneratedOrder[]> {
  const activePairs = getActivePairs(pairs);
  if (activePairs.length === 0) {
    throw new Error('Upload at least one Front or Back ID photo first.');
  }

  const batches: IdPair[][] = [];
  if (settings.sheetLayout === 'a4') {
    for (let i = 0; i < activePairs.length; i += MAX_IDS_PER_A4_PAGE) {
      batches.push(activePairs.slice(i, i + MAX_IDS_PER_A4_PAGE));
    }
  } else {
    batches.push(activePairs);
  }

  const timestamp = Date.now();
  const totalPages = batches.length;
  const results: GeneratedOrder[] = [];
  const mimeType = settings.format === 'png' ? 'image/png' : 'image/jpeg';

  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
    const batch = batches[bIdx];
    const pageNumber = bIdx + 1;
    const dims = computeSheetDimensions(settings, batch.length);

    const startX =
      settings.sheetLayout === 'a4'
        ? Math.round((dims.widthPx - (dims.cardW * 2 + dims.sideGap)) / 2)
        : dims.sideMargin;
    const startY = dims.topMargin;

    const canvas = document.createElement('canvas');
    canvas.width = dims.widthPx;
    canvas.height = dims.heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize canvas rendering context.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dims.widthPx, dims.heightPx);

    for (let r = 0; r < batch.length; r++) {
      const pair = batch[r];
      const frontImg = pair.front ? await loadImage(pair.front.dataUrl) : null;
      const backImg = pair.back ? await loadImage(pair.back.dataUrl) : null;

      const rowY = startY + r * (dims.cardH + dims.downGap);
      const leftX = startX;
      const rightX = startX + dims.cardW + dims.sideGap;

      let leftSide: UploadedCardSide | undefined = pair.front;
      let leftImg: HTMLImageElement | null = frontImg;
      let rightSide: UploadedCardSide | undefined = pair.back;
      let rightImg: HTMLImageElement | null = backImg;
      let mirrorHorizontal = false;
      let rotate180 = false;

      if (orientation === 'reverse') {
        if (settings.reverseStyle === 'swap') {
          leftSide = pair.back;
          leftImg = backImg;
          rightSide = pair.front;
          rightImg = frontImg;
        } else {
          rotate180 = true;
        }
      } else if (orientation === 'flip_reverse') {
        mirrorHorizontal = true;
        if (settings.reverseStyle === 'swap') {
          leftSide = pair.back;
          leftImg = backImg;
          rightSide = pair.front;
          rightImg = frontImg;
        } else {
          rotate180 = true;
        }
      }

      if (leftSide && leftImg) {
        drawCardOnCanvas(ctx, leftImg, leftSide, {
          x: leftX,
          y: rowY,
          w: dims.cardW,
          h: dims.cardH,
          fitMode: settings.fitMode,
          mirrorHorizontal,
          rotate180,
          drawBorder: settings.cardBorder,
          drawCropMarks: settings.cropMarks,
          dpi: settings.dpi,
        });
      }

      if (rightSide && rightImg) {
        drawCardOnCanvas(ctx, rightImg, rightSide, {
          x: rightX,
          y: rowY,
          w: dims.cardW,
          h: dims.cardH,
          fitMode: settings.fitMode,
          mirrorHorizontal,
          rotate180,
          drawBorder: settings.cardBorder,
          drawCropMarks: settings.cropMarks,
          dpi: settings.dpi,
        });
      }

      if (settings.foldLine && pair.front && pair.back) {
        const midX = startX + dims.cardW + dims.sideGap / 2;
        ctx.save();
        ctx.setLineDash([Math.round(settings.dpi / 25), Math.round(settings.dpi / 30)]);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = Math.max(1, Math.round(settings.dpi / 240));
        ctx.beginPath();
        ctx.moveTo(midX, rowY - mmToPx(2, settings.dpi));
        ctx.lineTo(midX, rowY + dims.cardH + mmToPx(2, settings.dpi));
        ctx.stroke();
        ctx.restore();
      }
    }

    const rawBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) =>
          b
            ? resolve(b)
            : reject(
                new Error(
                  `Failed to encode ${settings.format.toUpperCase()} image.`
                )
              ),
        mimeType,
        settings.format === 'jpg' ? settings.quality : undefined
      );
    });

    const finalBlob =
      settings.format === 'jpg'
        ? await injectJpegDpi(rawBlob, settings.dpi)
        : rawBlob;

    const blobUrl = URL.createObjectURL(finalBlob);
    const fileName = buildOrderFileName(
      activePairs.length,
      orientation,
      settings.format,
      pageNumber,
      totalPages,
      timestamp
    );

    results.push({
      id: `${timestamp}_${pageNumber}_${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      blobUrl,
      fileSizeBytes: finalBlob.size,
      widthPx: dims.widthPx,
      heightPx: dims.heightPx,
      dpi: settings.dpi,
      format: settings.format,
      orientation,
      sheetLayout: settings.sheetLayout,
      idCount: batch.length,
      pageNumber,
      totalPages,
      createdAt: timestamp,
    });
  }

  return results;
}

export function downloadOrderFile(order: GeneratedOrder): void {
  const link = document.createElement('a');
  link.href = order.blobUrl;
  link.download = order.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
