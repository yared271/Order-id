import type { UploadedCardSide } from '../types/order';

/**
 * Generates clean, clearly-marked synthetic SAMPLE ID card images (Front & Back)
 * so users can test Normal, Reverse, and Flip + Reverse layouts immediately without real IDs.
 */
function createSampleCanvas(side: 'front' | 'back'): UploadedCardSide {
  const w = 1011;
  const h = 638;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Soft guilloche-inspired mint/slate card surface
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#EDF5F0');
  grad.addColorStop(0.5, '#F8FAFC');
  grad.addColorStop(1, '#E6F2EE');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle decorative curve lines
  ctx.save();
  ctx.strokeStyle = 'rgba(29, 78, 216, 0.06)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.ellipse(w * 0.72, h * 0.5, 180 + i * 24, 110 + i * 16, 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Outer card frame
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  if (side === 'front') {
    // Top bar accent
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(42, 42, 110, 62);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('SAMPLE', 55, 80);

    // Header text
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('Digital ID Card — Front Side', 174, 72);
    ctx.fillStyle = '#475569';
    ctx.font = '500 20px sans-serif';
    ctx.fillText('TEST SPECIMEN  ·  CR80 (85.6 × 53.98 mm)', 174, 102);

    // Portrait placeholder box
    ctx.fillStyle = '#DCE4EE';
    ctx.fillRect(52, 148, 270, 340);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 148, 270, 340);

    // Minimalist silhouette icon
    ctx.fillStyle = '#64748B';
    ctx.beginPath();
    ctx.arc(187, 270, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(187, 430, 96, 70, 0, Math.PI, 0, false);
    ctx.fill();

    // Sample text fields
    const fields = [
      ['Full Name', 'Alex Sample Citizen'],
      ['Date of Birth', '1998 / Jan / 15'],
      ['Gender', 'Not Specified'],
      ['Expiry Date', '2032 / Dec / 31'],
    ];
    let fy = 178;
    for (const [label, value] of fields) {
      ctx.fillStyle = '#64748B';
      ctx.font = '600 18px sans-serif';
      ctx.fillText(label, 366, fy);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(value, 366, fy + 34);
      fy += 82;
    }

    // Barcode graphic
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 18px monospace';
    ctx.fillText('FAN: 0000-1111-2222-3333', 366, 514);
    for (let x = 366; x < 680; x += 6) {
      const barW = (x * 13) % 4 === 0 ? 4 : 2;
      ctx.fillRect(x, 526, barW, 56);
    }

    // Diagonal sample indicator
    ctx.fillStyle = '#1D4ED8';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('FRONT SIDE', 790, 578);
  } else {
    // Back side fields
    const leftFields = [
      ['Phone Number', '0900-000-000'],
      ['Nationality', 'Specimen Demo'],
      ['Region', 'Central Zone'],
      ['City', 'Sample District'],
      ['FIN Number', '9999-8888-7777'],
    ];
    let by = 82;
    for (const [label, value] of leftFields) {
      ctx.fillStyle = '#64748B';
      ctx.font = '600 18px sans-serif';
      ctx.fillText(label, 54, by);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 27px sans-serif';
      ctx.fillText(value, 54, by + 34);
      by += 92;
    }

    // Crisp synthetic QR matrix box
    const qrX = 530;
    const qrY = 66;
    const qrSize = 420;
    const cells = 21;
    const cellSize = qrSize / cells;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrX - 14, qrY - 14, qrSize + 28, qrSize + 28);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(qrX - 14, qrY - 14, qrSize + 28, qrSize + 28);

    ctx.fillStyle = '#0F172A';
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          if (border || inner) {
            ctx.fillRect(qrX + (c0 + c) * cellSize, qrY + (r0 + r) * cellSize, cellSize + 0.5, cellSize + 0.5);
          }
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, cells - 7);
    drawFinder(cells - 7, 0);

    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const inFinder =
          (r < 8 && c < 8) || (r < 8 && c > cells - 9) || (r > cells - 9 && c < 8);
        if (inFinder) continue;
        if (((r * 17 + c * 31 + r * c * 7) % 11) < 5) {
          ctx.fillRect(qrX + c * cellSize, qrY + r * cellSize, cellSize + 0.5, cellSize + 0.5);
        }
      }
    }

    // Bottom Serial / Back label
    ctx.fillStyle = '#475569';
    ctx.font = '600 18px monospace';
    ctx.fillText('SN: 00000000  ·  DEMO SHEET ONLY', 54, 578);
    ctx.fillStyle = '#1D4ED8';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('BACK SIDE', 810, 578);
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const approxBytes = Math.round((dataUrl.length * 3) / 4);

  return {
    id: `sample_${side}_${Date.now()}`,
    dataUrl,
    fileName: `sample_id_${side}.jpg`,
    fileSizeBytes: approxBytes,
    width: w,
    height: h,
    rotation: 0,
  };
}

export function generateSampleIdPair(): {
  front: UploadedCardSide;
  back: UploadedCardSide;
} {
  return {
    front: createSampleCanvas('front'),
    back: createSampleCanvas('back'),
  };
}
