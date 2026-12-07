import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { LIQUIFY_GRID_SIZE } from '../constants/presets';
import {
  FaceLandmarkPoint,
  FaceReshapeParams,
  LiquifyMode,
  ManualFaceRig,
  SculptHandleId,
  SculptHandleNode,
  TransformParams
} from '../types/editor';

let landmarkerPromise: Promise<FaceLandmarker | null> | null = null;

export async function getFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
        const landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: './mediapipe/face_landmarker.task',
            delegate: 'GPU'
          },
          runningMode: 'IMAGE',
          numFaces: 3,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false
        });
        return landmarker;
      } catch (gpuErr) {
        try {
          const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
          return await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: './mediapipe/face_landmarker.task',
              delegate: 'CPU'
            },
            runningMode: 'IMAGE',
            numFaces: 3
          });
        } catch (cpuErr) {
          console.warn('FaceLandmarker initialization failed:', gpuErr, cpuErr);
          return null;
        }
      }
    })();
  }
  return landmarkerPromise;
}

export async function detectFacesInImage(
  image: HTMLImageElement | HTMLCanvasElement
): Promise<FaceLandmarkPoint[][]> {
  const landmarker = await getFaceLandmarker();
  if (!landmarker) return [];
  try {
    const result = landmarker.detect(image);
    if (!result.faceLandmarks || !result.faceLandmarks.length) return [];
    return result.faceLandmarks.map((lmList) =>
      lmList.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z }))
    );
  } catch (err) {
    console.warn('Face detection error:', err);
    return [];
  }
}

// MediaPipe 478 Face Mesh canonical contour indices
const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109
];

const LEFT_EYE_INDICES = [
  33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246
];

const RIGHT_EYE_INDICES = [
  362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398
];

const INNER_LIP_INDICES = [
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87,
  178, 88, 95
];

const OUTER_LIP_INDICES = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37,
  39, 40, 185
];

const LEFT_DARK_CIRCLE_INDICES = [33, 144, 145, 153, 133, 120, 119, 118, 117, 111];
const RIGHT_DARK_CIRCLE_INDICES = [362, 380, 374, 373, 263, 340, 346, 347, 348, 349];

function fillLandmarkPolygon(
  ctx: CanvasRenderingContext2D,
  pts: FaceLandmarkPoint[],
  indices: number[],
  w: number,
  h: number
): void {
  if (!indices.length) return;
  ctx.beginPath();
  for (let i = 0; i < indices.length; i++) {
    const pt = pts[indices[i]];
    if (!pt) continue;
    if (i === 0) ctx.moveTo(pt.x * w, pt.y * h);
    else ctx.lineTo(pt.x * w, pt.y * h);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Generates an RGBA face feature mask texture for WebGL2:
 * R = Face Skin (feathered oval minus eyes & lips)
 * G = Eyes (for brightenEyes)
 * B = Inner Mouth (for whitenTeeth)
 * A = Under-eye zone (for darkCircles)
 */
export function buildFaceFeatureMaskCanvas(
  faces: FaceLandmarkPoint[][],
  imgWidth: number,
  imgHeight: number
): HTMLCanvasElement | null {
  if (!faces.length) return null;

  const scale = Math.min(1, 320 / Math.max(imgWidth, imgHeight));
  const w = Math.max(64, Math.round(imgWidth * scale));
  const h = Math.max(64, Math.round(imgHeight * scale));

  const createLayer = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  // 1. Skin channel
  const skinCanvas = createLayer();
  const sCtx = skinCanvas.getContext('2d')!;
  sCtx.filter = `blur(${Math.max(4, Math.round(Math.min(w, h) * 0.035))}px)`;
  sCtx.fillStyle = '#ffffff';
  for (const pts of faces) {
    fillLandmarkPolygon(sCtx, pts, FACE_OVAL_INDICES, w, h);
  }
  sCtx.globalCompositeOperation = 'destination-out';
  sCtx.filter = `blur(${Math.max(2, Math.round(Math.min(w, h) * 0.012))}px)`;
  for (const pts of faces) {
    fillLandmarkPolygon(sCtx, pts, LEFT_EYE_INDICES, w, h);
    fillLandmarkPolygon(sCtx, pts, RIGHT_EYE_INDICES, w, h);
    fillLandmarkPolygon(sCtx, pts, OUTER_LIP_INDICES, w, h);
  }

  // 2. Eyes channel
  const eyeCanvas = createLayer();
  const eCtx = eyeCanvas.getContext('2d')!;
  eCtx.filter = `blur(${Math.max(2, Math.round(Math.min(w, h) * 0.012))}px)`;
  eCtx.fillStyle = '#ffffff';
  for (const pts of faces) {
    fillLandmarkPolygon(eCtx, pts, LEFT_EYE_INDICES, w, h);
    fillLandmarkPolygon(eCtx, pts, RIGHT_EYE_INDICES, w, h);
  }

  // 3. Inner mouth / teeth channel
  const teethCanvas = createLayer();
  const tCtx = teethCanvas.getContext('2d')!;
  tCtx.filter = `blur(${Math.max(1, Math.round(Math.min(w, h) * 0.008))}px)`;
  tCtx.fillStyle = '#ffffff';
  for (const pts of faces) {
    fillLandmarkPolygon(tCtx, pts, INNER_LIP_INDICES, w, h);
  }

  // 4. Dark circles channel
  const dcCanvas = createLayer();
  const dCtx = dcCanvas.getContext('2d')!;
  dCtx.filter = `blur(${Math.max(3, Math.round(Math.min(w, h) * 0.022))}px)`;
  dCtx.fillStyle = '#ffffff';
  for (const pts of faces) {
    fillLandmarkPolygon(dCtx, pts, LEFT_DARK_CIRCLE_INDICES, w, h);
    fillLandmarkPolygon(dCtx, pts, RIGHT_DARK_CIRCLE_INDICES, w, h);
  }

  // Pack R, G, B, A into output canvas
  const outCanvas = createLayer();
  const oCtx = outCanvas.getContext('2d')!;
  const outData = oCtx.createImageData(w, h);
  const skinPx = sCtx.getImageData(0, 0, w, h).data;
  const eyePx = eCtx.getImageData(0, 0, w, h).data;
  const teethPx = tCtx.getImageData(0, 0, w, h).data;
  const dcPx = dCtx.getImageData(0, 0, w, h).data;

  const dst = outData.data;
  for (let i = 0; i < w * h * 4; i += 4) {
    dst[i] = skinPx[i + 3]; // R = skin alpha
    dst[i + 1] = eyePx[i + 3]; // G = eye alpha
    dst[i + 2] = teethPx[i + 3]; // B = inner lip alpha
    dst[i + 3] = dcPx[i + 3]; // A = dark circle alpha
  }
  oCtx.putImageData(outData, 0, 0);
  return outCanvas;
}

/**
 * Adds a smooth local push warp to the 96x96 UV displacement grid:
 * To move visual pixels FROM `srcPt` TOWARD `srcPt + moveVec`,
 * the shader lookup UV at `srcPt + moveVec` must sample backward (`-moveVec`).
 */
function addLocalPushWarp(
  grid: Float32Array,
  cx: number,
  cy: number,
  moveX: number,
  moveY: number,
  radiusAspect: number,
  imgAspect: number
): void {
  if (Math.abs(moveX) < 1e-6 && Math.abs(moveY) < 1e-6) return;
  const rSq = radiusAspect * radiusAspect;
  if (rSq < 1e-7) return;

  const rxUV = radiusAspect / Math.max(0.25, imgAspect);
  const ryUV = radiusAspect;

  const gxMin = Math.max(0, Math.floor((cx - rxUV) * (LIQUIFY_GRID_SIZE - 1)));
  const gxMax = Math.min(
    LIQUIFY_GRID_SIZE - 1,
    Math.ceil((cx + rxUV) * (LIQUIFY_GRID_SIZE - 1))
  );
  const gyMin = Math.max(0, Math.floor((cy - ryUV) * (LIQUIFY_GRID_SIZE - 1)));
  const gyMax = Math.min(
    LIQUIFY_GRID_SIZE - 1,
    Math.ceil((cy + ryUV) * (LIQUIFY_GRID_SIZE - 1))
  );

  for (let gy = gyMin; gy <= gyMax; gy++) {
    const v = gy / (LIQUIFY_GRID_SIZE - 1);
    const dy = v - cy;
    for (let gx = gxMin; gx <= gxMax; gx++) {
      const u = gx / (LIQUIFY_GRID_SIZE - 1);
      const dxAspect = (u - cx) * imgAspect;
      const distSq = dxAspect * dxAspect + dy * dy;
      if (distSq >= rSq) continue;

      const falloff = 1 - distSq / rSq;
      const w = falloff * falloff;
      const idx = (gy * LIQUIFY_GRID_SIZE + gx) * 2;
      grid[idx] -= moveX * w;
      grid[idx + 1] -= moveY * w;
    }
  }
}

/**
 * Adds radial bloat (>0 expands features outward) or pucker (<0 shrinks features inward).
 */
function addRadialScaleWarp(
  grid: Float32Array,
  cx: number,
  cy: number,
  strength: number,
  radiusAspect: number,
  imgAspect: number
): void {
  if (Math.abs(strength) < 1e-5) return;
  const rSq = radiusAspect * radiusAspect;
  if (rSq < 1e-7) return;

  const rxUV = radiusAspect / Math.max(0.25, imgAspect);
  const ryUV = radiusAspect;

  const gxMin = Math.max(0, Math.floor((cx - rxUV) * (LIQUIFY_GRID_SIZE - 1)));
  const gxMax = Math.min(
    LIQUIFY_GRID_SIZE - 1,
    Math.ceil((cx + rxUV) * (LIQUIFY_GRID_SIZE - 1))
  );
  const gyMin = Math.max(0, Math.floor((cy - ryUV) * (LIQUIFY_GRID_SIZE - 1)));
  const gyMax = Math.min(
    LIQUIFY_GRID_SIZE - 1,
    Math.ceil((cy + ryUV) * (LIQUIFY_GRID_SIZE - 1))
  );

  for (let gy = gyMin; gy <= gyMax; gy++) {
    const v = gy / (LIQUIFY_GRID_SIZE - 1);
    const dy = v - cy;
    for (let gx = gxMin; gx <= gxMax; gx++) {
      const u = gx / (LIQUIFY_GRID_SIZE - 1);
      const dxUV = u - cx;
      const dxAspect = dxUV * imgAspect;
      const distSq = dxAspect * dxAspect + dy * dy;
      if (distSq >= rSq) continue;

      const falloff = 1 - distSq / rSq;
      const w = falloff * falloff * strength;
      const idx = (gy * LIQUIFY_GRID_SIZE + gx) * 2;
      // Positive strength = bloat -> pull sample UV toward center
      grid[idx] -= dxUV * w;
      grid[idx + 1] -= dy * w;
    }
  }
}

export function hasAnyReshape(r: FaceReshapeParams): boolean {
  return (
    r.slimFace !== 0 ||
    r.vFace !== 0 ||
    r.cheekbone !== 0 ||
    r.chinLength !== 0 ||
    r.forehead !== 0 ||
    r.bigEyes !== 0 ||
    r.eyeDistance !== 0 ||
    r.eyeTilt !== 0 ||
    r.slimNose !== 0 ||
    r.noseTip !== 0 ||
    r.mouthSize !== 0 ||
    r.smile !== 0
  );
}

export const SCULPT_SYMMETRY_PAIRS: Partial<Record<SculptHandleId, SculptHandleId>> = {
  browL: 'browR',
  browR: 'browL',
  eyeL: 'eyeR',
  eyeR: 'eyeL',
  eyeTailL: 'eyeTailR',
  eyeTailR: 'eyeTailL',
  cheekboneL: 'cheekboneR',
  cheekboneR: 'cheekboneL',
  cheekL: 'cheekR',
  cheekR: 'cheekL',
  jawL: 'jawR',
  jawR: 'jawL',
  noseWingL: 'noseWingR',
  noseWingR: 'noseWingL',
  mouthL: 'mouthR',
  mouthR: 'mouthL'
};

export function createManualFaceRigFromLandmarks(
  faces: FaceLandmarkPoint[][],
  imgAspect = 0.75
): ManualFaceRig {
  const makeNode = (
    id: SculptHandleId,
    label: string,
    x: number,
    y: number,
    radiusScale: number
  ): SculptHandleNode => ({
    id,
    label,
    baseX: x,
    baseY: y,
    offsetX: 0,
    offsetY: 0,
    radiusScale
  });

  if (faces.length > 0 && faces[0].length >= 400) {
    const lm = faces[0];
    const eyeLCenter = lm[468] ?? {
      x: (lm[33].x + lm[133].x) * 0.5,
      y: (lm[159].y + lm[145].y) * 0.5
    };
    const eyeRCenter = lm[473] ?? {
      x: (lm[362].x + lm[263].x) * 0.5,
      y: (lm[386].y + lm[374].y) * 0.5
    };

    return {
      influenceScale: 1.0,
      handles: {
        forehead: makeNode('forehead', '额头', lm[10].x, lm[10].y, 0.42),
        browL: makeNode('browL', '左眉', lm[105].x, lm[105].y, 0.22),
        browR: makeNode('browR', '右眉', lm[334].x, lm[334].y, 0.22),
        eyeL: makeNode('eyeL', '左眼', eyeLCenter.x, eyeLCenter.y, 0.22),
        eyeR: makeNode('eyeR', '右眼', eyeRCenter.x, eyeRCenter.y, 0.22),
        eyeTailL: makeNode('eyeTailL', '左眼尾', lm[33].x, lm[33].y, 0.17),
        eyeTailR: makeNode('eyeTailR', '右眼尾', lm[263].x, lm[263].y, 0.17),
        cheekboneL: makeNode('cheekboneL', '左颧骨', lm[116].x, lm[116].y, 0.30),
        cheekboneR: makeNode('cheekboneR', '右颧骨', lm[345].x, lm[345].y, 0.30),
        cheekL: makeNode('cheekL', '左脸颊', lm[132].x, lm[132].y, 0.38),
        cheekR: makeNode('cheekR', '右脸颊', lm[361].x, lm[361].y, 0.38),
        jawL: makeNode('jawL', '左下颌', lm[172].x, lm[172].y, 0.35),
        jawR: makeNode('jawR', '右下颌', lm[397].x, lm[397].y, 0.35),
        chin: makeNode('chin', '下巴', lm[152].x, lm[152].y, 0.38),
        noseWingL: makeNode('noseWingL', '左鼻翼', lm[129].x, lm[129].y, 0.17),
        noseWingR: makeNode('noseWingR', '右鼻翼', lm[358].x, lm[358].y, 0.17),
        noseTip: makeNode('noseTip', '鼻尖', lm[1].x, lm[1].y, 0.19),
        mouthL: makeNode('mouthL', '左嘴角', lm[61].x, lm[61].y, 0.18),
        mouthR: makeNode('mouthR', '右嘴角', lm[291].x, lm[291].y, 0.18)
      }
    };
  }

  // Fallback proportional human facial rig centered in portrait frame
  const cx = 0.5;
  const cy = 0.455;
  const rx = Math.min(0.24, 0.154 / Math.max(0.55, imgAspect));
  const ry = 0.165;

  return {
    influenceScale: 1.0,
    handles: {
      forehead: makeNode('forehead', '额头', cx, cy - ry * 0.90, 0.42),
      browL: makeNode('browL', '左眉', cx - rx * 0.49, cy - ry * 0.58, 0.22),
      browR: makeNode('browR', '右眉', cx + rx * 0.49, cy - ry * 0.58, 0.22),
      eyeL: makeNode('eyeL', '左眼', cx - rx * 0.47, cy - ry * 0.33, 0.22),
      eyeR: makeNode('eyeR', '右眼', cx + rx * 0.47, cy - ry * 0.33, 0.22),
      eyeTailL: makeNode('eyeTailL', '左眼尾', cx - rx * 0.68, cy - ry * 0.33, 0.17),
      eyeTailR: makeNode('eyeTailR', '右眼尾', cx + rx * 0.68, cy - ry * 0.33, 0.17),
      cheekboneL: makeNode('cheekboneL', '左颧骨', cx - rx * 0.96, cy - ry * 0.06, 0.30),
      cheekboneR: makeNode('cheekboneR', '右颧骨', cx + rx * 0.96, cy - ry * 0.06, 0.30),
      cheekL: makeNode('cheekL', '左脸颊', cx - rx * 0.88, cy + ry * 0.36, 0.38),
      cheekR: makeNode('cheekR', '右脸颊', cx + rx * 0.88, cy + ry * 0.36, 0.38),
      jawL: makeNode('jawL', '左下颌', cx - rx * 0.64, cy + ry * 0.71, 0.35),
      jawR: makeNode('jawR', '右下颌', cx + rx * 0.64, cy + ry * 0.71, 0.35),
      chin: makeNode('chin', '下巴', cx, cy + ry * 0.97, 0.38),
      noseWingL: makeNode('noseWingL', '左鼻翼', cx - rx * 0.18, cy + ry * 0.10, 0.17),
      noseWingR: makeNode('noseWingR', '右鼻翼', cx + rx * 0.18, cy + ry * 0.10, 0.17),
      noseTip: makeNode('noseTip', '鼻尖', cx, cy + ry * 0.10, 0.19),
      mouthL: makeNode('mouthL', '左嘴角', cx - rx * 0.29, cy + ry * 0.39, 0.18),
      mouthR: makeNode('mouthR', '右嘴角', cx + rx * 0.29, cy + ry * 0.39, 0.18)
    }
  };
}

export function buildSyntheticLandmarksFromRig(rig: ManualFaceRig): FaceLandmarkPoint[] {
  const pts: FaceLandmarkPoint[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const h = rig.handles;
  const setPt = (indices: number[], node: SculptHandleNode) => {
    for (const idx of indices) {
      pts[idx] = { x: node.baseX, y: node.baseY };
    }
  };

  setPt([10, 109, 338], h.forehead);
  setPt([152], h.chin);
  setPt([1, 2], h.noseTip);
  setPt([234, 127, 116], h.cheekboneL);
  setPt([454, 356, 345], h.cheekboneR);
  setPt([93, 132, 58], h.cheekL);
  setPt([323, 361, 288], h.cheekR);
  setPt([172, 136, 150, 149, 176], h.jawL);
  setPt([397, 365, 379, 378, 400], h.jawR);
  setPt([468, 159, 145], h.eyeL);
  setPt([473, 386, 374], h.eyeR);
  setPt([33], h.eyeTailL);
  setPt([263], h.eyeTailR);
  pts[133] = { x: h.eyeL.baseX * 2 - h.eyeTailL.baseX, y: h.eyeL.baseY };
  pts[362] = { x: h.eyeR.baseX * 2 - h.eyeTailR.baseX, y: h.eyeR.baseY };
  setPt([129], h.noseWingL);
  setPt([358], h.noseWingR);
  setPt([61], h.mouthL);
  setPt([291], h.mouthR);
  pts[0] = {
    x: (h.mouthL.baseX + h.mouthR.baseX) * 0.5,
    y: (h.mouthL.baseY + h.mouthR.baseY) * 0.5 - 0.01
  };
  pts[17] = {
    x: (h.mouthL.baseX + h.mouthR.baseX) * 0.5,
    y: (h.mouthL.baseY + h.mouthR.baseY) * 0.5 + 0.01
  };
  return pts;
}

export function updateRigHandleOffsetWithSymmetry(
  rig: ManualFaceRig,
  handleId: SculptHandleId,
  newOffsetX: number,
  newOffsetY: number,
  symmetry: boolean,
  imgAspect: number
): ManualFaceRig {
  const nextHandles = { ...rig.handles };
  nextHandles[handleId] = {
    ...nextHandles[handleId],
    offsetX: Math.max(-0.22, Math.min(0.22, newOffsetX)),
    offsetY: Math.max(-0.22, Math.min(0.22, newOffsetY))
  };

  const twinId = SCULPT_SYMMETRY_PAIRS[handleId];
  if (symmetry && twinId) {
    const fh = rig.handles.forehead;
    const ch = rig.handles.chin;
    const ax = (ch.baseX - fh.baseX) * imgAspect;
    const ay = ch.baseY - fh.baseY;
    const len = Math.max(0.01, Math.hypot(ax, ay));
    const ux = ax / len;
    const uy = ay / len;
    // Perpendicular right vector
    const px = -uy;
    const py = ux;

    const dxA = nextHandles[handleId].offsetX * imgAspect;
    const dyA = nextHandles[handleId].offsetY;

    const along = dxA * ux + dyA * uy;
    const across = dxA * px + dyA * py;

    // Mirror across the forehead-chin centerline
    const mirA_X = along * ux - across * px;
    const mirA_Y = along * uy - across * py;

    nextHandles[twinId] = {
      ...nextHandles[twinId],
      offsetX: Math.max(-0.22, Math.min(0.22, mirA_X / Math.max(0.25, imgAspect))),
      offsetY: Math.max(-0.22, Math.min(0.22, mirA_Y))
    };
  }

  return {
    ...rig,
    handles: nextHandles
  };
}

export function translateOrScaleManualRig(
  rig: ManualFaceRig,
  dxUV: number,
  dyUV: number,
  scaleFactor = 1.0
): ManualFaceRig {
  const keys = Object.keys(rig.handles) as SculptHandleId[];
  let cx = 0;
  let cy = 0;
  for (const k of keys) {
    cx += rig.handles[k].baseX;
    cy += rig.handles[k].baseY;
  }
  cx /= keys.length;
  cy /= keys.length;

  const nextHandles = { ...rig.handles };
  for (const k of keys) {
    const node = rig.handles[k];
    const nx = (node.baseX - cx) * scaleFactor + cx + dxUV;
    const ny = (node.baseY - cy) * scaleFactor + cy + dyUV;
    nextHandles[k] = {
      ...node,
      baseX: Math.max(0.02, Math.min(0.98, nx)),
      baseY: Math.max(0.02, Math.min(0.98, ny))
    };
  }

  return {
    ...rig,
    handles: nextHandles
  };
}

/**
 * Combines manual liquify grid + automatic 478-landmark facial reshaping
 * + 19-point manual face sculpting rig + freeze mask protection into a single 96x96 UV field.
 */
export function computeCombinedWarpGrid(
  manualLiquifyGrid: Float32Array,
  reshape: FaceReshapeParams,
  faces: FaceLandmarkPoint[][],
  imgWidth: number,
  imgHeight: number,
  manualFaceRig?: ManualFaceRig | null,
  freezeMask?: Uint8Array | null
): Float32Array {
  const combined = new Float32Array(manualLiquifyGrid);
  const aspect = imgWidth / Math.max(1, imgHeight);

  const effectiveFaces =
    faces.length > 0
      ? faces
      : manualFaceRig
      ? [buildSyntheticLandmarksFromRig(manualFaceRig)]
      : [];

  if (effectiveFaces.length > 0 && hasAnyReshape(reshape)) {
    for (const lm of effectiveFaces) {
    if (lm.length < 400) continue;

    // Face local axes & scale (handles tilted heads naturally!)
    const leftCheek = lm[234];
    const rightCheek = lm[454];
    const foreheadTop = lm[10];
    const chinBottom = lm[152];
    const noseTip = lm[1];
    const subnasale = lm[2];

    const faceVecX = (rightCheek.x - leftCheek.x) * aspect;
    const faceVecY = rightCheek.y - leftCheek.y;
    const faceWidth = Math.hypot(faceVecX, faceVecY);
    if (faceWidth < 0.03) continue;

    // Unit right vector & unit down vector in aspect-normalized space
    const ux = faceVecX / faceWidth;
    const uy = faceVecY / faceWidth;
    const vx = (chinBottom.x - foreheadTop.x) * aspect;
    const vy = chinBottom.y - foreheadTop.y;
    const faceHeight = Math.max(0.03, Math.hypot(vx, vy));
    const dxDown = vx / faceHeight;
    const dyDown = vy / faceHeight;

    // Helper converting aspect-space displacement back to UV displacement
    const toUV = (ax: number, ay: number): [number, number] => [
      ax / Math.max(0.25, aspect),
      ay
    ];

    // 1. 瘦脸 (Slim Face - mid-lower cheek contours inward toward nose/mouth axis)
    if (reshape.slimFace > 0) {
      const s = (reshape.slimFace / 100) * faceWidth * 0.075;
      const leftContour = [93, 132, 58, 172];
      const rightContour = [323, 361, 288, 397];
      for (const idx of leftContour) {
        const pt = lm[idx];
        const [mx, my] = toUV(ux * s, uy * s);
        addLocalPushWarp(combined, pt.x, pt.y, mx, my, faceWidth * 0.34, aspect);
      }
      for (const idx of rightContour) {
        const pt = lm[idx];
        const [mx, my] = toUV(-ux * s, -uy * s);
        addLocalPushWarp(combined, pt.x, pt.y, mx, my, faceWidth * 0.34, aspect);
      }
    }

    // 2. V脸/小脸 (V-Face - lower jaw inward + slightly upward)
    if (reshape.vFace > 0) {
      const s = (reshape.vFace / 100) * faceWidth * 0.072;
      const leftJaw = [136, 150, 149, 176];
      const rightJaw = [365, 379, 378, 400];
      for (const idx of leftJaw) {
        const pt = lm[idx];
        const [mx, my] = toUV(ux * s - dxDown * s * 0.38, uy * s - dyDown * s * 0.38);
        addLocalPushWarp(combined, pt.x, pt.y, mx, my, faceWidth * 0.32, aspect);
      }
      for (const idx of rightJaw) {
        const pt = lm[idx];
        const [mx, my] = toUV(-ux * s - dxDown * s * 0.38, -uy * s - dyDown * s * 0.38);
        addLocalPushWarp(combined, pt.x, pt.y, mx, my, faceWidth * 0.32, aspect);
      }
    }

    // 3. 收颧骨 (Cheekbone)
    if (reshape.cheekbone > 0) {
      const s = (reshape.cheekbone / 100) * faceWidth * 0.055;
      for (const idx of [234, 127, 116]) {
        const pt = lm[idx];
        const [mx, my] = toUV(ux * s, uy * s);
        addLocalPushWarp(combined, pt.x, pt.y, mx, my, faceWidth * 0.26, aspect);
      }
      for (const idx of [454, 356, 345]) {
        const pt = lm[idx];
        const [mx, my] = toUV(-ux * s, -uy * s);
        addLocalPushWarp(combined, pt.x, pt.y, mx, my, faceWidth * 0.26, aspect);
      }
    }

    // 4. 下巴长短 (Chin length: negative = shorter chin, positive = longer chin)
    if (reshape.chinLength !== 0) {
      const s = (reshape.chinLength / 50) * faceHeight * 0.065;
      const [mx, my] = toUV(dxDown * s, dyDown * s);
      addLocalPushWarp(
        combined,
        chinBottom.x,
        chinBottom.y,
        mx,
        my,
        faceWidth * 0.38,
        aspect
      );
    }

    // 5. 发际线/额头 (Forehead)
    if (reshape.forehead !== 0) {
      const s = -(reshape.forehead / 50) * faceHeight * 0.06;
      const [mx, my] = toUV(dxDown * s, dyDown * s);
      for (const idx of [10, 109, 338]) {
        const pt = lm[idx];
        addLocalPushWarp(combined, pt.x, pt.y, mx * 0.55, my * 0.55, faceWidth * 0.38, aspect);
      }
    }

    // Eye centers (prefer iris 468 & 473 if available)
    const leftEyeCenter =
      lm[468] ?? {
        x: (lm[33].x + lm[133].x) * 0.5,
        y: (lm[159].y + lm[145].y) * 0.5
      };
    const rightEyeCenter =
      lm[473] ?? {
        x: (lm[362].x + lm[263].x) * 0.5,
        y: (lm[386].y + lm[374].y) * 0.5
      };

    // 6. 大眼 (Big Eyes)
    if (reshape.bigEyes > 0) {
      const strength = (reshape.bigEyes / 100) * 0.34;
      const eyeR = faceWidth * 0.22;
      addRadialScaleWarp(combined, leftEyeCenter.x, leftEyeCenter.y, strength, eyeR, aspect);
      addRadialScaleWarp(combined, rightEyeCenter.x, rightEyeCenter.y, strength, eyeR, aspect);
    }

    // 7. 眼距 (Eye Distance)
    if (reshape.eyeDistance !== 0) {
      const s = (reshape.eyeDistance / 50) * faceWidth * 0.032;
      const [mxL, myL] = toUV(-ux * s, -uy * s);
      const [mxR, myR] = toUV(ux * s, uy * s);
      addLocalPushWarp(combined, leftEyeCenter.x, leftEyeCenter.y, mxL, myL, faceWidth * 0.2, aspect);
      addLocalPushWarp(combined, rightEyeCenter.x, rightEyeCenter.y, mxR, myR, faceWidth * 0.2, aspect);
    }

    // 8. 眼角上下 (Eye Tilt)
    if (reshape.eyeTilt !== 0) {
      const s = -(reshape.eyeTilt / 50) * faceHeight * 0.026;
      const [mx, my] = toUV(dxDown * s, dyDown * s);
      addLocalPushWarp(combined, lm[33].x, lm[33].y, mx, my, faceWidth * 0.14, aspect);
      addLocalPushWarp(combined, lm[263].x, lm[263].y, mx, my, faceWidth * 0.14, aspect);
    }

    // 9. 瘦鼻翼 (Slim Nose)
    if (reshape.slimNose > 0) {
      const s = (reshape.slimNose / 100) * faceWidth * 0.036;
      const leftAlar = lm[129];
      const rightAlar = lm[358];
      const [mxL, myL] = toUV(ux * s, uy * s);
      const [mxR, myR] = toUV(-ux * s, -uy * s);
      addLocalPushWarp(combined, leftAlar.x, leftAlar.y, mxL, myL, faceWidth * 0.16, aspect);
      addLocalPushWarp(combined, rightAlar.x, rightAlar.y, mxR, myR, faceWidth * 0.16, aspect);
    }

    // 10. 鼻尖长短 (Nose Tip: positive = shorter/upturned, negative = longer)
    if (reshape.noseTip !== 0) {
      const s = -(reshape.noseTip / 50) * faceHeight * 0.032;
      const [mx, my] = toUV(dxDown * s, dyDown * s);
      addLocalPushWarp(combined, noseTip.x, noseTip.y, mx, my, faceWidth * 0.18, aspect);
      addLocalPushWarp(combined, subnasale.x, subnasale.y, mx * 0.5, my * 0.5, faceWidth * 0.15, aspect);
    }

    // 11. 嘴型大小 (Mouth Size)
    const mouthCenter = {
      x: (lm[61].x + lm[291].x) * 0.5,
      y: (lm[0].y + lm[17].y) * 0.5
    };
    if (reshape.mouthSize !== 0) {
      const strength = (reshape.mouthSize / 50) * 0.26;
      addRadialScaleWarp(combined, mouthCenter.x, mouthCenter.y, strength, faceWidth * 0.22, aspect);
    }

    // 12. 微笑唇 (Smile - lift left & right mouth corners upward)
    if (reshape.smile > 0) {
      const s = (reshape.smile / 100) * faceHeight * 0.034;
      const [mxL, myL] = toUV(-dxDown * s - ux * s * 0.22, -dyDown * s - uy * s * 0.22);
      const [mxR, myR] = toUV(-dxDown * s + ux * s * 0.22, -dyDown * s + uy * s * 0.22);
      addLocalPushWarp(combined, lm[61].x, lm[61].y, mxL, myL, faceWidth * 0.15, aspect);
      addLocalPushWarp(combined, lm[291].x, lm[291].y, mxR, myR, faceWidth * 0.15, aspect);
    }
  }
  }

  // Apply 19-point manual face sculpting handle displacements
  if (manualFaceRig) {
    const h = manualFaceRig.handles;
    const faceWidth = Math.max(
      0.06,
      Math.hypot(
        (h.cheekboneR.baseX - h.cheekboneL.baseX) * aspect,
        h.cheekboneR.baseY - h.cheekboneL.baseY
      )
    );
    const keys = Object.keys(h) as SculptHandleId[];
    for (const k of keys) {
      const node = h[k];
      if (Math.abs(node.offsetX) > 1e-5 || Math.abs(node.offsetY) > 1e-5) {
        const radiusAspect = faceWidth * node.radiusScale * manualFaceRig.influenceScale;
        addLocalPushWarp(
          combined,
          node.baseX,
          node.baseY,
          node.offsetX,
          node.offsetY,
          radiusAspect,
          aspect
        );
      }
    }
  }

  // Apply Freeze Protection Mask (frozen cells remain 100% locked against all warping)
  if (freezeMask && freezeMask.length === LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE) {
    const total = LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE;
    for (let i = 0; i < total; i++) {
      const f = freezeMask[i];
      if (f > 0) {
        const keep = 1 - f / 255;
        combined[i * 2] *= keep;
        combined[i * 2 + 1] *= keep;
      }
    }
  }

  return combined;
}

/**
 * Forward maps source image UV (0..1) to cropped/transformed output canvas UV (0..1)
 * so facial control points & freeze masks render at exact visual locations.
 */
export function sourceUVToOutputUV(
  srcX: number,
  srcY: number,
  transform: TransformParams,
  outAspect: number
): { x: number; y: number } {
  let px = srcX;
  let py = srcY;

  const rot = ((transform.rotate90 % 360) + 360) % 360;
  if (rot === 90) {
    px = 1 - srcY;
    py = srcX;
  } else if (rot === 180) {
    px = 1 - srcX;
    py = 1 - srcY;
  } else if (rot === 270) {
    px = srcY;
    py = 1 - srcX;
  }

  if (transform.flipX) px = 1 - px;
  if (transform.flipY) py = 1 - py;

  let cx = (px - 0.5) * outAspect;
  let cy = py - 0.5;

  const angleRad = (transform.fineAngle * Math.PI) / 180;
  if (Math.abs(angleRad) > 0.0005) {
    const s = Math.sin(angleRad);
    const cs = Math.cos(angleRad);
    const rx = cx * cs - cy * s;
    const ry = cx * s + cy * cs;
    const zoom =
      1.0 / (Math.abs(cs) + Math.abs(Math.sin(-angleRad)) * Math.max(outAspect, 1.0 / Math.max(0.2, outAspect)) * 0.32);
    cx = rx / zoom;
    cy = ry / zoom;
  }

  px = cx / outAspect + 0.5;
  py = cy + 0.5;

  return {
    x: (px - transform.crop.x) / Math.max(1e-4, transform.crop.w),
    y: (py - transform.crop.y) / Math.max(1e-4, transform.crop.h)
  };
}

/**
 * Paints freeze (protect) or unfreeze (erase protection) onto the 96x96 freezeMask.
 */
export function applyFreezeMaskBrushStep(
  freezeMask: Uint8Array,
  isFreeze: boolean,
  srcX: number,
  srcY: number,
  radiusNorm: number,
  imgWidth: number,
  imgHeight: number
): void {
  const aspect = imgWidth / Math.max(1, imgHeight);
  const rSq = radiusNorm * radiusNorm;
  if (rSq < 1e-7) return;

  const rxUV = radiusNorm / Math.max(0.25, aspect);
  const ryUV = radiusNorm;

  const gxMin = Math.max(0, Math.floor((srcX - rxUV) * (LIQUIFY_GRID_SIZE - 1)));
  const gxMax = Math.min(
    LIQUIFY_GRID_SIZE - 1,
    Math.ceil((srcX + rxUV) * (LIQUIFY_GRID_SIZE - 1))
  );
  const gyMin = Math.max(0, Math.floor((srcY - ryUV) * (LIQUIFY_GRID_SIZE - 1)));
  const gyMax = Math.min(
    LIQUIFY_GRID_SIZE - 1,
    Math.ceil((srcY + ryUV) * (LIQUIFY_GRID_SIZE - 1))
  );

  for (let gy = gyMin; gy <= gyMax; gy++) {
    const v = gy / (LIQUIFY_GRID_SIZE - 1);
    const dy = v - srcY;
    for (let gx = gxMin; gx <= gxMax; gx++) {
      const u = gx / (LIQUIFY_GRID_SIZE - 1);
      const dxAspect = (u - srcX) * aspect;
      const distSq = dxAspect * dxAspect + dy * dy;
      if (distSq >= rSq) continue;

      const falloff = 1 - distSq / rSq;
      const delta = Math.round(falloff * 185);
      const idx = gy * LIQUIFY_GRID_SIZE + gx;
      if (isFreeze) {
        freezeMask[idx] = Math.min(255, freezeMask[idx] + delta);
      } else {
        freezeMask[idx] = Math.max(0, freezeMask[idx] - delta);
      }
    }
  }
}

/**
 * Maps normalized output canvas coordinates (0..1) back to unwarped source image UV (0..1),
 * matching the WebGL shader's transformUV() math so Liquify & Healing spots land pixel-accurately!
 */
export function outputUVToSourceUV(
  outX: number,
  outY: number,
  transform: TransformParams,
  outAspect: number
): { x: number; y: number } {
  let px = transform.crop.x + outX * transform.crop.w;
  let py = transform.crop.y + outY * transform.crop.h;

  let cx = (px - 0.5) * outAspect;
  let cy = py - 0.5;

  const perspX = transform.perspectiveX / 100;
  const perspY = transform.perspectiveY / 100;
  const denom = Math.max(0.25, 1.0 + cx * perspX * 0.85 + cy * perspY * 0.85);
  cx /= denom;
  cy /= denom;

  const angleRad = (transform.fineAngle * Math.PI) / 180;
  if (Math.abs(angleRad) > 0.0005) {
    const s = Math.sin(-angleRad);
    const cs = Math.cos(-angleRad);
    const zoom =
      1.0 / (Math.abs(cs) + Math.abs(s) * Math.max(outAspect, 1.0 / Math.max(0.2, outAspect)) * 0.32);
    cx *= zoom;
    cy *= zoom;
    const rx = cx * cs - cy * s;
    const ry = cx * s + cy * cs;
    cx = rx;
    cy = ry;
  }

  px = cx / outAspect + 0.5;
  py = cy + 0.5;

  if (transform.flipX) px = 1 - px;
  if (transform.flipY) py = 1 - py;

  const rot = ((transform.rotate90 % 360) + 360) % 360;
  if (rot === 90) {
    return { x: py, y: 1 - px };
  }
  if (rot === 180) {
    return { x: 1 - px, y: 1 - py };
  }
  if (rot === 270) {
    return { x: 1 - py, y: px };
  }
  return { x: px, y: py };
}

/**
 * Applies a single manual Liquify brush step onto `liquifyGrid` in source image UV space.
 */
export function applyLiquifyBrushStep(
  liquifyGrid: Float32Array,
  mode: LiquifyMode,
  srcX: number,
  srcY: number,
  deltaSrcX: number,
  deltaSrcY: number,
  radiusNorm: number,
  strengthNorm: number, // 0 .. 1
  imgWidth: number,
  imgHeight: number
): void {
  const aspect = imgWidth / Math.max(1, imgHeight);
  const radiusAspect = radiusNorm;

  if (mode === 'push') {
    addLocalPushWarp(
      liquifyGrid,
      srcX,
      srcY,
      deltaSrcX * (0.45 + strengthNorm * 0.65),
      deltaSrcY * (0.45 + strengthNorm * 0.65),
      radiusAspect,
      aspect
    );
    return;
  }

  if (mode === 'bloat') {
    addRadialScaleWarp(
      liquifyGrid,
      srcX,
      srcY,
      0.035 * strengthNorm,
      radiusAspect,
      aspect
    );
    return;
  }

  if (mode === 'pucker') {
    addRadialScaleWarp(
      liquifyGrid,
      srcX,
      srcY,
      -0.035 * strengthNorm,
      radiusAspect,
      aspect
    );
    return;
  }

  if (mode === 'restore') {
    const rSq = radiusAspect * radiusAspect;
    const rxUV = radiusAspect / Math.max(0.25, aspect);
    const ryUV = radiusAspect;
    const gxMin = Math.max(0, Math.floor((srcX - rxUV) * (LIQUIFY_GRID_SIZE - 1)));
    const gxMax = Math.min(
      LIQUIFY_GRID_SIZE - 1,
      Math.ceil((srcX + rxUV) * (LIQUIFY_GRID_SIZE - 1))
    );
    const gyMin = Math.max(0, Math.floor((srcY - ryUV) * (LIQUIFY_GRID_SIZE - 1)));
    const gyMax = Math.min(
      LIQUIFY_GRID_SIZE - 1,
      Math.ceil((srcY + ryUV) * (LIQUIFY_GRID_SIZE - 1))
    );

    for (let gy = gyMin; gy <= gyMax; gy++) {
      const v = gy / (LIQUIFY_GRID_SIZE - 1);
      const dy = v - srcY;
      for (let gx = gxMin; gx <= gxMax; gx++) {
        const u = gx / (LIQUIFY_GRID_SIZE - 1);
        const dxAspect = (u - srcX) * aspect;
        const distSq = dxAspect * dxAspect + dy * dy;
        if (distSq >= rSq) continue;
        const falloff = 1 - distSq / rSq;
        const decay = 1 - falloff * falloff * (0.18 + 0.35 * strengthNorm);
        const idx = (gy * LIQUIFY_GRID_SIZE + gx) * 2;
        liquifyGrid[idx] *= decay;
        liquifyGrid[idx + 1] *= decay;
      }
    }
  }
}
