import {
  FilesetResolver,
  ImageSegmenter,
  InteractiveSegmenter
} from '@mediapipe/tasks-vision';
import { AICutoutParams } from '../types/editor';

let portraitSegmenterPromise: Promise<ImageSegmenter | null> | null = null;
let interactiveSegmenterPromise: Promise<InteractiveSegmenter | null> | null = null;

const bgImageCache = new Map<string, HTMLImageElement>();

function getCachedBgImage(src: string, onLoad?: () => void): HTMLImageElement | null {
  let img = bgImageCache.get(src);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    if (onLoad) img.onload = onLoad;
    img.src = src;
    bgImageCache.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export async function getPortraitSegmenter(): Promise<ImageSegmenter | null> {
  if (!portraitSegmenterPromise) {
    portraitSegmenterPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
        return await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: './mediapipe/selfie_segmenter.tflite',
            delegate: 'GPU'
          },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: true
        });
      } catch {
        try {
          const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
          return await ImageSegmenter.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: './mediapipe/selfie_segmenter.tflite',
              delegate: 'CPU'
            },
            runningMode: 'IMAGE',
            outputCategoryMask: true,
            outputConfidenceMasks: true
          });
        } catch (err) {
          console.warn('Portrait ImageSegmenter init failed:', err);
          return null;
        }
      }
    })();
  }
  return portraitSegmenterPromise;
}

export async function getMagicTouchSegmenter(): Promise<InteractiveSegmenter | null> {
  if (!interactiveSegmenterPromise) {
    interactiveSegmenterPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
        return await InteractiveSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: './mediapipe/magic_touch.tflite',
            delegate: 'GPU'
          },
          outputCategoryMask: true,
          outputConfidenceMasks: true
        });
      } catch {
        try {
          const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
          return await InteractiveSegmenter.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: './mediapipe/magic_touch.tflite',
              delegate: 'CPU'
            },
            outputCategoryMask: true,
            outputConfidenceMasks: true
          });
        } catch (err) {
          console.warn('InteractiveSegmenter init failed:', err);
          return null;
        }
      }
    })();
  }
  return interactiveSegmenterPromise;
}

function prepareSegmentationWorkCanvas(
  source: HTMLCanvasElement | HTMLImageElement,
  maxSide = 512
): HTMLCanvasElement {
  const sw =
    source instanceof HTMLImageElement
      ? source.naturalWidth || source.width
      : source.width;
  const sh =
    source instanceof HTMLImageElement
      ? source.naturalHeight || source.height
      : source.height;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(64, Math.round(sw * scale));
  const h = Math.max(64, Math.round(sh * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(source, 0, 0, w, h);
  return c;
}

function refineConfidenceFloatToBytes(
  floats: Float32Array,
  invert = false
): Uint8Array {
  const out = new Uint8Array(floats.length);
  for (let i = 0; i < floats.length; i++) {
    const raw = invert ? 1 - floats[i] : floats[i];
    // Smooth steep S-curve around 0.48 to eliminate background haze while keeping soft hair edges
    const t = Math.max(0, Math.min(1, (raw - 0.22) / 0.56));
    const smooth = t * t * (3 - 2 * t);
    out[i] = Math.round(smooth * 255);
  }
  return out;
}

/**
 * Runs automatic AI human/subject cutout using local selfie_segmenter.tflite,
 * with automatic fallback to InteractiveSegmenter center-subject detection for non-human / stylized subjects.
 */
export async function runAutoSubjectCutout(
  source: HTMLCanvasElement | HTMLImageElement
): Promise<{ maskWidth: number; maskHeight: number; alphaMask: Uint8Array } | null> {
  const work = prepareSegmentationWorkCanvas(source, 512);
  const seg = await getPortraitSegmenter();

  if (seg) {
    try {
      const res = seg.segment(work);
      let maskBytes: Uint8Array | null = null;

      if (res.confidenceMasks && res.confidenceMasks.length > 0) {
        // In MediaPipe selfie_segmenter, mask[0] is person (or if 2 masks, mask[1] is foreground)
        const fgMask =
          res.confidenceMasks.length > 1
            ? res.confidenceMasks[1].getAsFloat32Array()
            : res.confidenceMasks[0].getAsFloat32Array();
        maskBytes = refineConfidenceFloatToBytes(fgMask, false);
      } else if (res.categoryMask) {
        const cats = res.categoryMask.getAsUint8Array();
        maskBytes = new Uint8Array(cats.length);
        for (let i = 0; i < cats.length; i++) {
          maskBytes[i] = cats[i] > 0 ? 255 : 0;
        }
      }
      res.close();

      if (maskBytes) {
        let fgPixels = 0;
        for (let i = 0; i < maskBytes.length; i++) {
          if (maskBytes[i] > 128) fgPixels++;
        }
        const ratio = fgPixels / maskBytes.length;
        // If portrait segmenter detected a valid subject (between 1.5% and 96% of frame), return it!
        if (ratio >= 0.015 && ratio <= 0.96) {
          return {
            maskWidth: work.width,
            maskHeight: work.height,
            alphaMask: maskBytes
          };
        }
      }
    } catch (err) {
      console.warn('Portrait segmentation error:', err);
    }
  }

  // Fallback: center-point Magic Touch segmentation for pets, products, food, or illustrations
  return runMagicTouchCutout(source, 0.5, 0.52, null, 'replace');
}

/**
 * Runs point-prompted Magic Touch AI segmentation (`magic_touch.tflite`) on ANY tapped object!
 */
export async function runMagicTouchCutout(
  source: HTMLCanvasElement | HTMLImageElement,
  tapXNorm: number,
  tapYNorm: number,
  existing: { maskWidth: number; maskHeight: number; alphaMask: Uint8Array } | null,
  combineMode: 'replace' | 'add' | 'subtract' = 'add'
): Promise<{ maskWidth: number; maskHeight: number; alphaMask: Uint8Array } | null> {
  const work = prepareSegmentationWorkCanvas(source, 512);
  const magic = await getMagicTouchSegmenter();
  if (!magic) return null;

  try {
    const res = magic.segment(work, {
      keypoint: {
        x: Math.max(0.01, Math.min(0.99, tapXNorm)),
        y: Math.max(0.01, Math.min(0.99, tapYNorm))
      }
    });

    let newBytes: Uint8Array | null = null;
    if (res.confidenceMasks && res.confidenceMasks.length > 0) {
      // Check tap pixel in mask[0] to confirm polarity (some builds put foreground in [0] or [1])
      const m0 = res.confidenceMasks[0].getAsFloat32Array();
      const tx = Math.min(work.width - 1, Math.max(0, Math.round(tapXNorm * work.width)));
      const ty = Math.min(work.height - 1, Math.max(0, Math.round(tapYNorm * work.height)));
      const tapVal = m0[ty * work.width + tx];
      if (tapVal >= 0.45 || res.confidenceMasks.length === 1) {
        newBytes = refineConfidenceFloatToBytes(m0, tapVal < 0.35);
      } else {
        const m1 = res.confidenceMasks[1].getAsFloat32Array();
        newBytes = refineConfidenceFloatToBytes(m1, false);
      }
    } else if (res.categoryMask) {
      const cats = res.categoryMask.getAsUint8Array();
      const tx = Math.min(work.width - 1, Math.max(0, Math.round(tapXNorm * work.width)));
      const ty = Math.min(work.height - 1, Math.max(0, Math.round(tapYNorm * work.height)));
      const targetCat = cats[ty * work.width + tx];
      newBytes = new Uint8Array(cats.length);
      for (let i = 0; i < cats.length; i++) {
        newBytes[i] = cats[i] === targetCat ? 255 : 0;
      }
    }
    res.close();

    if (!newBytes) return null;

    if (
      existing &&
      combineMode !== 'replace' &&
      existing.maskWidth === work.width &&
      existing.maskHeight === work.height
    ) {
      const merged = new Uint8Array(existing.alphaMask);
      if (combineMode === 'add') {
        for (let i = 0; i < merged.length; i++) {
          merged[i] = Math.max(merged[i], newBytes[i]);
        }
      } else {
        for (let i = 0; i < merged.length; i++) {
          merged[i] = Math.max(0, merged[i] - newBytes[i]);
        }
      }
      return {
        maskWidth: work.width,
        maskHeight: work.height,
        alphaMask: merged
      };
    }

    return {
      maskWidth: work.width,
      maskHeight: work.height,
      alphaMask: newBytes
    };
  } catch (err) {
    console.warn('Magic touch segmentation failed:', err);
    return null;
  }
}

/**
 * Manual Keep (+) / Erase (-) brush refinement on the 8-bit cutout mask.
 */
export function paintCutoutMaskBrush(
  mask: Uint8Array,
  maskW: number,
  maskH: number,
  isKeep: boolean,
  normX: number,
  normY: number,
  radiusNorm: number
): void {
  const minSide = Math.min(maskW, maskH);
  const rPx = Math.max(2, radiusNorm * minSide);
  const rSq = rPx * rPx;
  const cx = normX * maskW;
  const cy = normY * maskH;

  const x0 = Math.max(0, Math.floor(cx - rPx));
  const x1 = Math.min(maskW - 1, Math.ceil(cx + rPx));
  const y0 = Math.max(0, Math.floor(cy - rPx));
  const y1 = Math.min(maskH - 1, Math.ceil(cy + rPx));

  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dSq = dx * dx + dy * dy;
      if (dSq >= rSq) continue;
      const falloff = 1 - dSq / rSq;
      const delta = Math.round(falloff * 215);
      const idx = y * maskW + x;
      mask[idx] = isKeep
        ? Math.min(255, mask[idx] + delta)
        : Math.max(0, mask[idx] - delta);
    }
  }
}

function buildMaskCanvas(
  cutout: AICutoutParams,
  targetW: number,
  targetH: number
): HTMLCanvasElement | null {
  if (!cutout.alphaMask || cutout.maskWidth <= 0 || cutout.maskHeight <= 0) {
    return null;
  }

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = cutout.maskWidth;
  rawCanvas.height = cutout.maskHeight;
  const rCtx = rawCanvas.getContext('2d')!;
  const imgData = rCtx.createImageData(cutout.maskWidth, cutout.maskHeight);
  const px = imgData.data;
  const src = cutout.alphaMask;

  for (let i = 0; i < src.length; i++) {
    const p = i * 4;
    px[p] = 255;
    px[p + 1] = 255;
    px[p + 2] = 255;
    px[p + 3] = src[i];
  }
  rCtx.putImageData(imgData, 0, 0);

  const scaled = document.createElement('canvas');
  scaled.width = targetW;
  scaled.height = targetH;
  const sCtx = scaled.getContext('2d')!;
  const featherPx = (cutout.edgeFeather / 100) * Math.max(1.5, Math.min(targetW, targetH) * 0.008);
  if (featherPx > 0.4) {
    sCtx.filter = `blur(${featherPx.toFixed(1)}px)`;
  }
  sCtx.drawImage(rawCanvas, 0, 0, targetW, targetH);
  return scaled;
}

/**
 * Renders the cutout foreground + custom background (ID photo solid color, gradient,
 * DSLR bokeh blur, monochrome background, custom photo, or transparent PNG) + OOTD sticker stroke!
 */
export function renderAICutoutLayer(
  fgPhotoCanvas: HTMLCanvasElement,
  cutout: AICutoutParams,
  options: {
    showCheckerboardForTransparent?: boolean;
    onAsyncAssetLoaded?: () => void;
  } = {}
): HTMLCanvasElement {
  const w = fgPhotoCanvas.width;
  const h = fgPhotoCanvas.height;
  const maskCanvas = buildMaskCanvas(cutout, w, h);
  if (!maskCanvas) return fgPhotoCanvas;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;

  // 1. Draw Replacement Background
  if (cutout.bgMode === 'transparent') {
    if (options.showCheckerboardForTransparent) {
      const cell = Math.max(10, Math.round(Math.min(w, h) * 0.022));
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          ctx.fillStyle =
            (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0
              ? '#1e293b'
              : '#0f172a';
          ctx.fillRect(x, y, cell, cell);
        }
      }
    }
  } else if (cutout.bgMode === 'solid') {
    ctx.fillStyle = cutout.bgColor || '#ffffff';
    ctx.fillRect(0, 0, w, h);
  } else if (cutout.bgMode === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, cutout.bgGradient[0]);
    grad.addColorStop(1, cutout.bgGradient[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (cutout.bgMode === 'blur') {
    const blurPx = Math.max(2, (cutout.bgBlur / 100) * Math.min(w, h) * 0.038);
    ctx.save();
    ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
    // Slight overscale to avoid soft vignette border artifacts from canvas blur
    const pad = Math.ceil(blurPx * 1.5);
    ctx.drawImage(fgPhotoCanvas, -pad, -pad, w + pad * 2, h + pad * 2);
    ctx.restore();
  } else if (cutout.bgMode === 'bwBg') {
    const blurPx = (cutout.bgBlur / 100) * Math.min(w, h) * 0.022;
    ctx.save();
    ctx.filter = `grayscale(100%) contrast(108%) brightness(82%) ${
      blurPx > 0.8 ? `blur(${blurPx.toFixed(1)}px)` : ''
    }`;
    const pad = Math.ceil(blurPx * 1.5);
    ctx.drawImage(fgPhotoCanvas, -pad, -pad, w + pad * 2, h + pad * 2);
    ctx.restore();
  } else if (cutout.bgMode === 'image') {
    if (cutout.bgImageDataUrl) {
      const bgImg = getCachedBgImage(cutout.bgImageDataUrl, options.onAsyncAssetLoaded);
      if (bgImg) {
        const scale = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight);
        const dw = bgImg.naturalWidth * scale;
        const dh = bgImg.naturalHeight * scale;
        ctx.save();
        const blurPx = (cutout.bgBlur / 100) * Math.min(w, h) * 0.025;
        if (blurPx > 0.6) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
        ctx.drawImage(bgImg, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = '#1e1e2a';
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      ctx.fillStyle = '#1e1e2a';
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Build isolated RGBA foreground subject canvas
  const subjectCanvas = document.createElement('canvas');
  subjectCanvas.width = w;
  subjectCanvas.height = h;
  const subCtx = subjectCanvas.getContext('2d')!;
  subCtx.drawImage(fgPhotoCanvas, 0, 0, w, h);
  subCtx.globalCompositeOperation = 'destination-in';
  subCtx.drawImage(maskCanvas, 0, 0, w, h);

  // 2. Optional OOTD Subject Outline / Sticker Stroke
  if (cutout.strokeWidth > 0) {
    const strokePx = Math.max(
      2,
      (cutout.strokeWidth / 100) * Math.min(w, h) * 0.028
    );
    const silhouette = document.createElement('canvas');
    silhouette.width = w;
    silhouette.height = h;
    const silCtx = silhouette.getContext('2d')!;

    // Tint mask in strokeColor
    silCtx.fillStyle = cutout.strokeColor || '#ffffff';
    silCtx.fillRect(0, 0, w, h);
    silCtx.globalCompositeOperation = 'destination-in';
    silCtx.drawImage(maskCanvas, 0, 0, w, h);

    // Stamp around 16 radial directions to form a smooth uniform border
    const steps = 16;
    ctx.save();
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      ctx.drawImage(
        silhouette,
        Math.cos(ang) * strokePx,
        Math.sin(ang) * strokePx
      );
    }
    if (strokePx > 5) {
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        ctx.drawImage(
          silhouette,
          Math.cos(ang) * strokePx * 0.55,
          Math.sin(ang) * strokePx * 0.55
        );
      }
    }
    ctx.restore();
  }

  // 3. Draw Cutout Foreground Subject on Top
  ctx.drawImage(subjectCanvas, 0, 0, w, h);
  return out;
}

/**
 * Extracts the tightly-cropped foreground cutout subject (plus optional sticker outline)
 * as a standalone transparent PNG DataURL so the user can duplicate/layer it as a Sticker!
 */
export function extractCutoutAsStickerPng(
  fgPhotoCanvas: HTMLCanvasElement,
  cutout: AICutoutParams
): string | null {
  const transparentParams: AICutoutParams = {
    ...cutout,
    enabled: true,
    bgMode: 'transparent'
  };
  const full = renderAICutoutLayer(fgPhotoCanvas, transparentParams, {
    showCheckerboardForTransparent: false
  });
  const ctx = full.getContext('2d')!;
  const w = full.width;
  const h = full.height;
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (data[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return null;

  const pad = 8;
  const cx = Math.max(0, minX - pad);
  const cy = Math.max(0, minY - pad);
  const cw = Math.min(w - cx, maxX - minX + pad * 2);
  const ch = Math.min(h - cy, maxY - minY + pad * 2);

  const cropped = document.createElement('canvas');
  cropped.width = cw;
  cropped.height = ch;
  cropped.getContext('2d')!.drawImage(full, cx, cy, cw, ch, 0, 0, cw, ch);
  return cropped.toDataURL('image/png');
}
