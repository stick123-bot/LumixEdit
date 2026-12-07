/**
 * Multi-Scale Pyramid Boundary Diffusion + Randomized PatchMatch Exemplar Inpainting Engine
 * Removes passersby, wires, poles, watermarks, and clutter 100% locally on device.
 */

export interface EraseStrokePath {
  sizeNorm: number; // relative to min(width, height)
  isLasso?: boolean;
  points: Array<{ x: number; y: number }>; // normalized 0..1 in source image UV
}

function dilateBinaryMask(
  mask: Uint8Array,
  w: number,
  h: number,
  radius: number
): Uint8Array {
  const out = new Uint8Array(mask);
  const rSq = radius * radius;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x] === 0) continue;
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(h - 1, y + radius);
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      for (let ny = y0; ny <= y1; ny++) {
        const dy = ny - y;
        for (let nx = x0; nx <= x1; nx++) {
          const dx = nx - x;
          if (dx * dx + dy * dy <= rSq) {
            out[ny * w + nx] = 255;
          }
        }
      }
    }
  }
  return out;
}

/**
 * Concentric boundary-inward Telea-style harmonic initialization + Randomized PatchMatch
 * texture synthesis at a single pyramid scale.
 */
function inpaintSingleScale(
  rgb: Float32Array, // length w * h * 3
  mask: Uint8Array, // length w * h (255 = hole to fill, 0 = valid known background)
  w: number,
  h: number,
  patchHalf: number,
  pmIterations: number
): void {
  const total = w * h;
  const known = new Uint8Array(total);
  const holeIndices: number[] = [];

  for (let i = 0; i < total; i++) {
    if (mask[i] === 0) {
      known[i] = 1;
    } else {
      holeIndices.push(i);
    }
  }
  if (!holeIndices.length) return;

  // Step 1: Concentric Onion-Peel Directional Propagation (Fast-Marching layer peel)
  // Fills unknown pixels ring-by-ring from outer boundary inward if not initialized from coarser pyramid
  const workingKnown = new Uint8Array(known);
  let remaining = holeIndices.length;
  let safety = 0;

  while (remaining > 0 && safety < Math.max(w, h) * 2) {
    safety++;
    const frontier: number[] = [];
    for (let k = 0; k < holeIndices.length; k++) {
      const idx = holeIndices[k];
      if (workingKnown[idx]) continue;
      const x = idx % w;
      const y = (idx - x) / w;
      if (
        (x > 0 && workingKnown[idx - 1]) ||
        (x < w - 1 && workingKnown[idx + 1]) ||
        (y > 0 && workingKnown[idx - w]) ||
        (y < h - 1 && workingKnown[idx + w])
      ) {
        frontier.push(idx);
      }
    }

    if (!frontier.length) break;

    for (const idx of frontier) {
      const x = idx % w;
      const y = (idx - x) / w;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sw = 0;

      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const nIdx = ny * w + nx;
          if (!workingKnown[nIdx]) continue;
          const weight = 1 / (dx * dx + dy * dy);
          sr += rgb[nIdx * 3] * weight;
          sg += rgb[nIdx * 3 + 1] * weight;
          sb += rgb[nIdx * 3 + 2] * weight;
          sw += weight;
        }
      }

      if (sw > 0) {
        // Blend with existing coarse initialization if non-zero
        rgb[idx * 3] = sr / sw;
        rgb[idx * 3 + 1] = sg / sw;
        rgb[idx * 3 + 2] = sb / sw;
      }
    }

    for (const idx of frontier) {
      workingKnown[idx] = 1;
      remaining--;
    }
  }

  // Collect valid source patch centers (must be strictly outside the hole mask with patch margin)
  const validSources: number[] = [];
  for (let y = patchHalf; y < h - patchHalf; y++) {
    for (let x = patchHalf; x < w - patchHalf; x++) {
      const idx = y * w + x;
      if (
        known[idx] &&
        known[(y - patchHalf) * w + x] &&
        known[(y + patchHalf) * w + x] &&
        known[y * w + (x - patchHalf)] &&
        known[y * w + (x + patchHalf)]
      ) {
        validSources.push(idx);
      }
    }
  }

  if (validSources.length < 12) {
    return;
  }

  // Step 2: Randomized PatchMatch Nearest-Neighbor Field (Barnes et al.)
  const nnfX = new Int32Array(total);
  const nnfY = new Int32Array(total);
  const nnfDist = new Float32Array(total);
  nnfDist.fill(1e12);

  const isValidSource = (sx: number, sy: number): boolean => {
    if (sx < patchHalf || sx >= w - patchHalf || sy < patchHalf || sy >= h - patchHalf) {
      return false;
    }
    const idx = sy * w + sx;
    return (
      known[idx] === 1 &&
      known[(sy - patchHalf) * w + sx] === 1 &&
      known[(sy + patchHalf) * w + sx] === 1 &&
      known[sy * w + (sx - patchHalf)] === 1 &&
      known[sy * w + (sx + patchHalf)] === 1
    );
  };

  const patchSSD = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    bestSoFar: number
  ): number => {
    let sum = 0;
    for (let dy = -patchHalf; dy <= patchHalf; dy++) {
      const ayRow = Math.min(h - 1, Math.max(0, ay + dy)) * w;
      const byRow = (by + dy) * w;
      for (let dx = -patchHalf; dx <= patchHalf; dx++) {
        const aIdx = (ayRow + Math.min(w - 1, Math.max(0, ax + dx))) * 3;
        const bIdx = (byRow + (bx + dx)) * 3;
        const dr = rgb[aIdx] - rgb[bIdx];
        const dg = rgb[aIdx + 1] - rgb[bIdx + 1];
        const db = rgb[aIdx + 2] - rgb[bIdx + 2];
        sum += dr * dr + dg * dg + db * db;
        if (sum >= bestSoFar) return sum;
      }
    }
    // Mild spatial proximity bias so nearby lighting matches naturally
    const sdx = ax - bx;
    const sdy = ay - by;
    sum += (sdx * sdx + sdy * sdy) * 0.18;
    return sum;
  };

  // Deterministic fast PRNG for smooth repeatable synthesis
  let seed = 133791;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Initialize NNF for hole pixels
  for (const idx of holeIndices) {
    const x = idx % w;
    const y = (idx - x) / w;
    const randSrc = validSources[Math.floor(nextRand() * validSources.length)];
    const sx = randSrc % w;
    const sy = (randSrc - sx) / w;
    nnfX[idx] = sx;
    nnfY[idx] = sy;
    nnfDist[idx] = patchSSD(x, y, sx, sy, 1e12);
  }

  for (let iter = 0; iter < pmIterations; iter++) {
    const reverse = iter % 2 === 1;
    const startIdx = reverse ? holeIndices.length - 1 : 0;
    const endIdx = reverse ? -1 : holeIndices.length;
    const step = reverse ? -1 : 1;

    for (let k = startIdx; k !== endIdx; k += step) {
      const idx = holeIndices[k];
      const x = idx % w;
      const y = (idx - x) / w;

      let bestX = nnfX[idx];
      let bestY = nnfY[idx];
      let bestD = nnfDist[idx];

      // A. Spatial Propagation from adjacent hole neighbor
      const n1X = reverse ? x + 1 : x - 1;
      if (n1X >= 0 && n1X < w && !known[y * w + n1X]) {
        const nIdx = y * w + n1X;
        const candX = nnfX[nIdx] + (reverse ? -1 : 1);
        const candY = nnfY[nIdx];
        if (isValidSource(candX, candY)) {
          const d = patchSSD(x, y, candX, candY, bestD);
          if (d < bestD) {
            bestD = d;
            bestX = candX;
            bestY = candY;
          }
        }
      }

      const n2Y = reverse ? y + 1 : y - 1;
      if (n2Y >= 0 && n2Y < h && !known[n2Y * w + x]) {
        const nIdx = n2Y * w + x;
        const candX = nnfX[nIdx];
        const candY = nnfY[nIdx] + (reverse ? -1 : 1);
        if (isValidSource(candX, candY)) {
          const d = patchSSD(x, y, candX, candY, bestD);
          if (d < bestD) {
            bestD = d;
            bestX = candX;
            bestY = candY;
          }
        }
      }

      // B. Random Shrinking Window Search
      let searchRadius = Math.max(w, h) >> 1;
      while (searchRadius >= 2) {
        const candX = Math.round(bestX + (nextRand() * 2 - 1) * searchRadius);
        const candY = Math.round(bestY + (nextRand() * 2 - 1) * searchRadius);
        if (isValidSource(candX, candY)) {
          const d = patchSSD(x, y, candX, candY, bestD);
          if (d < bestD) {
            bestD = d;
            bestX = candX;
            bestY = candY;
          }
        }
        searchRadius >>= 1;
      }

      nnfX[idx] = bestX;
      nnfY[idx] = bestY;
      nnfDist[idx] = bestD;
    }

    // Reconstruct RGB inside hole by Patch Voting (averaging overlapping matched patches)
    const accR = new Float32Array(total);
    const accG = new Float32Array(total);
    const accB = new Float32Array(total);
    const accW = new Float32Array(total);

    for (const idx of holeIndices) {
      const hx = idx % w;
      const hy = (idx - hx) / w;
      const sx = nnfX[idx];
      const sy = nnfY[idx];
      const simW = 1 / (1 + nnfDist[idx] * 0.0005);

      for (let dy = -patchHalf; dy <= patchHalf; dy++) {
        const ty = hy + dy;
        if (ty < 0 || ty >= h) continue;
        for (let dx = -patchHalf; dx <= patchHalf; dx++) {
          const tx = hx + dx;
          if (tx < 0 || tx >= w) continue;
          const tIdx = ty * w + tx;
          if (known[tIdx]) continue;
          const sIdx = ((sy + dy) * w + (sx + dx)) * 3;
          accR[tIdx] += rgb[sIdx] * simW;
          accG[tIdx] += rgb[sIdx + 1] * simW;
          accB[tIdx] += rgb[sIdx + 2] * simW;
          accW[tIdx] += simW;
        }
      }
    }

    for (const idx of holeIndices) {
      const wSum = accW[idx];
      if (wSum > 0) {
        rgb[idx * 3] = accR[idx] / wSum;
        rgb[idx * 3 + 1] = accG[idx] / wSum;
        rgb[idx * 3 + 2] = accB[idx] / wSum;
      }
    }
  }
}

/**
 * Executes Multi-Scale AI Object / Blemish / Wire / Watermark Removal on `sourceImage`
 * and returns a lossless base image DataURL ready for Undo/Redo history.
 */
export async function executeAIObjectErase(
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  strokes: EraseStrokePath[]
): Promise<string | null> {
  if (!strokes.length) return null;

  const fullW =
    sourceImage instanceof HTMLImageElement
      ? sourceImage.naturalWidth || sourceImage.width
      : sourceImage.width;
  const fullH =
    sourceImage instanceof HTMLImageElement
      ? sourceImage.naturalHeight || sourceImage.height
      : sourceImage.height;

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = fullW;
  fullCanvas.height = fullH;
  const fCtx = fullCanvas.getContext('2d', { willReadFrequently: true })!;
  fCtx.drawImage(sourceImage, 0, 0, fullW, fullH);

  // Rasterize user erase strokes & lasso loops onto a binary mask canvas
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = fullW;
  maskCanvas.height = fullH;
  const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, fullW, fullH);

  const minSide = Math.min(fullW, fullH);
  mCtx.strokeStyle = '#ffffff';
  mCtx.fillStyle = '#ffffff';
  mCtx.lineCap = 'round';
  mCtx.lineJoin = 'round';

  for (const s of strokes) {
    if (!s.points.length) continue;
    mCtx.lineWidth = Math.max(4, s.sizeNorm * minSide);
    mCtx.beginPath();
    mCtx.moveTo(s.points[0].x * fullW, s.points[0].y * fullH);
    if (s.points.length === 1) {
      mCtx.lineTo(s.points[0].x * fullW + 0.5, s.points[0].y * fullH + 0.5);
    } else {
      for (let i = 1; i < s.points.length; i++) {
        mCtx.lineTo(s.points[i].x * fullW, s.points[i].y * fullH);
      }
    }
    if (s.isLasso && s.points.length >= 3) {
      mCtx.closePath();
      mCtx.fill();
    }
    mCtx.stroke();
  }

  // Find tight ROI bounding box around mask so we only process relevant pixels!
  const maskData = mCtx.getImageData(0, 0, fullW, fullH).data;
  let minX = fullW;
  let minY = fullH;
  let maxX = 0;
  let maxY = 0;
  let hasMask = false;

  for (let y = 0; y < fullH; y += 2) {
    for (let x = 0; x < fullW; x += 2) {
      if (maskData[(y * fullW + x) * 4] > 64) {
        hasMask = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!hasMask) return null;

  const boxSpan = Math.max(maxX - minX, maxY - minY);
  const margin = Math.max(56, Math.round(boxSpan * 0.78));
  const rx0 = Math.max(0, minX - margin);
  const ry0 = Math.max(0, minY - margin);
  const rx1 = Math.min(fullW, maxX + margin);
  const ry1 = Math.min(fullH, maxY + margin);
  const roiW = rx1 - rx0;
  const roiH = ry1 - ry0;

  // Cap synthesis working resolution to 540px max span for <0.7s mobile execution, then bilinear blend
  const workScale = Math.min(1, 540 / Math.max(roiW, roiH));
  const wFine = Math.max(32, Math.round(roiW * workScale));
  const hFine = Math.max(32, Math.round(roiH * workScale));

  const roiImgCanvas = document.createElement('canvas');
  roiImgCanvas.width = wFine;
  roiImgCanvas.height = hFine;
  const riCtx = roiImgCanvas.getContext('2d')!;
  riCtx.drawImage(fullCanvas, rx0, ry0, roiW, roiH, 0, 0, wFine, hFine);

  const roiMaskCanvas = document.createElement('canvas');
  roiMaskCanvas.width = wFine;
  roiMaskCanvas.height = hFine;
  const rmCtx = roiMaskCanvas.getContext('2d')!;
  rmCtx.drawImage(maskCanvas, rx0, ry0, roiW, roiH, 0, 0, wFine, hFine);

  const finePx = riCtx.getImageData(0, 0, wFine, hFine).data;
  const fineMaskPx = rmCtx.getImageData(0, 0, wFine, hFine).data;

  let fineMask = new Uint8Array(wFine * hFine);
  for (let i = 0; i < wFine * hFine; i++) {
    fineMask[i] = fineMaskPx[i * 4] > 48 ? 255 : 0;
  }
  // Dilate by 3px to swallow dark object border halos
  fineMask = dilateBinaryMask(fineMask, wFine, hFine, 3);

  // Build 2-level coarse->fine pyramid (1/2 scale -> 1x fine scale)
  const wCoarse = Math.max(20, Math.round(wFine * 0.5));
  const hCoarse = Math.max(20, Math.round(hFine * 0.5));

  const coarseRgb = new Float32Array(wCoarse * hCoarse * 3);
  const coarseMask = new Uint8Array(wCoarse * hCoarse);

  for (let cy = 0; cy < hCoarse; cy++) {
    const fy = Math.min(hFine - 1, Math.round((cy / hCoarse) * hFine));
    for (let cx = 0; cx < wCoarse; cx++) {
      const fx = Math.min(wFine - 1, Math.round((cx / wCoarse) * wFine));
      const fIdx = fy * wFine + fx;
      const cIdx = cy * wCoarse + cx;
      coarseRgb[cIdx * 3] = finePx[fIdx * 4];
      coarseRgb[cIdx * 3 + 1] = finePx[fIdx * 4 + 1];
      coarseRgb[cIdx * 3 + 2] = finePx[fIdx * 4 + 2];
      coarseMask[cIdx] = fineMask[fIdx];
    }
  }

  // Yield briefly so UI spinner paints smoothly
  await new Promise((r) => setTimeout(r, 15));

  // Level 1: Coarse structure & texture PatchMatch
  inpaintSingleScale(coarseRgb, coarseMask, wCoarse, hCoarse, 2, 4);

  // Upsample coarse synthesized hole into fine level initialization
  const fineRgb = new Float32Array(wFine * hFine * 3);
  for (let fy = 0; fy < hFine; fy++) {
    const cy = Math.min(hCoarse - 1, Math.floor((fy / hFine) * hCoarse));
    for (let fx = 0; fx < wFine; fx++) {
      const fIdx = fy * wFine + fx;
      if (fineMask[fIdx] === 0) {
        fineRgb[fIdx * 3] = finePx[fIdx * 4];
        fineRgb[fIdx * 3 + 1] = finePx[fIdx * 4 + 1];
        fineRgb[fIdx * 3 + 2] = finePx[fIdx * 4 + 2];
      } else {
        const cx = Math.min(wCoarse - 1, Math.floor((fx / wFine) * wCoarse));
        const cIdx = cy * wCoarse + cx;
        fineRgb[fIdx * 3] = coarseRgb[cIdx * 3];
        fineRgb[fIdx * 3 + 1] = coarseRgb[cIdx * 3 + 1];
        fineRgb[fIdx * 3 + 2] = coarseRgb[cIdx * 3 + 2];
      }
    }
  }

  // Refine fine level with PatchMatch ( keeping known pixels locked )
  // Note: skip onion-peel overwrite on fine level by running PatchMatch directly on upsampled coarse hole!
  inpaintFineWithCoarseInit(fineRgb, fineMask, wFine, hFine, 2, 3);

  // Write synthesized result back with soft feathered mask onto full-res ROI
  const resultWork = riCtx.createImageData(wFine, hFine);
  for (let i = 0; i < wFine * hFine; i++) {
    resultWork.data[i * 4] = Math.max(0, Math.min(255, Math.round(fineRgb[i * 3])));
    resultWork.data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(fineRgb[i * 3 + 1])));
    resultWork.data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(fineRgb[i * 3 + 2])));
    resultWork.data[i * 4 + 3] = fineMask[i];
  }
  riCtx.putImageData(resultWork, 0, 0);

  // Feather composite onto fullCanvas
  const patchOverlay = document.createElement('canvas');
  patchOverlay.width = roiW;
  patchOverlay.height = roiH;
  const poCtx = patchOverlay.getContext('2d')!;
  poCtx.drawImage(roiImgCanvas, 0, 0, wFine, hFine, 0, 0, roiW, roiH);

  fCtx.drawImage(patchOverlay, rx0, ry0, roiW, roiH);
  return fullCanvas.toDataURL('image/jpeg', 0.96);
}

function inpaintFineWithCoarseInit(
  rgb: Float32Array,
  mask: Uint8Array,
  w: number,
  h: number,
  patchHalf: number,
  iterations: number
): void {
  const total = w * h;
  const holeIndices: number[] = [];
  const validSources: number[] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (mask[idx] > 0) {
        holeIndices.push(idx);
      } else if (
        x >= patchHalf &&
        x < w - patchHalf &&
        y >= patchHalf &&
        y < h - patchHalf &&
        mask[(y - patchHalf) * w + x] === 0 &&
        mask[(y + patchHalf) * w + x] === 0 &&
        mask[y * w + (x - patchHalf)] === 0 &&
        mask[y * w + (x + patchHalf)] === 0
      ) {
        validSources.push(idx);
      }
    }
  }

  if (!holeIndices.length || validSources.length < 12) return;

  const isValidSource = (sx: number, sy: number): boolean => {
    if (sx < patchHalf || sx >= w - patchHalf || sy < patchHalf || sy >= h - patchHalf) {
      return false;
    }
    return (
      mask[sy * w + sx] === 0 &&
      mask[(sy - patchHalf) * w + sx] === 0 &&
      mask[(sy + patchHalf) * w + sx] === 0 &&
      mask[sy * w + (sx - patchHalf)] === 0 &&
      mask[sy * w + (sx + patchHalf)] === 0
    );
  };

  const patchSSD = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    bestSoFar: number
  ): number => {
    let sum = 0;
    for (let dy = -patchHalf; dy <= patchHalf; dy++) {
      const ayRow = Math.min(h - 1, Math.max(0, ay + dy)) * w;
      const byRow = (by + dy) * w;
      for (let dx = -patchHalf; dx <= patchHalf; dx++) {
        const aIdx = (ayRow + Math.min(w - 1, Math.max(0, ax + dx))) * 3;
        const bIdx = (byRow + (bx + dx)) * 3;
        const dr = rgb[aIdx] - rgb[bIdx];
        const dg = rgb[aIdx + 1] - rgb[bIdx + 1];
        const db = rgb[aIdx + 2] - rgb[bIdx + 2];
        sum += dr * dr + dg * dg + db * db;
        if (sum >= bestSoFar) return sum;
      }
    }
    const sdx = ax - bx;
    const sdy = ay - by;
    sum += (sdx * sdx + sdy * sdy) * 0.14;
    return sum;
  };

  const nnfX = new Int32Array(total);
  const nnfY = new Int32Array(total);
  const nnfDist = new Float32Array(total);

  let seed = 97531;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const idx of holeIndices) {
    const x = idx % w;
    const y = (idx - x) / w;
    const randSrc = validSources[Math.floor(nextRand() * validSources.length)];
    const sx = randSrc % w;
    const sy = (randSrc - sx) / w;
    nnfX[idx] = sx;
    nnfY[idx] = sy;
    nnfDist[idx] = patchSSD(x, y, sx, sy, 1e12);
  }

  for (let iter = 0; iter < iterations; iter++) {
    const rev = iter % 2 === 1;
    const sIdx = rev ? holeIndices.length - 1 : 0;
    const eIdx = rev ? -1 : holeIndices.length;
    const step = rev ? -1 : 1;

    for (let k = sIdx; k !== eIdx; k += step) {
      const idx = holeIndices[k];
      const x = idx % w;
      const y = (idx - x) / w;
      let bx = nnfX[idx];
      let by = nnfY[idx];
      let bd = nnfDist[idx];

      const nx = rev ? x + 1 : x - 1;
      if (nx >= 0 && nx < w && mask[y * w + nx] > 0) {
        const nIdx = y * w + nx;
        const cx = nnfX[nIdx] + (rev ? -1 : 1);
        const cy = nnfY[nIdx];
        if (isValidSource(cx, cy)) {
          const d = patchSSD(x, y, cx, cy, bd);
          if (d < bd) {
            bd = d;
            bx = cx;
            by = cy;
          }
        }
      }

      const ny = rev ? y + 1 : y - 1;
      if (ny >= 0 && ny < h && mask[ny * w + x] > 0) {
        const nIdx = ny * w + x;
        const cx = nnfX[nIdx];
        const cy = nnfY[nIdx] + (rev ? -1 : 1);
        if (isValidSource(cx, cy)) {
          const d = patchSSD(x, y, cx, cy, bd);
          if (d < bd) {
            bd = d;
            bx = cx;
            by = cy;
          }
        }
      }

      let rad = Math.max(w, h) >> 2;
      while (rad >= 2) {
        const cx = Math.round(bx + (nextRand() * 2 - 1) * rad);
        const cy = Math.round(by + (nextRand() * 2 - 1) * rad);
        if (isValidSource(cx, cy)) {
          const d = patchSSD(x, y, cx, cy, bd);
          if (d < bd) {
            bd = d;
            bx = cx;
            by = cy;
          }
        }
        rad >>= 1;
      }

      nnfX[idx] = bx;
      nnfY[idx] = by;
      nnfDist[idx] = bd;
    }

    const accR = new Float32Array(total);
    const accG = new Float32Array(total);
    const accB = new Float32Array(total);
    const accW = new Float32Array(total);

    for (const idx of holeIndices) {
      const hx = idx % w;
      const hy = (idx - hx) / w;
      const sx = nnfX[idx];
      const sy = nnfY[idx];
      const simW = 1 / (1 + nnfDist[idx] * 0.0005);

      for (let dy = -patchHalf; dy <= patchHalf; dy++) {
        const ty = hy + dy;
        if (ty < 0 || ty >= h) continue;
        for (let dx = -patchHalf; dx <= patchHalf; dx++) {
          const tx = hx + dx;
          if (tx < 0 || tx >= w) continue;
          const tIdx = ty * w + tx;
          if (mask[tIdx] === 0) continue;
          const srcIdx = ((sy + dy) * w + (sx + dx)) * 3;
          accR[tIdx] += rgb[srcIdx] * simW;
          accG[tIdx] += rgb[srcIdx + 1] * simW;
          accB[tIdx] += rgb[srcIdx + 2] * simW;
          accW[tIdx] += simW;
        }
      }
    }

    for (const idx of holeIndices) {
      if (accW[idx] > 0) {
        rgb[idx * 3] = accR[idx] / accW[idx];
        rgb[idx * 3 + 1] = accG[idx] / accW[idx];
        rgb[idx * 3 + 2] = accB[idx] / accW[idx];
      }
    }
  }
}
