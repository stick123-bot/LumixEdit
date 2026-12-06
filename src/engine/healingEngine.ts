import { HealingSpot } from '../types/editor';

/**
 * Automatically finds the cleanest surrounding skin patch near (x, y)
 * by evaluating 8 candidate directions around radius * 2.3 and picking
 * the patch with lowest edge variance and closest color distance.
 */
export function findBestHealingSource(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  targetXNorm: number,
  targetYNorm: number,
  radiusNorm: number
): { srcX: number; srcY: number } {
  const minDim = Math.min(width, height);
  const rPx = Math.max(4, Math.round(radiusNorm * minDim));
  const cx = Math.round(targetXNorm * width);
  const cy = Math.round(targetYNorm * height);

  // Sample ring mean around target perimeter for reference skin tone
  const ringDist = rPx * 1.35;
  let refR = 0;
  let refG = 0;
  let refB = 0;
  let refCount = 0;

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const sx = Math.min(width - 1, Math.max(0, Math.round(cx + Math.cos(ang) * ringDist)));
    const sy = Math.min(height - 1, Math.max(0, Math.round(cy + Math.sin(ang) * ringDist)));
    const p = ctx.getImageData(sx, sy, 1, 1).data;
    refR += p[0];
    refG += p[1];
    refB += p[2];
    refCount++;
  }
  refR /= refCount;
  refG /= refCount;
  refB /= refCount;

  let bestScore = Infinity;
  let bestSrcX = Math.min(0.96, Math.max(0.04, targetXNorm + radiusNorm * 2.2));
  let bestSrcY = targetYNorm;

  const searchDist = rPx * 2.35;
  const patchHalf = Math.min(10, Math.max(3, Math.floor(rPx * 0.6)));

  for (let dir = 0; dir < 8; dir++) {
    const ang = (dir / 8) * Math.PI * 2;
    const candX = Math.round(cx + Math.cos(ang) * searchDist);
    const candY = Math.round(cy + Math.sin(ang) * searchDist);

    if (
      candX - patchHalf < 1 ||
      candX + patchHalf >= width - 1 ||
      candY - patchHalf < 1 ||
      candY + patchHalf >= height - 1
    ) {
      continue;
    }

    const patchSize = patchHalf * 2 + 1;
    const imgData = ctx.getImageData(
      candX - patchHalf,
      candY - patchHalf,
      patchSize,
      patchSize
    ).data;

    let meanR = 0;
    let meanG = 0;
    let meanB = 0;
    const n = patchSize * patchSize;
    for (let i = 0; i < n * 4; i += 4) {
      meanR += imgData[i];
      meanG += imgData[i + 1];
      meanB += imgData[i + 2];
    }
    meanR /= n;
    meanG /= n;
    meanB /= n;

    // Variance measures texture/hair/edge sharpness; we prefer smooth skin
    let variance = 0;
    for (let i = 0; i < n * 4; i += 4) {
      const dr = imgData[i] - meanR;
      const dg = imgData[i + 1] - meanG;
      const db = imgData[i + 2] - meanB;
      variance += dr * dr + dg * dg + db * db;
    }
    variance /= n;

    const colorDiff =
      Math.pow(meanR - refR, 2) +
      Math.pow(meanG - refG, 2) +
      Math.pow(meanB - refB, 2);

    const score = variance * 1.4 + colorDiff * 0.85;
    if (score < bestScore) {
      bestScore = score;
      bestSrcX = candX / width;
      bestSrcY = candY / height;
    }
  }

  return { srcX: bestSrcX, srcY: bestSrcY };
}

/**
 * Renders the source image + non-destructive blemish healing spots onto a canvas.
 * Uses luminance/color offset compensation + cosine radial feathering for invisible seams.
 */
export function applyHealingSpotsToCanvas(
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  spots: HealingSpot[],
  targetCanvas: HTMLCanvasElement
): HTMLCanvasElement {
  const width =
    sourceImage instanceof HTMLImageElement
      ? sourceImage.naturalWidth || sourceImage.width
      : sourceImage.width;
  const height =
    sourceImage instanceof HTMLImageElement
      ? sourceImage.naturalHeight || sourceImage.height
      : sourceImage.height;

  if (targetCanvas.width !== width || targetCanvas.height !== height) {
    targetCanvas.width = width;
    targetCanvas.height = height;
  }

  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return targetCanvas;

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(sourceImage, 0, 0, width, height);

  if (!spots.length) return targetCanvas;

  const minDim = Math.min(width, height);

  for (const spot of spots) {
    const r = Math.max(3, Math.round(spot.radius * minDim));
    const dstCx = Math.round(spot.x * width);
    const dstCy = Math.round(spot.y * height);
    const srcCx = Math.round(spot.srcX * width);
    const srcCy = Math.round(spot.srcY * height);

    const x0 = Math.max(0, dstCx - r);
    const y0 = Math.max(0, dstCy - r);
    const x1 = Math.min(width - 1, dstCx + r);
    const y1 = Math.min(height - 1, dstCy + r);
    const boxW = x1 - x0 + 1;
    const boxH = y1 - y0 + 1;
    if (boxW <= 1 || boxH <= 1) continue;

    const dstData = ctx.getImageData(x0, y0, boxW, boxH);
    const dstPx = dstData.data;

    const sx0 = Math.min(width - boxW, Math.max(0, srcCx - (dstCx - x0)));
    const sy0 = Math.min(height - boxH, Math.max(0, srcCy - (dstCy - y0)));
    const srcPx = ctx.getImageData(sx0, sy0, boxW, boxH).data;

    // Compute perimeter color difference for seamless tone matching
    let diffR = 0;
    let diffG = 0;
    let diffB = 0;
    let ringCount = 0;

    for (let py = 0; py < boxH; py++) {
      for (let px = 0; px < boxW; px++) {
        const dx = x0 + px - dstCx;
        const dy = y0 + py - dstCy;
        const dist = Math.sqrt(dx * dx + dy * dy) / r;
        if (dist >= 0.72 && dist <= 1.0) {
          const idx = (py * boxW + px) * 4;
          diffR += dstPx[idx] - srcPx[idx];
          diffG += dstPx[idx + 1] - srcPx[idx + 1];
          diffB += dstPx[idx + 2] - srcPx[idx + 2];
          ringCount++;
        }
      }
    }

    if (ringCount > 0) {
      diffR /= ringCount;
      diffG /= ringCount;
      diffB /= ringCount;
    }

    for (let py = 0; py < boxH; py++) {
      for (let px = 0; px < boxW; px++) {
        const dx = x0 + px - dstCx;
        const dy = y0 + py - dstCy;
        const dist = Math.sqrt(dx * dx + dy * dy) / r;
        if (dist >= 1.0) continue;

        // Smooth cosine feather from 0.45..1.0
        const t = dist <= 0.42 ? 1.0 : 0.5 * (1.0 + Math.cos(((dist - 0.42) / 0.58) * Math.PI));
        const idx = (py * boxW + px) * 4;

        const healedR = Math.min(255, Math.max(0, srcPx[idx] + diffR));
        const healedG = Math.min(255, Math.max(0, srcPx[idx + 1] + diffG));
        const healedB = Math.min(255, Math.max(0, srcPx[idx + 2] + diffB));

        dstPx[idx] = Math.round(dstPx[idx] * (1 - t) + healedR * t);
        dstPx[idx + 1] = Math.round(dstPx[idx + 1] * (1 - t) + healedG * t);
        dstPx[idx + 2] = Math.round(dstPx[idx + 2] * (1 - t) + healedB * t);
      }
    }

    ctx.putImageData(dstData, x0, y0);
  }

  return targetCanvas;
}
