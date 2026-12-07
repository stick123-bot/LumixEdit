import {
  BrushStroke,
  EditorState,
  OverlayItem,
  StickerOverlayItem,
  TextOverlayItem
} from '../types/editor';
import { renderAICutoutLayer } from './aiCutoutEngine';

const imageCache = new Map<string, HTMLImageElement>();

function getCachedImage(src: string, onLoad?: () => void): HTMLImageElement | null {
  let img = imageCache.get(src);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    if (onLoad) {
      img.onload = onLoad;
    }
    img.src = src;
    imageCache.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Renders all creative 2D layers (Mosaic/Blur/Doodle brushes, Rich Text, Stickers,
 * Watermarks, and Decorative Frames) on top of the WebGL2 photo output.
 */
export function renderCompositeOutput(
  webglCanvas: HTMLCanvasElement,
  state: EditorState,
  outputCanvas: HTMLCanvasElement,
  options: {
    compareOriginal?: boolean;
    selectedOverlayId?: string | null;
    isCropMode?: boolean;
    isExport?: boolean;
    onAsyncAssetLoaded?: () => void;
  } = {}
): {
  photoRect: { x: number; y: number; w: number; h: number };
} {
  const baseW = webglCanvas.width;
  const baseH = webglCanvas.height;

  // In compareOriginal or crop mode, skip frames so coordinates stay 1:1 with photo
  const fw = state.frameWatermark;
  const useFrame =
    !options.compareOriginal && !options.isCropMode && fw.frameId !== 'none';

  const minSide = Math.min(baseW, baseH);
  const tRatio = (fw.frameThickness / 100) * 0.14;

  let padTop = 0;
  let padBottom = 0;
  let padLeft = 0;
  let padRight = 0;

  if (useFrame) {
    if (fw.frameId === 'minimalWhite' || fw.frameId === 'minimalBlack') {
      const p = Math.round(minSide * Math.max(0.02, tRatio));
      padTop = padBottom = padLeft = padRight = p;
    } else if (fw.frameId === 'polaroid') {
      const p = Math.round(minSide * Math.max(0.035, tRatio * 0.85));
      padTop = padLeft = padRight = p;
      padBottom = Math.round(p * 3.2);
    } else if (fw.frameId === 'filmStrip') {
      const p = Math.round(minSide * Math.max(0.055, tRatio * 1.05));
      padLeft = padRight = p;
      padTop = padBottom = Math.round(p * 0.45);
    } else if (fw.frameId === 'cameraExif') {
      const p = Math.round(minSide * 0.022);
      padTop = padLeft = padRight = p;
      padBottom = Math.round(minSide * Math.max(0.11, tRatio * 1.5));
    } else if (fw.frameId === 'magazine') {
      padTop = padBottom = padLeft = padRight = 0;
    } else if (fw.frameId === 'roundedCard') {
      const p = Math.round(minSide * Math.max(0.045, tRatio));
      padTop = padBottom = padLeft = padRight = p;
    }
  }

  const totalW = baseW + padLeft + padRight;
  const totalH = baseH + padTop + padBottom;

  if (outputCanvas.width !== totalW || outputCanvas.height !== totalH) {
    outputCanvas.width = totalW;
    outputCanvas.height = totalH;
  }

  const ctx = outputCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, totalW, totalH);

  // 1. Draw Frame Backdrop
  if (useFrame) {
    if (fw.frameId === 'minimalBlack' || fw.frameId === 'filmStrip') {
      ctx.fillStyle = '#0e0e11';
      ctx.fillRect(0, 0, totalW, totalH);
    } else if (fw.frameId === 'roundedCard') {
      const grad = ctx.createLinearGradient(0, 0, totalW, totalH);
      grad.addColorStop(0, fw.frameColor || '#f8fafc');
      grad.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, totalW, totalH);
    } else {
      ctx.fillStyle = fw.frameColor || '#ffffff';
      ctx.fillRect(0, 0, totalW, totalH);
    }
  }

  // Build photo + cutout + strokes + overlays onto an inner photo buffer of (baseW x baseH)
  const photoLayer = document.createElement('canvas');
  photoLayer.width = baseW;
  photoLayer.height = baseH;
  const pCtx = photoLayer.getContext('2d')!;

  let activeBasePhoto: HTMLCanvasElement = webglCanvas;
  if (
    !options.compareOriginal &&
    !options.isCropMode &&
    state.cutout.enabled &&
    state.cutout.alphaMask
  ) {
    activeBasePhoto = renderAICutoutLayer(webglCanvas, state.cutout, {
      showCheckerboardForTransparent: !options.isExport,
      onAsyncAssetLoaded: options.onAsyncAssetLoaded
    });
  }
  pCtx.drawImage(activeBasePhoto, 0, 0, baseW, baseH);

  if (!options.compareOriginal && !options.isCropMode) {
    // 2. Render Brush, Mosaic & Blur Strokes on a dedicated offscreen stroke layer
    if (state.brushStrokes.length > 0) {
      renderBrushLayer(pCtx, activeBasePhoto, state.brushStrokes, baseW, baseH);
    }

    // 3. Render Stickers & Rich Text Overlays
    for (const item of state.overlays) {
      drawOverlayItem(
        pCtx,
        item,
        baseW,
        baseH,
        item.id === options.selectedOverlayId,
        options.onAsyncAssetLoaded
      );
    }

    // 4. Render Watermark
    if (fw.watermarkId !== 'none') {
      drawWatermark(pCtx, fw.watermarkId, fw.watermarkText, fw.watermarkOpacity / 100, baseW, baseH);
    }

    // Magazine editorial overlay directly on photo
    if (useFrame && fw.frameId === 'magazine') {
      drawMagazineOverlay(pCtx, fw.captionText, baseW, baseH);
    }
  }

  // Place photoLayer onto outputCanvas
  ctx.save();
  if (useFrame && fw.frameId === 'roundedCard') {
    const r = Math.round(minSide * 0.038);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.26)';
    ctx.shadowBlur = Math.round(minSide * 0.04);
    ctx.shadowOffsetY = Math.round(minSide * 0.015);
    drawRoundedRect(ctx, padLeft, padTop, baseW, baseH, r);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
  }
  ctx.drawImage(photoLayer, padLeft, padTop, baseW, baseH);
  ctx.restore();

  // 5. Frame Foreground Details (Polaroid caption, Film sprockets, Camera EXIF bar)
  if (useFrame) {
    if (fw.frameId === 'polaroid') {
      ctx.fillStyle = '#334155';
      ctx.font = `600 ${Math.max(13, Math.round(minSide * 0.034))}px Georgia, "Songti SC", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        fw.captionText || 'MEMORY ARCHIVE',
        totalW / 2,
        padTop + baseH + padBottom * 0.52
      );
    } else if (fw.frameId === 'filmStrip') {
      drawFilmSprockets(ctx, totalW, totalH, padLeft, minSide);
    } else if (fw.frameId === 'cameraExif') {
      drawCameraExifBar(ctx, totalW, padTop + baseH, padBottom, minSide, fw.captionText);
    }
  }

  return {
    photoRect: { x: padLeft, y: padTop, w: baseW, h: baseH }
  };
}

function renderBrushLayer(
  targetCtx: CanvasRenderingContext2D,
  sourcePhoto: HTMLCanvasElement,
  strokes: BrushStroke[],
  w: number,
  h: number
): void {
  const minDim = Math.min(w, h);
  const strokeLayer = document.createElement('canvas');
  strokeLayer.width = w;
  strokeLayer.height = h;
  const sCtx = strokeLayer.getContext('2d')!;

  const needMosaic = strokes.some((s) => s.kind === 'mosaic');
  const needBlur = strokes.some((s) => s.kind === 'blur');

  let mosaicCanvas: HTMLCanvasElement | null = null;
  if (needMosaic) {
    mosaicCanvas = document.createElement('canvas');
    mosaicCanvas.width = w;
    mosaicCanvas.height = h;
    const mCtx = mosaicCanvas.getContext('2d')!;
    const blockCount = 38;
    const smallW = blockCount;
    const smallH = Math.max(12, Math.round((h / w) * blockCount));
    const tiny = document.createElement('canvas');
    tiny.width = smallW;
    tiny.height = smallH;
    const tCtx = tiny.getContext('2d')!;
    tCtx.drawImage(sourcePhoto, 0, 0, smallW, smallH);
    mCtx.imageSmoothingEnabled = false;
    mCtx.drawImage(tiny, 0, 0, smallW, smallH, 0, 0, w, h);
  }

  let blurCanvas: HTMLCanvasElement | null = null;
  if (needBlur) {
    blurCanvas = document.createElement('canvas');
    blurCanvas.width = w;
    blurCanvas.height = h;
    const bCtx = blurCanvas.getContext('2d')!;
    bCtx.filter = `blur(${Math.max(8, Math.round(minDim * 0.024))}px)`;
    bCtx.drawImage(sourcePhoto, 0, 0, w, h);
  }

  const tempMask = document.createElement('canvas');
  tempMask.width = w;
  tempMask.height = h;
  const tmCtx = tempMask.getContext('2d')!;

  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    const lineWidth = Math.max(3, stroke.size * minDim);

    const tracePath = (c: CanvasRenderingContext2D) => {
      c.beginPath();
      const p0 = stroke.points[0];
      c.moveTo(p0.x * w, p0.y * h);
      if (stroke.points.length === 1) {
        c.lineTo(p0.x * w + 0.1, p0.y * h + 0.1);
      } else {
        for (let i = 1; i < stroke.points.length - 1; i++) {
          const curr = stroke.points[i];
          const next = stroke.points[i + 1];
          const midX = ((curr.x + next.x) * 0.5) * w;
          const midY = ((curr.y + next.y) * 0.5) * h;
          c.quadraticCurveTo(curr.x * w, curr.y * h, midX, midY);
        }
        const last = stroke.points[stroke.points.length - 1];
        c.lineTo(last.x * w, last.y * h);
      }
    };

    if (stroke.kind === 'eraser') {
      sCtx.save();
      sCtx.globalCompositeOperation = 'destination-out';
      sCtx.lineCap = 'round';
      sCtx.lineJoin = 'round';
      sCtx.lineWidth = lineWidth;
      tracePath(sCtx);
      sCtx.stroke();
      sCtx.restore();
      continue;
    }

    if (stroke.kind === 'mosaic' || stroke.kind === 'blur') {
      const effectSrc = stroke.kind === 'mosaic' ? mosaicCanvas : blurCanvas;
      if (!effectSrc) continue;
      tmCtx.clearRect(0, 0, w, h);
      tmCtx.save();
      tmCtx.lineCap = 'round';
      tmCtx.lineJoin = 'round';
      tmCtx.lineWidth = lineWidth;
      tmCtx.strokeStyle = '#ffffff';
      tracePath(tmCtx);
      tmCtx.stroke();
      tmCtx.globalCompositeOperation = 'source-in';
      tmCtx.drawImage(effectSrc, 0, 0, w, h);
      tmCtx.restore();

      sCtx.save();
      sCtx.globalAlpha = stroke.opacity;
      sCtx.drawImage(tempMask, 0, 0);
      sCtx.restore();
      continue;
    }

    sCtx.save();
    sCtx.lineCap = 'round';
    sCtx.lineJoin = 'round';
    sCtx.globalAlpha = stroke.opacity;

    if (stroke.kind === 'neon') {
      sCtx.shadowColor = stroke.color;
      sCtx.shadowBlur = lineWidth * 1.4;
      sCtx.strokeStyle = stroke.color;
      sCtx.lineWidth = lineWidth;
      tracePath(sCtx);
      sCtx.stroke();

      sCtx.shadowBlur = lineWidth * 0.4;
      sCtx.strokeStyle = '#ffffff';
      sCtx.lineWidth = Math.max(1.5, lineWidth * 0.38);
      tracePath(sCtx);
      sCtx.stroke();
    } else if (stroke.kind === 'dashed') {
      sCtx.setLineDash([lineWidth * 1.8, lineWidth * 1.3]);
      sCtx.strokeStyle = stroke.color;
      sCtx.lineWidth = lineWidth;
      tracePath(sCtx);
      sCtx.stroke();
    } else if (stroke.kind === 'highlighter') {
      sCtx.globalAlpha = stroke.opacity * 0.42;
      sCtx.lineCap = 'butt';
      sCtx.strokeStyle = stroke.color;
      sCtx.lineWidth = lineWidth * 1.6;
      tracePath(sCtx);
      sCtx.stroke();
    } else {
      sCtx.strokeStyle = stroke.color;
      sCtx.lineWidth = lineWidth;
      tracePath(sCtx);
      sCtx.stroke();
    }
    sCtx.restore();
  }

  targetCtx.drawImage(strokeLayer, 0, 0);
}

function drawOverlayItem(
  ctx: CanvasRenderingContext2D,
  item: OverlayItem,
  w: number,
  h: number,
  isSelected: boolean,
  onAsyncAssetLoaded?: () => void
): void {
  const minDim = Math.min(w, h);
  const cx = item.x * w;
  const cy = item.y * h;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.scale(item.scale, item.scale);
  ctx.globalAlpha = item.opacity;

  let boxW = minDim * 0.16;
  let boxH = minDim * 0.16;

  if (item.type === 'text') {
    const tItem = item as TextOverlayItem;
    const fontSize = Math.max(16, Math.round(minDim * 0.058));
    const weight = tItem.bold ? '700' : '500';
    const style = tItem.italic ? 'italic' : 'normal';
    ctx.font = `${style} ${weight} ${fontSize}px ${tItem.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = (tItem.text || '双击编辑文字').split('\n');
    const lineHeight = fontSize * 1.28;
    let maxLineW = 0;
    for (const line of lines) {
      maxLineW = Math.max(maxLineW, ctx.measureText(line).width);
    }

    const padX = fontSize * 0.45;
    const padY = fontSize * 0.28;
    boxW = maxLineW + padX * 2;
    boxH = lines.length * lineHeight + padY * 2;

    if (tItem.bgColor && tItem.bgColor !== 'transparent') {
      ctx.fillStyle = tItem.bgColor;
      drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, fontSize * 0.32);
      ctx.fill();
    }

    if (tItem.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = fontSize * 0.22;
      ctx.shadowOffsetY = fontSize * 0.06;
    }

    const startY = -((lines.length - 1) * lineHeight) / 2;
    for (let i = 0; i < lines.length; i++) {
      const ly = startY + i * lineHeight;
      if (tItem.strokeWidth > 0) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = (tItem.strokeWidth / 10) * fontSize * 0.25;
        ctx.strokeStyle = tItem.strokeColor;
        ctx.strokeText(lines[i], 0, ly);
      }
      ctx.fillStyle = tItem.color;
      ctx.fillText(lines[i], 0, ly);
    }
    ctx.shadowColor = 'transparent';
  } else {
    const sItem = item as StickerOverlayItem;
    ctx.save();
    if (sItem.flipX) ctx.scale(-1, 1);

    if (sItem.content.startsWith('data:image') || sItem.isImage) {
      const img = getCachedImage(sItem.content, onAsyncAssetLoaded);
      if (img) {
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        const baseSize = minDim * 0.2;
        boxW = aspect >= 1 ? baseSize : baseSize * aspect;
        boxH = aspect >= 1 ? baseSize / aspect : baseSize;
        ctx.drawImage(img, -boxW / 2, -boxH / 2, boxW, boxH);
      }
    } else {
      const emojiSize = Math.max(28, Math.round(minDim * 0.13));
      ctx.font = `${emojiSize}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sItem.content, 0, 0);
      boxW = emojiSize * 1.25;
      boxH = emojiSize * 1.25;
    }
    ctx.restore();
  }

  if (isSelected) {
    ctx.globalAlpha = 1;
    const selPad = Math.max(6, minDim * 0.012);
    const rx = -boxW / 2 - selPad;
    const ry = -boxH / 2 - selPad;
    const rw = boxW + selPad * 2;
    const rh = boxH + selPad * 2;

    ctx.strokeStyle = '#ff5e9c';
    ctx.lineWidth = Math.max(2, minDim * 0.0035);
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.setLineDash([]);

    const handleR = Math.max(6, minDim * 0.014);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ff5e9c';
    for (const [hx, hy] of [
      [rx, ry],
      [rx + rw, ry],
      [rx, ry + rh],
      [rx + rw, ry + rh]
    ]) {
      ctx.beginPath();
      ctx.arc(hx, hy, handleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawWatermark(
  ctx: CanvasRenderingContext2D,
  styleId: string,
  text: string,
  alpha: number,
  w: number,
  h: number
): void {
  const minDim = Math.min(w, h);
  ctx.save();
  ctx.globalAlpha = alpha;

  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');

  if (styleId === 'filmDate') {
    const fontSize = Math.max(14, Math.round(minDim * 0.042));
    ctx.font = `700 ${fontSize}px "Courier New", monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(255, 90, 0, 0.85)';
    ctx.shadowBlur = fontSize * 0.45;
    ctx.fillStyle = '#ff8c24';
    ctx.fillText(`'${yy}  ${mm}  ${dd}`, w - minDim * 0.05, h - minDim * 0.045);
  } else if (styleId === 'signatureCorner') {
    const fontSize = Math.max(12, Math.round(minDim * 0.03));
    ctx.font = `600 ${fontSize}px -apple-system, "PingFang SC", sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text || '亚乐修图 · YALE', w - minDim * 0.04, h - minDim * 0.035);
  } else if (styleId === 'diaryStamp') {
    const fontSize = Math.max(13, Math.round(minDim * 0.032));
    const pad = minDim * 0.04;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 8;
    ctx.font = `700 ${fontSize * 1.35}px Georgia, serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${mm}.${dd}`, pad, h - pad - fontSize * 1.35);
    ctx.font = `500 ${fontSize * 0.85}px -apple-system, "PingFang SC", sans-serif`;
    ctx.fillText(text || 'DAILY MOMENT · 亚乐修图', pad, h - pad);
  } else if (styleId === 'tiledGuard') {
    const fontSize = Math.max(13, Math.round(minDim * 0.032));
    ctx.font = `600 ${fontSize}px -apple-system, "PingFang SC", sans-serif`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.textAlign = 'center';
    ctx.translate(w / 2, h / 2);
    ctx.rotate((-28 * Math.PI) / 180);
    const stepX = fontSize * 9;
    const stepY = fontSize * 5.2;
    const diag = Math.hypot(w, h);
    for (let y = -diag; y <= diag; y += stepY) {
      for (let x = -diag; x <= diag; x += stepX) {
        ctx.fillText(text || '亚乐修图', x, y);
      }
    }
  }

  ctx.restore();
}

function drawMagazineOverlay(
  ctx: CanvasRenderingContext2D,
  caption: string,
  w: number,
  h: number
): void {
  const minDim = Math.min(w, h);
  const inset = Math.round(minDim * 0.038);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = Math.max(1.5, minDim * 0.003);
  ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.font = `800 ${Math.round(minDim * 0.075)}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('YALE PICTORIAL', w / 2, inset * 1.65);

  ctx.font = `500 ${Math.round(minDim * 0.026)}px -apple-system, "PingFang SC", sans-serif`;
  ctx.textBaseline = 'bottom';
  ctx.fillText(caption || 'EDITION NO.01 · VISUAL ARCHIVE', w / 2, h - inset * 1.6);
  ctx.restore();
}

function drawFilmSprockets(
  ctx: CanvasRenderingContext2D,
  totalW: number,
  totalH: number,
  borderW: number,
  minSide: number
): void {
  ctx.save();
  const holeW = Math.max(6, Math.round(borderW * 0.42));
  const holeH = Math.max(8, Math.round(holeW * 1.35));
  const step = Math.round(holeH * 2.1);
  const leftX = Math.round((borderW - holeW) * 0.5);
  const rightX = Math.round(totalW - borderW + (borderW - holeW) * 0.5);

  ctx.fillStyle = '#e5e7eb';
  for (let y = step; y < totalH - holeH - 6; y += step) {
    drawRoundedRect(ctx, leftX, y, holeW, holeH, 2);
    ctx.fill();
    drawRoundedRect(ctx, rightX, y, holeW, holeH, 2);
    ctx.fill();
  }

  ctx.fillStyle = '#f59e0b';
  ctx.font = `700 ${Math.max(9, Math.round(minSide * 0.018))}px monospace`;
  ctx.save();
  ctx.translate(borderW * 0.82, totalH * 0.25);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('YALE COLOR 400  ·  36A', 0, 0);
  ctx.restore();
  ctx.restore();
}

function drawCameraExifBar(
  ctx: CanvasRenderingContext2D,
  totalW: number,
  barTop: number,
  barHeight: number,
  minSide: number,
  caption: string
): void {
  ctx.save();
  const padX = Math.round(totalW * 0.045);
  const cy = barTop + barHeight * 0.52;

  ctx.fillStyle = '#111827';
  ctx.font = `700 ${Math.max(12, Math.round(minSide * 0.032))}px -apple-system, "PingFang SC", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(caption || 'YALE OPTICS · 亚乐影像', padX, cy - 2);

  ctx.fillStyle = '#6b7280';
  ctx.font = `500 ${Math.max(10, Math.round(minSide * 0.022))}px ui-monospace, monospace`;
  ctx.textBaseline = 'top';
  ctx.fillText('35mm  f/1.4  1/250s  ISO 100', padX, cy + 4);

  // Signature 3-dot optical emblem on right
  const r = Math.max(4, Math.round(minSide * 0.013));
  const colors = ['#ff5e9c', '#b967ff', '#38bdf8'];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.arc(totalW - padX - (2 - i) * r * 2.8, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
