export type MainTabId =
  | 'crop'
  | 'adjust'
  | 'hsl'
  | 'filter'
  | 'beauty'
  | 'sculpt'
  | 'reshape'
  | 'liquify'
  | 'heal'
  | 'aiCutout'
  | 'aiErase'
  | 'aiEnhance'
  | 'brush'
  | 'text'
  | 'sticker'
  | 'frame';

export type AppScreenMode = 'home' | 'editor' | 'collage';

export type HSLChannelKey =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'aqua'
  | 'blue'
  | 'purple'
  | 'magenta';

export interface HSLChannelValues {
  hue: number; // -100 .. 100
  saturation: number; // -100 .. 100
  luminance: number; // -100 .. 100
}

export interface ColorParams {
  exposure: number; // -100 .. 100
  brightness: number; // -100 .. 100
  contrast: number; // -100 .. 100
  highlights: number; // -100 .. 100
  shadows: number; // -100 .. 100
  whites: number; // -100 .. 100
  blacks: number; // -100 .. 100
  temperature: number; // -100 .. 100
  tint: number; // -100 .. 100
  saturation: number; // -100 .. 100
  vibrance: number; // -100 .. 100
  clarity: number; // -100 .. 100
  sharpen: number; // 0 .. 100
  vignette: number; // -100 .. 100
  grain: number; // 0 .. 100
  fade: number; // 0 .. 100
  hsl: Record<HSLChannelKey, HSLChannelValues>;
}

export interface FilterState {
  filterId: string;
  intensity: number; // 0 .. 100
}

export type AspectRatioPreset =
  | 'free'
  | 'original'
  | '1:1'
  | '3:4'
  | '4:3'
  | '9:16'
  | '16:9'
  | '2:3';

export interface CropRect {
  x: number; // 0 .. 1
  y: number; // 0 .. 1
  w: number; // 0 .. 1
  h: number; // 0 .. 1
}

export interface TransformParams {
  rotate90: number; // 0 | 90 | 180 | 270
  fineAngle: number; // -45 .. 45
  flipX: boolean;
  flipY: boolean;
  perspectiveX: number; // -35 .. 35
  perspectiveY: number; // -35 .. 35
  crop: CropRect;
  aspectRatio: AspectRatioPreset;
}

export interface BeautySkinParams {
  smooth: number; // 0 .. 100 智能磨皮
  whiten: number; // 0 .. 100 冷白皮美白
  ruddy: number; // 0 .. 100 红润气色
  brightenEyes: number; // 0 .. 100 亮眼有神
  whitenTeeth: number; // 0 .. 100 美牙亮白
  darkCircles: number; // 0 .. 100 淡化黑眼圈
  contour: number; // 0 .. 100 立体五官
}

export interface FaceReshapeParams {
  slimFace: number; // 0 .. 100 瘦脸
  vFace: number; // 0 .. 100 V脸/小脸
  cheekbone: number; // 0 .. 100 收颧骨
  chinLength: number; // -50 .. 50 下巴长短
  forehead: number; // -50 .. 50 发际线/额头
  bigEyes: number; // 0 .. 100 大眼
  eyeDistance: number; // -50 .. 50 眼距
  eyeTilt: number; // -50 .. 50 眼角上下
  slimNose: number; // 0 .. 100 瘦鼻翼
  noseTip: number; // -50 .. 50 鼻尖长短
  mouthSize: number; // -50 .. 50 嘴型大小
  smile: number; // 0 .. 100 微笑唇
}

export interface FaceLandmarkPoint {
  x: number; // 0 .. 1 in source image
  y: number; // 0 .. 1 in source image
  z?: number;
}

export type LiquifyMode = 'push' | 'bloat' | 'pucker' | 'restore';

export type SculptHandleId =
  | 'forehead'
  | 'browL'
  | 'browR'
  | 'eyeL'
  | 'eyeR'
  | 'eyeTailL'
  | 'eyeTailR'
  | 'cheekboneL'
  | 'cheekboneR'
  | 'cheekL'
  | 'cheekR'
  | 'jawL'
  | 'jawR'
  | 'chin'
  | 'noseWingL'
  | 'noseWingR'
  | 'noseTip'
  | 'mouthL'
  | 'mouthR';

export type SculptSubMode =
  | 'drag'
  | 'calibrate'
  | 'freePush'
  | 'freeze'
  | 'unfreeze';

export interface SculptHandleNode {
  id: SculptHandleId;
  label: string;
  baseX: number; // 0 .. 1 in source image UV
  baseY: number; // 0 .. 1 in source image UV
  offsetX: number; // user-dragged displacement in source image UV
  offsetY: number;
  radiusScale: number; // relative to faceWidth
}

export interface ManualFaceRig {
  influenceScale: number; // 0.5 .. 1.8
  handles: Record<SculptHandleId, SculptHandleNode>;
}

export interface HealingSpot {
  id: string;
  x: number; // 0 .. 1 in source image
  y: number; // 0 .. 1 in source image
  radius: number; // normalized relative to min(width,height), e.g. 0.018
  srcX: number;
  srcY: number;
}

export type BrushKind =
  | 'solid'
  | 'neon'
  | 'dashed'
  | 'highlighter'
  | 'mosaic'
  | 'blur'
  | 'eraser';

export interface BrushStroke {
  id: string;
  kind: BrushKind;
  color: string;
  size: number; // normalized 0.005 .. 0.08
  opacity: number; // 0.1 .. 1
  points: Array<{ x: number; y: number }>; // normalized 0..1 in output space
}

export interface TextOverlayItem {
  id: string;
  type: 'text';
  text: string;
  x: number; // 0 .. 1 center
  y: number; // 0 .. 1 center
  scale: number;
  rotation: number; // degrees
  fontFamily: string;
  color: string;
  strokeColor: string;
  strokeWidth: number;
  bgColor: string;
  shadow: boolean;
  bold: boolean;
  italic: boolean;
  opacity: number;
}

export interface StickerOverlayItem {
  id: string;
  type: 'sticker';
  content: string; // emoji, SVG data URL, or imported image data URL
  isImage?: boolean;
  label: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flipX: boolean;
  opacity: number;
}

export type OverlayItem = TextOverlayItem | StickerOverlayItem;

export type FrameStyleId =
  | 'none'
  | 'minimalWhite'
  | 'minimalBlack'
  | 'polaroid'
  | 'filmStrip'
  | 'magazine'
  | 'cameraExif'
  | 'roundedCard';

export type WatermarkStyleId =
  | 'none'
  | 'filmDate'
  | 'signatureCorner'
  | 'diaryStamp'
  | 'tiledGuard';

export interface FrameAndWatermarkParams {
  frameId: FrameStyleId;
  frameThickness: number; // 0 .. 100
  frameColor: string;
  captionText: string;
  watermarkId: WatermarkStyleId;
  watermarkText: string;
  watermarkOpacity: number; // 10 .. 100
}

export type CutoutBgMode =
  | 'transparent'
  | 'solid'
  | 'gradient'
  | 'blur'
  | 'bwBg'
  | 'image';

export type CutoutToolMode =
  | 'autoPortrait'
  | 'magicTap'
  | 'keepBrush'
  | 'eraseBrush';

export interface AICutoutParams {
  enabled: boolean;
  maskWidth: number;
  maskHeight: number;
  /** 8-bit foreground confidence mask (0 = background, 255 = subject) */
  alphaMask: Uint8Array | null;
  bgMode: CutoutBgMode;
  bgColor: string;
  bgGradient: [string, string];
  bgImageDataUrl: string | null;
  bgBlur: number; // 0 .. 100
  edgeFeather: number; // 0 .. 100
  strokeWidth: number; // 0 .. 100 (OOTD sticker outline)
  strokeColor: string;
}

export interface AIEnhanceParams {
  denoise: number; // 0 .. 100 智能降噪去伪影
  hdDetail: number; // 0 .. 100 超清细节锐化
  dehaze: number; // 0 .. 100 暗通道去雾通透
  deyellow: number; // 0 .. 100 老照片去泛黄校色
  hdrLift: number; // 0 .. 100 暗部动态修复
  colorize: number; // 0 .. 100 黑白老照片智能上色
  faceHd: number; // 0 .. 100 面部眉眼超清精修
}

export interface EditorState {
  /** Non-destructive base image replacement after AI Eraser or 2x Super-Resolution */
  editedBaseDataUrl: string | null;
  color: ColorParams;
  filter: FilterState;
  transform: TransformParams;
  beauty: BeautySkinParams;
  reshape: FaceReshapeParams;
  healingSpots: HealingSpot[];
  cutout: AICutoutParams;
  aiEnhance: AIEnhanceParams;
  brushStrokes: BrushStroke[];
  overlays: OverlayItem[];
  frameWatermark: FrameAndWatermarkParams;
  /** 96x96 * 2 UV displacement field for manual liquify */
  liquifyGrid: Float32Array;
  /** 19-point interactive manual face sculpting rig */
  manualFaceRig: ManualFaceRig | null;
  /** 96x96 freeze protection mask (0 = movable, 255 = frozen) */
  freezeMask: Uint8Array;
}

export interface FilterPresetDefinition {
  id: string;
  name: string;
  category: '原生' | '人像' | '日系' | '胶片' | '复古' | '黑白';
  badgeColor: string;
  adjustments: Partial<Omit<ColorParams, 'hsl'>> & {
    hsl?: Partial<Record<HSLChannelKey, Partial<HSLChannelValues>>>;
    rgbCurveLift?: [number, number, number];
    rgbCurveGamma?: [number, number, number];
    rgbCurveGain?: [number, number, number];
  };
}
