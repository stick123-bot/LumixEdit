import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brush,
  Crop,
  Download,
  Droplet,
  Eye,
  Frame,
  Palette,
  Redo2,
  Sliders,
  Smile,
  Sparkles,
  Sticker,
  Type,
  Undo2,
  Wand2,
  X
} from 'lucide-react';
import {
  cloneEditorState,
  createDefaultEditorState
} from '../constants/presets';
import { renderCompositeOutput } from '../engine/compositeEngine';
import {
  applyLiquifyBrushStep,
  buildFaceFeatureMaskCanvas,
  computeCombinedWarpGrid,
  detectFacesInImage,
  outputUVToSourceUV
} from '../engine/faceEngine';
import {
  applyHealingSpotsToCanvas,
  findBestHealingSource
} from '../engine/healingEngine';
import { WebGLPhotoEngine } from '../engine/webglEngine';
import {
  AspectRatioPreset,
  BrushKind,
  BrushStroke,
  CropRect,
  EditorState,
  FaceLandmarkPoint,
  LiquifyMode,
  MainTabId
} from '../types/editor';
import { saveOrShareCanvasImage, triggerLightHaptic } from '../utils/nativeBridge';
import { BottomToolPanels } from './BottomToolPanels';

interface PhotoEditorProps {
  sourceDataUrl: string;
  initialTab?: MainTabId;
  onBack: () => void;
}

const MAIN_TABS: Array<{
  id: MainTabId;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'crop', label: '构图', icon: <Crop size={18} /> },
  { id: 'adjust', label: '调色', icon: <Sliders size={18} /> },
  { id: 'hsl', label: 'HSL', icon: <Palette size={18} /> },
  { id: 'filter', label: '滤镜', icon: <Sparkles size={18} /> },
  { id: 'beauty', label: '美肤', icon: <Wand2 size={18} /> },
  { id: 'reshape', label: '五官', icon: <Smile size={18} /> },
  { id: 'liquify', label: '液化', icon: <Droplet size={18} /> },
  { id: 'heal', label: '祛痘', icon: <Sparkles size={18} /> },
  { id: 'brush', label: '涂抹', icon: <Brush size={18} /> },
  { id: 'text', label: '文字', icon: <Type size={18} /> },
  { id: 'sticker', label: '贴纸', icon: <Sticker size={18} /> },
  { id: 'frame', label: '边框', icon: <Frame size={18} /> }
];

const MAX_HISTORY = 25;

export const PhotoEditor: React.FC<PhotoEditorProps> = ({
  sourceDataUrl,
  initialTab = 'adjust',
  onBack
}) => {
  const [activeTab, setActiveTab] = useState<MainTabId>(initialTab);
  const [state, setState] = useState<EditorState>(() => createDefaultEditorState());
  const [history, setHistory] = useState<EditorState[]>(() => [
    createDefaultEditorState()
  ]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [compareOriginal, setCompareOriginal] = useState<boolean>(false);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);

  // Face landmarks
  const [faces, setFaces] = useState<FaceLandmarkPoint[][]>([]);
  const [faceLoading, setFaceLoading] = useState<boolean>(false);
  const [showLandmarks, setShowLandmarks] = useState<boolean>(false);

  // Viewport Zoom & Pan
  const [viewZoom, setViewZoom] = useState<number>(1);
  const [viewPan, setViewPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Tool local settings
  const [liquifyMode, setLiquifyMode] = useState<LiquifyMode>('push');
  const [liquifyRadius, setLiquifyRadius] = useState<number>(0.085);
  const [liquifyStrength, setLiquifyStrength] = useState<number>(0.55);

  const [healRadius, setHealRadius] = useState<number>(0.018);

  const [brushKind, setBrushKind] = useState<BrushKind>('mosaic');
  const [brushColor, setBrushColor] = useState<string>('#ff5e9c');
  const [brushSize, setBrushSize] = useState<number>(0.028);
  const [brushOpacity, setBrushOpacity] = useState<number>(1);

  const [cursorRing, setCursorRing] = useState<{
    x: number;
    y: number;
    diameter: number;
  } | null>(null);

  const [toastMsg, setToastMsg] = useState<string>('');
  const [exportedModalUrl, setExportedModalUrl] = useState<string | null>(null);
  const [canvasBounds, setCanvasBounds] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [renderTick, setRenderTick] = useState<number>(0);

  // Refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WebGLPhotoEngine | null>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const healedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoRectRef = useRef<{ x: number; y: number; w: number; h: number }>({
    x: 0,
    y: 0,
    w: 1,
    h: 1
  });
  const stateRef = useRef<EditorState>(state);
  stateRef.current = state;

  // Gesture state refs
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    zoom: number;
    panX: number;
    panY: number;
  } | null>(null);

  const interactionRef = useRef<
    | {
        type: 'liquify';
        lastSrcX: number;
        lastSrcY: number;
        preStrokeGrid: Float32Array;
        moved: boolean;
      }
    | {
        type: 'brush';
        strokeId: string;
        preStrokes: BrushStroke[];
      }
    | {
        type: 'overlay-move';
        id: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
      }
    | {
        type: 'overlay-transform';
        id: string;
        centerClientX: number;
        centerClientY: number;
        startDist: number;
        startAngle: number;
        origScale: number;
        origRotation: number;
      }
    | {
        type: 'pan';
        startX: number;
        startY: number;
        origPanX: number;
        origPanY: number;
      }
    | null
  >(null);

  const cropDragRef = useRef<{
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    origCrop: CropRect;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? '' : curr));
    }, 2200);
  }, []);

  // Push snapshot to history
  const pushSnapshot = useCallback((nextState: EditorState) => {
    const snap = cloneEditorState(nextState);
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      const appended = [...sliced, snap];
      return appended.length > MAX_HISTORY
        ? appended.slice(appended.length - MAX_HISTORY)
        : appended;
    });
    setHistoryIndex((idx) => Math.min(MAX_HISTORY - 1, idx + 1));
  }, [historyIndex]);

  const updateStateLive = useCallback(
    (updater: (prev: EditorState) => EditorState) => {
      setState((prev) => updater(prev));
    },
    []
  );

  const commitStateChange = useCallback(
    (updater?: (prev: EditorState) => EditorState) => {
      if (updater) {
        const next = updater(stateRef.current);
        setState(next);
        pushSnapshot(next);
      } else {
        pushSnapshot(stateRef.current);
      }
    },
    [pushSnapshot]
  );

  const handleUndo = () => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setState(cloneEditorState(history[nextIdx]));
    triggerLightHaptic();
  };

  const handleRedo = () => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setState(cloneEditorState(history[nextIdx]));
    triggerLightHaptic();
  };

  // Initialize WebGL2 Engine once
  useEffect(() => {
    const offscreenWebGL = document.createElement('canvas');
    const engine = new WebGLPhotoEngine(offscreenWebGL);
    engineRef.current = engine;
    healedCanvasRef.current = document.createElement('canvas');

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Load Source Image & Run Local 478-Point Face Detection
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      if (cancelled) return;
      sourceImgRef.current = img;

      const fresh = createDefaultEditorState();
      setState(fresh);
      setHistory([cloneEditorState(fresh)]);
      setHistoryIndex(0);
      setViewZoom(1);
      setViewPan({ x: 0, y: 0 });

      if (engineRef.current && healedCanvasRef.current) {
        applyHealingSpotsToCanvas(img, [], healedCanvasRef.current);
        engineRef.current.uploadSourceImage(healedCanvasRef.current);
        engineRef.current.uploadFaceMask(null);
      }
      setRenderTick((t) => t + 1);

      // Run MediaPipe Face Landmarker locally
      setFaceLoading(true);
      const detected = await detectFacesInImage(img);
      if (cancelled) return;
      setFaces(detected);
      setFaceLoading(false);

      if (engineRef.current) {
        const mask = buildFaceFeatureMaskCanvas(
          detected,
          img.naturalWidth,
          img.naturalHeight
        );
        engineRef.current.uploadFaceMask(mask);
        setRenderTick((t) => t + 1);
      }
      if (detected.length > 0) {
        showToast(`已识别 ${detected.length} 张人像 · 美颜五官就绪`);
      }
    };
    img.src = sourceDataUrl;

    return () => {
      cancelled = true;
    };
  }, [sourceDataUrl, showToast]);

  // Re-apply blemish healing pre-pass only when healingSpots change
  useEffect(() => {
    const img = sourceImgRef.current;
    const engine = engineRef.current;
    const healedCanvas = healedCanvasRef.current;
    if (!img || !engine || !healedCanvas) return;

    applyHealingSpotsToCanvas(img, state.healingSpots, healedCanvas);
    engine.uploadSourceImage(healedCanvas);
    setRenderTick((t) => t + 1);
  }, [state.healingSpots]);

  // Re-upload combined Warp Grid when manual liquify, auto reshape, or faces change
  useEffect(() => {
    const img = sourceImgRef.current;
    const engine = engineRef.current;
    if (!img || !engine) return;

    const combined = computeCombinedWarpGrid(
      state.liquifyGrid,
      state.reshape,
      faces,
      img.naturalWidth || 1,
      img.naturalHeight || 1
    );
    engine.uploadWarpField(combined);
  }, [state.liquifyGrid, state.reshape, faces]);

  // Main Real-Time Render Effect (60fps GPU + 2D Composite)
  useEffect(() => {
    const engine = engineRef.current;
    const displayCanvas = displayCanvasRef.current;
    const img = sourceImgRef.current;
    if (!engine || !displayCanvas || !img) return;

    const isCropMode = activeTab === 'crop';
    const glCanvas = engine.render(state, {
      compareOriginal,
      maxLongSide: 1500,
      ignoreCrop: isCropMode
    });

    const { photoRect } = renderCompositeOutput(glCanvas, state, displayCanvas, {
      compareOriginal,
      selectedOverlayId:
        activeTab === 'text' || activeTab === 'sticker' ? selectedOverlayId : null,
      isCropMode,
      onAsyncAssetLoaded: () => setRenderTick((t) => t + 1)
    });
    photoRectRef.current = photoRect;

    // Optional: draw 478 Face Landmarks visualization in reshape tab
    if (showLandmarks && activeTab === 'reshape' && !compareOriginal && faces.length > 0) {
      const ctx = displayCanvas.getContext('2d')!;
      ctx.save();
      ctx.fillStyle = '#38bdf8';
      const crop = state.transform.crop;
      for (const face of faces) {
        for (let i = 0; i < face.length; i += 2) {
          const pt = face[i];
          const nx = (pt.x - crop.x) / crop.w;
          const ny = (pt.y - crop.y) / crop.h;
          if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
            ctx.beginPath();
            ctx.arc(
              photoRect.x + nx * photoRect.w,
              photoRect.y + ny * photoRect.h,
              Math.max(1.8, photoRect.w * 0.0025),
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    // Measure displayCanvas screen bounds for crop overlay alignment
    requestAnimationFrame(() => {
      if (displayCanvasRef.current && stageRef.current) {
        const cRect = displayCanvasRef.current.getBoundingClientRect();
        const sRect = stageRef.current.getBoundingClientRect();
        setCanvasBounds({
          left: cRect.left - sRect.left,
          top: cRect.top - sRect.top,
          width: cRect.width,
          height: cRect.height
        });
      }
    });
  }, [
    state,
    compareOriginal,
    selectedOverlayId,
    activeTab,
    showLandmarks,
    faces,
    renderTick,
    viewZoom,
    viewPan
  ]);

  // Update crop bounds on window resize
  useEffect(() => {
    const onResize = () => setRenderTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Apply Aspect Ratio Preset
  const applyAspectRatio = (preset: AspectRatioPreset) => {
    const img = sourceImgRef.current;
    if (!img) return;
    const rot = ((state.transform.rotate90 % 360) + 360) % 360;
    const baseW = rot === 90 || rot === 270 ? img.naturalHeight : img.naturalWidth;
    const baseH = rot === 90 || rot === 270 ? img.naturalWidth : img.naturalHeight;
    const imgRatio = baseW / Math.max(1, baseH);

    if (preset === 'free' || preset === 'original') {
      commitStateChange((p) => ({
        ...p,
        transform: {
          ...p.transform,
          aspectRatio: preset,
          crop: preset === 'original' ? { x: 0, y: 0, w: 1, h: 1 } : p.transform.crop
        }
      }));
      return;
    }

    const [rw, rh] = preset.split(':').map(Number);
    const targetRatio = rw / rh;

    let w = 1;
    let h = 1;
    if (imgRatio > targetRatio) {
      w = targetRatio / imgRatio;
    } else {
      h = imgRatio / targetRatio;
    }

    commitStateChange((p) => ({
      ...p,
      transform: {
        ...p.transform,
        aspectRatio: preset,
        crop: {
          x: (1 - w) * 0.5,
          y: (1 - h) * 0.5,
          w,
          h
        }
      }
    }));
  };

  // Convert screen clientX/clientY to normalized photo coordinates (0..1 inside photoRect)
  const clientToPhotoNorm = (
    clientX: number,
    clientY: number
  ): { x: number; y: number; rectWidth: number } | null => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return null;

    const canvasPxX = ((clientX - rect.left) / rect.width) * canvas.width;
    const canvasPxY = ((clientY - rect.top) / rect.height) * canvas.height;
    const pr = photoRectRef.current;

    const nx = (canvasPxX - pr.x) / Math.max(1, pr.w);
    const ny = (canvasPxY - pr.y) / Math.max(1, pr.h);

    return {
      x: nx,
      y: ny,
      rectWidth: (pr.w / canvas.width) * rect.width
    };
  };

  // Canvas Pointer Handlers (Pinch Zoom, Liquify, Heal, Brush, Overlay Move/Rotate/Scale)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTab === 'crop') return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch zoom & pan
    if (activePointersRef.current.size === 2) {
      // Revert any accidental 1-finger stroke that just started
      if (interactionRef.current?.type === 'liquify') {
        const revertGrid = interactionRef.current.preStrokeGrid;
        setState((p) => ({ ...p, liquifyGrid: new Float32Array(revertGrid) }));
      } else if (interactionRef.current?.type === 'brush') {
        const revertStrokes = interactionRef.current.preStrokes;
        setState((p) => ({ ...p, brushStrokes: revertStrokes }));
      }
      interactionRef.current = null;
      setCursorRing(null);

      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        midX,
        midY,
        zoom: viewZoom,
        panX: viewPan.x,
        panY: viewPan.y
      };
      return;
    }

    if (activePointersRef.current.size > 2) return;

    const norm = clientToPhotoNorm(e.clientX, e.clientY);
    if (!norm) return;

    const img = sourceImgRef.current;
    if (!img) return;

    // 1. LIQUIFY TOOL
    if (activeTab === 'liquify') {
      if (norm.x < 0 || norm.x > 1 || norm.y < 0 || norm.y > 1) return;
      const outAspect = photoRectRef.current.w / Math.max(1, photoRectRef.current.h);
      const srcUV = outputUVToSourceUV(norm.x, norm.y, state.transform, outAspect);
      const preGrid = new Float32Array(state.liquifyGrid);

      if (liquifyMode !== 'push') {
        const nextGrid = new Float32Array(state.liquifyGrid);
        applyLiquifyBrushStep(
          nextGrid,
          liquifyMode,
          srcUV.x,
          srcUV.y,
          0,
          0,
          liquifyRadius,
          liquifyStrength,
          img.naturalWidth,
          img.naturalHeight
        );
        setState((p) => ({ ...p, liquifyGrid: nextGrid }));
      }

      interactionRef.current = {
        type: 'liquify',
        lastSrcX: srcUV.x,
        lastSrcY: srcUV.y,
        preStrokeGrid: preGrid,
        moved: liquifyMode !== 'push'
      };
      setCursorRing({
        x: e.clientX,
        y: e.clientY,
        diameter: liquifyRadius * 2 * norm.rectWidth
      });
      return;
    }

    // 2. SPOT HEALING TOOL (祛痘笔)
    if (activeTab === 'heal') {
      if (norm.x < 0 || norm.x > 1 || norm.y < 0 || norm.y > 1) return;
      const outAspect = photoRectRef.current.w / Math.max(1, photoRectRef.current.h);
      const srcUV = outputUVToSourceUV(norm.x, norm.y, state.transform, outAspect);
      const healedCanvas = healedCanvasRef.current;
      if (!healedCanvas) return;
      const hCtx = healedCanvas.getContext('2d', { willReadFrequently: true });
      if (!hCtx) return;

      setCursorRing({
        x: e.clientX,
        y: e.clientY,
        diameter: healRadius * 2 * norm.rectWidth
      });

      const best = findBestHealingSource(
        hCtx,
        healedCanvas.width,
        healedCanvas.height,
        srcUV.x,
        srcUV.y,
        healRadius
      );

      commitStateChange((p) => ({
        ...p,
        healingSpots: [
          ...p.healingSpots,
          {
            id: `heal_${Date.now()}`,
            x: srcUV.x,
            y: srcUV.y,
            radius: healRadius,
            srcX: best.srcX,
            srcY: best.srcY
          }
        ]
      }));
      triggerLightHaptic();
      setTimeout(() => setCursorRing(null), 260);
      return;
    }

    // 3. BRUSH / MOSAIC / BLUR TOOL
    if (activeTab === 'brush') {
      if (norm.x < 0 || norm.x > 1 || norm.y < 0 || norm.y > 1) return;
      const strokeId = `brk_${Date.now()}`;
      const preStrokes = state.brushStrokes;
      const newStroke: BrushStroke = {
        id: strokeId,
        kind: brushKind,
        color: brushColor,
        size: brushSize,
        opacity: brushOpacity,
        points: [{ x: norm.x, y: norm.y }]
      };
      setState((p) => ({
        ...p,
        brushStrokes: [...p.brushStrokes, newStroke]
      }));
      interactionRef.current = {
        type: 'brush',
        strokeId,
        preStrokes
      };
      setCursorRing({
        x: e.clientX,
        y: e.clientY,
        diameter: brushSize * norm.rectWidth
      });
      return;
    }

    // 4. OVERLAY HIT-TEST (Text & Sticker)
    if (activeTab === 'text' || activeTab === 'sticker') {
      for (let i = state.overlays.length - 1; i >= 0; i--) {
        const item = state.overlays[i];
        const dx = norm.x - item.x;
        const dy = norm.y - item.y;
        const dist = Math.hypot(dx, dy);
        const hitRadius = 0.11 * item.scale;

        if (item.id === selectedOverlayId && dist > hitRadius * 0.68 && dist <= hitRadius * 1.45) {
          // Corner handle drag -> rotate & scale!
          const canvas = displayCanvasRef.current!;
          const rect = canvas.getBoundingClientRect();
          const pr = photoRectRef.current;
          const centerClientX =
            rect.left + ((pr.x + item.x * pr.w) / canvas.width) * rect.width;
          const centerClientY =
            rect.top + ((pr.y + item.y * pr.h) / canvas.height) * rect.height;

          interactionRef.current = {
            type: 'overlay-transform',
            id: item.id,
            centerClientX,
            centerClientY,
            startDist: Math.max(12, Math.hypot(e.clientX - centerClientX, e.clientY - centerClientY)),
            startAngle: Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX),
            origScale: item.scale,
            origRotation: item.rotation
          };
          return;
        }

        if (dist <= hitRadius) {
          setSelectedOverlayId(item.id);
          interactionRef.current = {
            type: 'overlay-move',
            id: item.id,
            startX: norm.x,
            startY: norm.y,
            origX: item.x,
            origY: item.y
          };
          return;
        }
      }
      setSelectedOverlayId(null);
    }

    // 5. Fallback when zoomed in: single-finger pan
    if (viewZoom > 1.02) {
      interactionRef.current = {
        type: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: viewPan.x,
        origPanY: viewPan.y
      };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Handle 2-finger pinch zoom & pan
    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      const nextZoom = Math.min(
        5,
        Math.max(1, pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist))
      );
      setViewZoom(nextZoom);
      if (nextZoom <= 1.02) {
        setViewPan({ x: 0, y: 0 });
      } else {
        setViewPan({
          x: pinchStartRef.current.panX + (midX - pinchStartRef.current.midX),
          y: pinchStartRef.current.panY + (midY - pinchStartRef.current.midY)
        });
      }
      return;
    }

    const act = interactionRef.current;
    if (!act) return;

    if (act.type === 'pan') {
      setViewPan({
        x: act.origPanX + (e.clientX - act.startX),
        y: act.origPanY + (e.clientY - act.startY)
      });
      return;
    }

    const norm = clientToPhotoNorm(e.clientX, e.clientY);
    if (!norm) return;

    if (act.type === 'liquify') {
      const img = sourceImgRef.current;
      if (!img) return;
      const outAspect = photoRectRef.current.w / Math.max(1, photoRectRef.current.h);
      const srcUV = outputUVToSourceUV(norm.x, norm.y, state.transform, outAspect);
      const dx = srcUV.x - act.lastSrcX;
      const dy = srcUV.y - act.lastSrcY;

      if (Math.hypot(dx, dy) > 0.001 || liquifyMode !== 'push') {
        const nextGrid = new Float32Array(stateRef.current.liquifyGrid);
        applyLiquifyBrushStep(
          nextGrid,
          liquifyMode,
          act.lastSrcX,
          act.lastSrcY,
          dx,
          dy,
          liquifyRadius,
          liquifyStrength,
          img.naturalWidth,
          img.naturalHeight
        );
        act.lastSrcX = srcUV.x;
        act.lastSrcY = srcUV.y;
        act.moved = true;
        setState((p) => ({ ...p, liquifyGrid: nextGrid }));
      }

      setCursorRing({
        x: e.clientX,
        y: e.clientY,
        diameter: liquifyRadius * 2 * norm.rectWidth
      });
      return;
    }

    if (act.type === 'brush') {
      setCursorRing({
        x: e.clientX,
        y: e.clientY,
        diameter: brushSize * norm.rectWidth
      });
      setState((prev) => ({
        ...prev,
        brushStrokes: prev.brushStrokes.map((s) =>
          s.id === act.strokeId
            ? {
                ...s,
                points: [
                  ...s.points,
                  {
                    x: Math.max(0, Math.min(1, norm.x)),
                    y: Math.max(0, Math.min(1, norm.y))
                  }
                ]
              }
            : s
        )
      }));
      return;
    }

    if (act.type === 'overlay-move') {
      const nx = Math.max(0.03, Math.min(0.97, act.origX + (norm.x - act.startX)));
      const ny = Math.max(0.03, Math.min(0.97, act.origY + (norm.y - act.startY)));
      setState((prev) => ({
        ...prev,
        overlays: prev.overlays.map((o) =>
          o.id === act.id ? { ...o, x: nx, y: ny } : o
        )
      }));
      return;
    }

    if (act.type === 'overlay-transform') {
      const dist = Math.max(
        10,
        Math.hypot(e.clientX - act.centerClientX, e.clientY - act.centerClientY)
      );
      const angle = Math.atan2(
        e.clientY - act.centerClientY,
        e.clientX - act.centerClientX
      );
      const scale = Math.max(0.25, Math.min(3.5, act.origScale * (dist / act.startDist)));
      const rot =
        act.origRotation + ((angle - act.startAngle) * 180) / Math.PI;
      setState((prev) => ({
        ...prev,
        overlays: prev.overlays.map((o) =>
          o.id === act.id ? { ...o, scale, rotation: rot } : o
        )
      }));
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    setCursorRing(null);

    const act = interactionRef.current;
    if (!act) return;
    interactionRef.current = null;

    if (
      (act.type === 'liquify' && act.moved) ||
      act.type === 'brush' ||
      act.type === 'overlay-move' ||
      act.type === 'overlay-transform'
    ) {
      pushSnapshot(stateRef.current);
    }
  };

  // Interactive Crop Box Handlers
  const startCropDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'
  ) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    cropDragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origCrop: { ...state.transform.crop }
    };
  };

  const moveCropDrag = (e: React.PointerEvent) => {
    const drag = cropDragRef.current;
    if (!drag || !canvasBounds) return;

    const dx = (e.clientX - drag.startX) / Math.max(1, canvasBounds.width);
    const dy = (e.clientY - drag.startY) / Math.max(1, canvasBounds.height);
    const orig = drag.origCrop;
    const minSize = 0.14;

    let { x, y, w, h } = orig;

    if (drag.mode === 'move') {
      x = Math.max(0, Math.min(1 - w, orig.x + dx));
      y = Math.max(0, Math.min(1 - h, orig.y + dy));
    } else {
      const lockedRatio =
        state.transform.aspectRatio !== 'free' ? orig.w / orig.h : null;

      if (drag.mode === 'se') {
        w = Math.max(minSize, Math.min(1 - orig.x, orig.w + dx));
        h = lockedRatio
          ? Math.min(1 - orig.y, w / lockedRatio)
          : Math.max(minSize, Math.min(1 - orig.y, orig.h + dy));
        if (lockedRatio) w = h * lockedRatio;
      } else if (drag.mode === 'nw') {
        const right = orig.x + orig.w;
        const bottom = orig.y + orig.h;
        w = Math.max(minSize, Math.min(right, orig.w - dx));
        h = lockedRatio
          ? Math.min(bottom, w / lockedRatio)
          : Math.max(minSize, Math.min(bottom, orig.h - dy));
        if (lockedRatio) w = h * lockedRatio;
        x = right - w;
        y = bottom - h;
      } else if (drag.mode === 'ne') {
        const bottom = orig.y + orig.h;
        w = Math.max(minSize, Math.min(1 - orig.x, orig.w + dx));
        h = lockedRatio
          ? Math.min(bottom, w / lockedRatio)
          : Math.max(minSize, Math.min(bottom, orig.h - dy));
        if (lockedRatio) w = h * lockedRatio;
        y = bottom - h;
      } else if (drag.mode === 'sw') {
        const right = orig.x + orig.w;
        w = Math.max(minSize, Math.min(right, orig.w - dx));
        h = lockedRatio
          ? Math.min(1 - orig.y, w / lockedRatio)
          : Math.max(minSize, Math.min(1 - orig.y, orig.h + dy));
        if (lockedRatio) w = h * lockedRatio;
        x = right - w;
      }
    }

    setState((p) => ({
      ...p,
      transform: {
        ...p.transform,
        crop: { x, y, w, h }
      }
    }));
  };

  const endCropDrag = () => {
    if (!cropDragRef.current) return;
    cropDragRef.current = null;
    pushSnapshot(stateRef.current);
  };

  // High-Resolution Lossless Export
  const handleExport = async () => {
    const engine = engineRef.current;
    if (!engine) return;

    showToast('正在渲染高清无损成片...');
    await new Promise((r) => setTimeout(r, 30));

    const glCanvas = engine.render(state, {
      compareOriginal: false,
      maxLongSide: 3200,
      ignoreCrop: false
    });
    const exportCanvas = document.createElement('canvas');
    renderCompositeOutput(glCanvas, state, exportCanvas, {
      compareOriginal: false,
      selectedOverlayId: null,
      isCropMode: false
    });

    const res = await saveOrShareCanvasImage(exportCanvas, '亚乐修图');
    // Restore preview resolution on engine
    setRenderTick((t) => t + 1);

    if (res.method === 'download') {
      setExportedModalUrl(res.dataUrl);
      showToast('已生成高清大图');
    } else {
      showToast('已调起相册保存面板');
    }
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    if (activeTab === 'crop') return;
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    const next = Math.min(5, Math.max(1, viewZoom * factor));
    setViewZoom(next);
    if (next <= 1.02) setViewPan({ x: 0, y: 0 });
  };

  const crop = state.transform.crop;

  return (
    <div className="studio-shell">
      {/* Top Action Bar */}
      <header className="top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button className="icon-btn" onClick={onBack} title="返回首页">
            <ArrowLeft size={20} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            className="icon-btn"
            disabled={historyIndex <= 0}
            onClick={handleUndo}
            title="撤销"
          >
            <Undo2 size={19} />
          </button>
          <button
            className="icon-btn"
            disabled={historyIndex >= history.length - 1}
            onClick={handleRedo}
            title="重做"
          >
            <Redo2 size={19} />
          </button>
        </div>

        <button className="pill-btn primary" onClick={handleExport}>
          <Download size={14} /> 保存
        </button>
      </header>

      {/* Center Interactive Canvas Stage */}
      <main
        ref={stageRef}
        className="canvas-stage"
        onWheel={handleWheelZoom}
      >
        <canvas
          ref={displayCanvasRef}
          className="display-canvas"
          style={{
            transform:
              activeTab === 'crop'
                ? 'none'
                : `translate(${viewPan.x}px, ${viewPan.y}px) scale(${viewZoom})`,
            transformOrigin: 'center center'
          }}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
        />

        {/* Interactive Crop Box in Crop Tab */}
        {activeTab === 'crop' && canvasBounds && (
          <div
            className="crop-overlay-layer"
            style={{
              left: canvasBounds.left,
              top: canvasBounds.top,
              width: canvasBounds.width,
              height: canvasBounds.height
            }}
            onPointerMove={moveCropDrag}
            onPointerUp={endCropDrag}
            onPointerCancel={endCropDrag}
          >
            <div
              className="crop-box"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`
              }}
              onPointerDown={(e) => startCropDrag(e, 'move')}
            >
              <div className="crop-grid-h1" />
              <div className="crop-grid-h2" />
              <div className="crop-grid-v1" />
              <div className="crop-grid-v2" />

              <div
                className="crop-handle nw"
                onPointerDown={(e) => startCropDrag(e, 'nw')}
              />
              <div
                className="crop-handle ne"
                onPointerDown={(e) => startCropDrag(e, 'ne')}
              />
              <div
                className="crop-handle sw"
                onPointerDown={(e) => startCropDrag(e, 'sw')}
              />
              <div
                className="crop-handle se"
                onPointerDown={(e) => startCropDrag(e, 'se')}
              />
            </div>
          </div>
        )}

        {/* Floating Zoom Reset & Hold-to-Compare Original Pill */}
        <div className="floating-stage-controls">
          {viewZoom > 1.02 && activeTab !== 'crop' && (
            <button
              className="stage-pill"
              onClick={() => {
                setViewZoom(1);
                setViewPan({ x: 0, y: 0 });
              }}
            >
              {Math.round(viewZoom * 100)}% 复位
            </button>
          )}
          <button
            className="stage-pill"
            onPointerDown={() => setCompareOriginal(true)}
            onPointerUp={() => setCompareOriginal(false)}
            onPointerLeave={() => setCompareOriginal(false)}
            onTouchStart={() => setCompareOriginal(true)}
            onTouchEnd={() => setCompareOriginal(false)}
          >
            <Eye size={14} /> 按住对比
          </button>
        </div>

        {/* Live Brush / Liquify / Heal Ring */}
        {cursorRing && (
          <div
            className="brush-cursor-ring"
            style={{
              left: cursorRing.x,
              top: cursorRing.y,
              width: Math.max(12, cursorRing.diameter * viewZoom),
              height: Math.max(12, cursorRing.diameter * viewZoom)
            }}
          />
        )}

        {toastMsg && <div className="studio-toast">{toastMsg}</div>}
      </main>

      {/* Bottom Tool Controls + 12-Module Tab Bar */}
      <section className="bottom-dock">
        <BottomToolPanels
          activeTab={activeTab}
          state={state}
          updateStateLive={updateStateLive}
          commitStateChange={commitStateChange}
          applyAspectRatio={applyAspectRatio}
          faceCount={faces.length}
          faceLoading={faceLoading}
          showLandmarks={showLandmarks}
          setShowLandmarks={setShowLandmarks}
          liquifyMode={liquifyMode}
          setLiquifyMode={setLiquifyMode}
          liquifyRadius={liquifyRadius}
          setLiquifyRadius={setLiquifyRadius}
          liquifyStrength={liquifyStrength}
          setLiquifyStrength={setLiquifyStrength}
          healRadius={healRadius}
          setHealRadius={setHealRadius}
          brushKind={brushKind}
          setBrushKind={setBrushKind}
          brushColor={brushColor}
          setBrushColor={setBrushColor}
          brushSize={brushSize}
          setBrushSize={setBrushSize}
          brushOpacity={brushOpacity}
          setBrushOpacity={setBrushOpacity}
          selectedOverlayId={selectedOverlayId}
          setSelectedOverlayId={setSelectedOverlayId}
        />

        <nav className="main-tab-strip">
          {MAIN_TABS.map((t) => (
            <button
              key={t.id}
              className={`main-tab-btn ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => {
                setActiveTab(t.id);
                triggerLightHaptic();
              }}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      </section>

      {/* Export Result Preview Modal (also supports iOS Safari long-press save) */}
      {exportedModalUrl && (
        <div
          className="export-modal-backdrop"
          onClick={() => setExportedModalUrl(null)}
        >
          <div
            className="export-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <span style={{ fontWeight: 700, fontSize: 15 }}>成片已导出</span>
              <button
                className="icon-btn"
                onClick={() => setExportedModalUrl(null)}
              >
                <X size={18} />
              </button>
            </div>
            <img src={exportedModalUrl} alt="导出预览" />
            <div style={{ fontSize: 12, color: '#94a3b8', textAlign: 'center' }}>
              电脑已自动触发下载；手机端也可直接长按上方图片选择「存储到“照片”」
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
