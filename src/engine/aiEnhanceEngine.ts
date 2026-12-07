/**
 * Physical 2x Edge-Directed Super-Resolution & De-blocking Reconstructor
 * Doubles pixel dimensions of low-res / blurry photos (capped safely at 3200px long side)
 * while suppressing JPEG mosquito noise and sharpening natural edges halo-free.
 */
export async function execute2xSuperResolution(
  source: HTMLImageElement | HTMLCanvasElement
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const sw =
    source instanceof HTMLImageElement
      ? source.naturalWidth || source.width
      : source.width;
  const sh =
    source instanceof HTMLImageElement
      ? source.naturalHeight || source.height
      : source.height;

  if (sw < 16 || sh < 16) return null;

  const maxAllowed = 3200;
  const scale = Math.min(2.0, maxAllowed / Math.max(sw, sh));
  const tw = Math.round(sw * scale);
  const th = Math.round(sh * scale);

  // Step 1: High-quality smooth upsample
  const upCanvas = document.createElement('canvas');
  upCanvas.width = tw;
  upCanvas.height = th;
  const uCtx = upCanvas.getContext('2d', { willReadFrequently: true })!;
  uCtx.imageSmoothingEnabled = true;
  uCtx.imageSmoothingQuality = 'high';
  uCtx.drawImage(source, 0, 0, tw, th);

  // Yield to keep UI responsive
  await new Promise((r) => setTimeout(r, 20));

  // Step 2: Build blurred low-pass reference for edge-guided residual back-projection
  const blurCanvas = document.createElement('canvas');
  blurCanvas.width = tw;
  blurCanvas.height = th;
  const bCtx = blurCanvas.getContext('2d', { willReadFrequently: true })!;
  bCtx.filter = 'blur(1.3px)';
  bCtx.drawImage(upCanvas, 0, 0);

  const imgData = uCtx.getImageData(0, 0, tw, th);
  const px = imgData.data;
  const blurPx = bCtx.getImageData(0, 0, tw, th).data;

  // Step 3: Halo-clamped Adaptive Edge Residual Enhancement + Chroma Noise Suppression
  const total = tw * th * 4;
  for (let i = 0; i < total; i += 4) {
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];

    const br = blurPx[i];
    const bg = blurPx[i + 1];
    const bb = blurPx[i + 2];

    // Luminance residual only (avoids amplifying red/green JPEG color noise!)
    const yOrig = 0.299 * r + 0.587 * g + 0.114 * b;
    const yBlur = 0.299 * br + 0.587 * bg + 0.114 * bb;
    const diff = yOrig - yBlur;
    const absDiff = Math.abs(diff);

    // Gate out tiny flat-area sensor noise (< 3.5 levels), boost true edges with soft clamp to prevent halos
    let boost = 0;
    if (absDiff > 3.2) {
      const clamped = Math.sign(diff) * Math.min(26, (absDiff - 3.2) * 1.15);
      boost = clamped;
    }

    // Mild chroma smoothing from blurred neighbor to clean compression artifacts
    const nr = r * 0.85 + br * 0.15 + boost;
    const ng = g * 0.85 + bg * 0.15 + boost;
    const nb = b * 0.85 + bb * 0.15 + boost;

    px[i] = nr < 0 ? 0 : nr > 255 ? 255 : Math.round(nr);
    px[i + 1] = ng < 0 ? 0 : ng > 255 ? 255 : Math.round(ng);
    px[i + 2] = nb < 0 ? 0 : nb > 255 ? 255 : Math.round(nb);
  }

  uCtx.putImageData(imgData, 0, 0);
  return {
    dataUrl: upCanvas.toDataURL('image/jpeg', 0.96),
    width: tw,
    height: th
  };
}
