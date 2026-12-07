import React, { useRef, useState } from 'react';
import {
  FlipHorizontal,
  FlipVertical,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react';
import {
  createDefaultColorParams,
  createDefaultHSL,
  FILTER_PRESETS,
  FONT_OPTIONS,
  HSL_CHANNELS,
  LIQUIFY_GRID_SIZE,
  STICKER_PACKS
} from '../constants/presets';
import {
  AspectRatioPreset,
  BrushKind,
  CutoutBgMode,
  EditorState,
  FrameStyleId,
  HSLChannelKey,
  LiquifyMode,
  MainTabId,
  OverlayItem,
  SculptHandleId,
  SculptSubMode,
  StickerOverlayItem,
  TextOverlayItem,
  WatermarkStyleId
} from '../types/editor';

interface SliderItemProps {
  label: string;
  value: number;
  min: number;
  max: number;
  defaultValue?: number;
  onChange: (val: number) => void;
  onCommit: () => void;
}

const StudioSlider: React.FC<SliderItemProps> = ({
  label,
  value,
  min,
  max,
  defaultValue = 0,
  onChange,
  onCommit
}) => {
  const isModified = value !== defaultValue;
  return (
    <div className="slider-row">
      <button
        type="button"
        className={`slider-label-btn ${isModified ? 'modified' : ''}`}
        title="点击重置该项"
        onClick={() => {
          if (value !== defaultValue) {
            onChange(defaultValue);
            onCommit();
          }
        }}
      >
        {label}
      </button>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={Math.round(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onTouchEnd={onCommit}
      />
      <span className={`slider-val ${isModified ? 'modified' : ''}`}>
        {value > 0 && min < 0 ? `+${Math.round(value)}` : Math.round(value)}
      </span>
    </div>
  );
};

interface BottomToolPanelsProps {
  activeTab: MainTabId;
  state: EditorState;
  updateStateLive: (updater: (prev: EditorState) => EditorState) => void;
  commitStateChange: (updater?: (prev: EditorState) => EditorState) => void;
  applyAspectRatio: (ratio: AspectRatioPreset) => void;
  faceCount: number;
  faceLoading: boolean;
  showLandmarks: boolean;
  setShowLandmarks: (v: boolean) => void;
  // Manual Face Sculpting (捏脸) settings
  sculptSubMode: SculptSubMode;
  setSculptSubMode: (m: SculptSubMode) => void;
  sculptSymmetry: boolean;
  setSculptSymmetry: (v: boolean) => void;
  showSculptOverlay: boolean;
  setShowSculptOverlay: (v: boolean) => void;
  selectedSculptHandle: SculptHandleId | null;
  onResetManualRigToFace: () => void;
  onScaleManualRig: (factor: number) => void;
  onResetSelectedHandle: () => void;
  freezeBrushRadius: number;
  setFreezeBrushRadius: (r: number) => void;
  // Liquify settings
  liquifyMode: LiquifyMode;
  setLiquifyMode: (m: LiquifyMode) => void;
  liquifyRadius: number;
  setLiquifyRadius: (r: number) => void;
  liquifyStrength: number;
  setLiquifyStrength: (s: number) => void;
  // Heal settings
  healRadius: number;
  setHealRadius: (r: number) => void;
  // Phase 3 AI Cutout settings
  cutoutInteractMode: 'magicAdd' | 'magicSub' | 'keepBrush' | 'eraseBrush';
  setCutoutInteractMode: (m: 'magicAdd' | 'magicSub' | 'keepBrush' | 'eraseBrush') => void;
  cutoutBrushSize: number;
  setCutoutBrushSize: (s: number) => void;
  aiBusyText: string;
  onRunAutoCutout: () => void;
  onConvertCutoutToSticker: () => void;
  // Phase 3 AI Eraser settings
  eraseMode: 'brush' | 'lasso';
  setEraseMode: (m: 'brush' | 'lasso') => void;
  eraseBrushSize: number;
  setEraseBrushSize: (s: number) => void;
  autoApplyErase: boolean;
  setAutoApplyErase: (v: boolean) => void;
  pendingEraseCount: number;
  onExecutePendingErase: () => void;
  onClearPendingErase: () => void;
  // Phase 3 AI Enhance & Split Compare
  currentBaseResolution: { w: number; h: number };
  onRun2xSuperRes: () => void;
  splitCompareEnabled: boolean;
  setSplitCompareEnabled: (v: boolean) => void;
  // Brush settings
  brushKind: BrushKind;
  setBrushKind: (k: BrushKind) => void;
  brushColor: string;
  setBrushColor: (c: string) => void;
  brushSize: number;
  setBrushSize: (s: number) => void;
  brushOpacity: number;
  setBrushOpacity: (o: number) => void;
  // Selected overlay
  selectedOverlayId: string | null;
  setSelectedOverlayId: (id: string | null) => void;
}

const COLOR_SWATCHES = [
  '#ffffff',
  '#111827',
  '#ff4d4f',
  '#ff5e9c',
  '#ff8c38',
  '#fadb14',
  '#52c41a',
  '#13c2c2',
  '#38bdf8',
  '#722ed1'
];

const TEXT_BG_SWATCHES = [
  { label: '无底色', value: 'transparent' },
  { label: '半透黑', value: 'rgba(15, 23, 42, 0.72)' },
  { label: '半透白', value: 'rgba(255, 255, 255, 0.85)' },
  { label: '蜜桃粉', value: 'rgba(255, 94, 156, 0.86)' },
  { label: '复古黄', value: 'rgba(250, 204, 21, 0.88)' }
];

export const BottomToolPanels: React.FC<BottomToolPanelsProps> = ({
  activeTab,
  state,
  updateStateLive,
  commitStateChange,
  applyAspectRatio,
  faceCount,
  faceLoading,
  showLandmarks,
  setShowLandmarks,
  sculptSubMode,
  setSculptSubMode,
  sculptSymmetry,
  setSculptSymmetry,
  showSculptOverlay,
  setShowSculptOverlay,
  selectedSculptHandle,
  onResetManualRigToFace,
  onScaleManualRig,
  onResetSelectedHandle,
  freezeBrushRadius,
  setFreezeBrushRadius,
  liquifyMode,
  setLiquifyMode,
  liquifyRadius,
  setLiquifyRadius,
  liquifyStrength,
  setLiquifyStrength,
  healRadius,
  setHealRadius,
  cutoutInteractMode,
  setCutoutInteractMode,
  cutoutBrushSize,
  setCutoutBrushSize,
  aiBusyText,
  onRunAutoCutout,
  onConvertCutoutToSticker,
  eraseMode,
  setEraseMode,
  eraseBrushSize,
  setEraseBrushSize,
  autoApplyErase,
  setAutoApplyErase,
  pendingEraseCount,
  onExecutePendingErase,
  onClearPendingErase,
  currentBaseResolution,
  onRun2xSuperRes,
  splitCompareEnabled,
  setSplitCompareEnabled,
  brushKind,
  setBrushKind,
  brushColor,
  setBrushColor,
  brushSize,
  setBrushSize,
  brushOpacity,
  setBrushOpacity,
  selectedOverlayId,
  setSelectedOverlayId
}) => {
  const [hslChannel, setHslChannel] = useState<HSLChannelKey>('orange');
  const [filterCat, setFilterCat] = useState<string>('全部');
  const [stickerPackIdx, setStickerPackIdx] = useState<number>(0);
  const customStickerInputRef = useRef<HTMLInputElement | null>(null);
  const customCutoutBgInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOverlay: OverlayItem | undefined = state.overlays.find(
    (o) => o.id === selectedOverlayId
  );

  // 1. CROP & TRANSFORM
  if (activeTab === 'crop') {
    const ratios: Array<{ id: AspectRatioPreset; label: string }> = [
      { id: 'free', label: '自由' },
      { id: 'original', label: '原比例' },
      { id: '1:1', label: '1:1' },
      { id: '3:4', label: '3:4' },
      { id: '4:3', label: '4:3' },
      { id: '9:16', label: '9:16' },
      { id: '16:9', label: '16:9' },
      { id: '2:3', label: '2:3' }
    ];

    return (
      <div className="panel-scroll">
        <div className="chip-scroll-row">
          {ratios.map((r) => (
            <button
              key={r.id}
              className={`mini-chip ${state.transform.aspectRatio === r.id ? 'active' : ''}`}
              onClick={() => applyAspectRatio(r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="chip-scroll-row" style={{ marginTop: 8, marginBottom: 8 }}>
          <button
            className="mini-chip"
            onClick={() =>
              commitStateChange((prev) => ({
                ...prev,
                transform: {
                  ...prev.transform,
                  rotate90: (prev.transform.rotate90 + 270) % 360
                }
              }))
            }
          >
            <RotateCcw size={14} /> 左旋90°
          </button>
          <button
            className="mini-chip"
            onClick={() =>
              commitStateChange((prev) => ({
                ...prev,
                transform: {
                  ...prev.transform,
                  rotate90: (prev.transform.rotate90 + 90) % 360
                }
              }))
            }
          >
            <RotateCw size={14} /> 右旋90°
          </button>
          <button
            className={`mini-chip ${state.transform.flipX ? 'active' : ''}`}
            onClick={() =>
              commitStateChange((prev) => ({
                ...prev,
                transform: { ...prev.transform, flipX: !prev.transform.flipX }
              }))
            }
          >
            <FlipHorizontal size={14} /> 水平镜像
          </button>
          <button
            className={`mini-chip ${state.transform.flipY ? 'active' : ''}`}
            onClick={() =>
              commitStateChange((prev) => ({
                ...prev,
                transform: { ...prev.transform, flipY: !prev.transform.flipY }
              }))
            }
          >
            <FlipVertical size={14} /> 垂直翻转
          </button>
          <button
            className="mini-chip danger"
            onClick={() =>
              commitStateChange((prev) => ({
                ...prev,
                transform: {
                  rotate90: 0,
                  fineAngle: 0,
                  flipX: false,
                  flipY: false,
                  perspectiveX: 0,
                  perspectiveY: 0,
                  crop: { x: 0, y: 0, w: 1, h: 1 },
                  aspectRatio: 'free'
                }
              }))
            }
          >
            重置构图
          </button>
        </div>

        <StudioSlider
          label="角度校正"
          value={state.transform.fineAngle}
          min={-45}
          max={45}
          onChange={(v) =>
            updateStateLive((p) => ({
              ...p,
              transform: { ...p.transform, fineAngle: v }
            }))
          }
          onCommit={() => commitStateChange()}
        />
        <StudioSlider
          label="水平畸变"
          value={state.transform.perspectiveX}
          min={-35}
          max={35}
          onChange={(v) =>
            updateStateLive((p) => ({
              ...p,
              transform: { ...p.transform, perspectiveX: v }
            }))
          }
          onCommit={() => commitStateChange()}
        />
        <StudioSlider
          label="垂直畸变"
          value={state.transform.perspectiveY}
          min={-35}
          max={35}
          onChange={(v) =>
            updateStateLive((p) => ({
              ...p,
              transform: { ...p.transform, perspectiveY: v }
            }))
          }
          onCommit={() => commitStateChange()}
        />
      </div>
    );
  }

  // 2. COLOR ADJUST
  if (activeTab === 'adjust') {
    const c = state.color;
    const setColorField = (key: keyof Omit<typeof c, 'hsl'>, val: number) => {
      updateStateLive((prev) => ({
        ...prev,
        color: { ...prev.color, [key]: val }
      }));
    };

    return (
      <div className="panel-scroll">
        <div className="panel-header-inline">
          <span className="panel-hint">点击左侧参数名可单独归零</span>
          <button
            className="mini-chip danger"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                color: { ...createDefaultColorParams(), hsl: p.color.hsl }
              }))
            }
          >
            重置调色
          </button>
        </div>
        <StudioSlider label="曝光" value={c.exposure} min={-100} max={100} onChange={(v) => setColorField('exposure', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="亮度" value={c.brightness} min={-100} max={100} onChange={(v) => setColorField('brightness', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="对比度" value={c.contrast} min={-100} max={100} onChange={(v) => setColorField('contrast', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="高光" value={c.highlights} min={-100} max={100} onChange={(v) => setColorField('highlights', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="阴影" value={c.shadows} min={-100} max={100} onChange={(v) => setColorField('shadows', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="白色色阶" value={c.whites} min={-100} max={100} onChange={(v) => setColorField('whites', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="黑色色阶" value={c.blacks} min={-100} max={100} onChange={(v) => setColorField('blacks', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="色温" value={c.temperature} min={-100} max={100} onChange={(v) => setColorField('temperature', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="色调" value={c.tint} min={-100} max={100} onChange={(v) => setColorField('tint', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="自然饱和" value={c.vibrance} min={-100} max={100} onChange={(v) => setColorField('vibrance', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="饱和度" value={c.saturation} min={-100} max={100} onChange={(v) => setColorField('saturation', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="清晰度" value={c.clarity} min={-100} max={100} onChange={(v) => setColorField('clarity', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="锐化" value={c.sharpen} min={0} max={100} onChange={(v) => setColorField('sharpen', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="胶片褪色" value={c.fade} min={0} max={100} onChange={(v) => setColorField('fade', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="暗角" value={c.vignette} min={-100} max={100} onChange={(v) => setColorField('vignette', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="胶片颗粒" value={c.grain} min={0} max={100} onChange={(v) => setColorField('grain', v)} onCommit={() => commitStateChange()} />
      </div>
    );
  }

  // 3. 8-CHANNEL HSL
  if (activeTab === 'hsl') {
    const chVal = state.color.hsl[hslChannel];
    const updateHsl = (field: 'hue' | 'saturation' | 'luminance', val: number) => {
      updateStateLive((prev) => ({
        ...prev,
        color: {
          ...prev.color,
          hsl: {
            ...prev.color.hsl,
            [hslChannel]: {
              ...prev.color.hsl[hslChannel],
              [field]: val
            }
          }
        }
      }));
    };

    return (
      <div className="panel-scroll">
        <div className="hsl-swatch-bar">
          {HSL_CHANNELS.map((ch) => {
            const v = state.color.hsl[ch.key];
            const edited = v.hue !== 0 || v.saturation !== 0 || v.luminance !== 0;
            return (
              <button
                key={ch.key}
                className={`hsl-pill ${hslChannel === ch.key ? 'active' : ''}`}
                onClick={() => setHslChannel(ch.key)}
              >
                <span
                  className="hsl-dot"
                  style={{ background: ch.swatch }}
                />
                <span>{ch.label}</span>
                {edited && <span className="edited-dot" />}
              </button>
            );
          })}
        </div>

        {hslChannel === 'orange' && (
          <div className="panel-hint" style={{ marginBottom: 6 }}>
            橙色主要掌管人像肤色：适当降低饱和、提高明度可调出通透冷白肌
          </div>
        )}

        <StudioSlider label="色相" value={chVal.hue} min={-100} max={100} onChange={(v) => updateHsl('hue', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="饱和度" value={chVal.saturation} min={-100} max={100} onChange={(v) => updateHsl('saturation', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="明度" value={chVal.luminance} min={-100} max={100} onChange={(v) => updateHsl('luminance', v)} onCommit={() => commitStateChange()} />

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
          <button
            className="mini-chip"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                color: {
                  ...p.color,
                  hsl: {
                    ...p.color.hsl,
                    [hslChannel]: { hue: 0, saturation: 0, luminance: 0 }
                  }
                }
              }))
            }
          >
            重置当前色
          </button>
          <button
            className="mini-chip danger"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                color: { ...p.color, hsl: createDefaultHSL() }
              }))
            }
          >
            重置全部HSL
          </button>
        </div>
      </div>
    );
  }

  // 4. FILTERS
  if (activeTab === 'filter') {
    const categories = ['全部', '人像', '日系', '胶片', '复古', '黑白'];
    const list =
      filterCat === '全部'
        ? FILTER_PRESETS
        : FILTER_PRESETS.filter((f) => f.id === 'none' || f.category === filterCat);

    return (
      <div className="panel-scroll">
        <div className="chip-scroll-row" style={{ marginBottom: 10 }}>
          {categories.map((cat) => (
            <button
              key={cat}
              className={`mini-chip ${filterCat === cat ? 'active' : ''}`}
              onClick={() => setFilterCat(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="filter-cards-row">
          {list.map((preset) => {
            const active = state.filter.filterId === preset.id;
            return (
              <button
                key={preset.id}
                className={`filter-card ${active ? 'active' : ''}`}
                onClick={() =>
                  commitStateChange((p) => ({
                    ...p,
                    filter: {
                      filterId: preset.id,
                      intensity: p.filter.filterId === 'none' ? 80 : p.filter.intensity
                    }
                  }))
                }
              >
                <div
                  className="filter-swatch"
                  style={{
                    background: `linear-gradient(135deg, ${preset.badgeColor}, #1e1b2e)`
                  }}
                >
                  <span>{preset.category}</span>
                </div>
                <div className="filter-name">{preset.name}</div>
              </button>
            );
          })}
        </div>

        {state.filter.filterId !== 'none' && (
          <div style={{ marginTop: 10 }}>
            <StudioSlider
              label="滤镜程度"
              value={state.filter.intensity}
              min={0}
              max={100}
              defaultValue={80}
              onChange={(v) =>
                updateStateLive((p) => ({
                  ...p,
                  filter: { ...p.filter, intensity: v }
                }))
              }
              onCommit={() => commitStateChange()}
            />
          </div>
        )}
      </div>
    );
  }

  // 5. BEAUTY SKIN
  if (activeTab === 'beauty') {
    const b = state.beauty;
    const setBeautyField = (key: keyof typeof b, val: number) => {
      updateStateLive((p) => ({
        ...p,
        beauty: { ...p.beauty, [key]: val }
      }));
    };

    return (
      <div className="panel-scroll">
        <div className="chip-scroll-row" style={{ marginBottom: 10 }}>
          <button
            className="mini-chip active"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                beauty: {
                  smooth: 45,
                  whiten: 35,
                  ruddy: 18,
                  brightenEyes: 35,
                  whitenTeeth: 30,
                  darkCircles: 35,
                  contour: 20
                }
              }))
            }
          >
            <Sparkles size={13} /> 一键自然美颜
          </button>
          <button
            className="mini-chip"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                beauty: {
                  smooth: 62,
                  whiten: 68,
                  ruddy: 12,
                  brightenEyes: 45,
                  whitenTeeth: 45,
                  darkCircles: 55,
                  contour: 28
                }
              }))
            }
          >
            冷白水光肌
          </button>
          <button
            className="mini-chip danger"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                beauty: {
                  smooth: 0,
                  whiten: 0,
                  ruddy: 0,
                  brightenEyes: 0,
                  whitenTeeth: 0,
                  darkCircles: 0,
                  contour: 0
                }
              }))
            }
          >
            全部归零
          </button>
        </div>

        <StudioSlider label="智能磨皮" value={b.smooth} min={0} max={100} onChange={(v) => setBeautyField('smooth', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="冷白美白" value={b.whiten} min={0} max={100} onChange={(v) => setBeautyField('whiten', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="红润气色" value={b.ruddy} min={0} max={100} onChange={(v) => setBeautyField('ruddy', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="亮眼有神" value={b.brightenEyes} min={0} max={100} onChange={(v) => setBeautyField('brightenEyes', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="去黑眼圈" value={b.darkCircles} min={0} max={100} onChange={(v) => setBeautyField('darkCircles', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="美牙亮白" value={b.whitenTeeth} min={0} max={100} onChange={(v) => setBeautyField('whitenTeeth', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="立体五官" value={b.contour} min={0} max={100} onChange={(v) => setBeautyField('contour', v)} onCommit={() => commitStateChange()} />
      </div>
    );
  }

  // 5.5 MANUAL FACE SCULPTING (手动捏脸)
  if (activeTab === 'sculpt') {
    const rig = state.manualFaceRig;
    const subModes: Array<{ id: SculptSubMode; label: string }> = [
      { id: 'drag', label: '控制点捏脸' },
      { id: 'freePush', label: '自由推脸' },
      { id: 'calibrate', label: '校准五官点位' },
      { id: 'freeze', label: '冻结保护笔' },
      { id: 'unfreeze', label: '解冻橡皮' }
    ];

    const activeNode =
      rig && selectedSculptHandle ? rig.handles[selectedSculptHandle] : null;
    const activeNodeModified =
      activeNode &&
      (Math.abs(activeNode.offsetX) > 1e-4 || Math.abs(activeNode.offsetY) > 1e-4);

    const hasFreeze = state.freezeMask.some((v) => v > 0);

    return (
      <div className="panel-scroll">
        <div className="chip-scroll-row" style={{ marginBottom: 8 }}>
          {subModes.map((m) => (
            <button
              key={m.id}
              className={`mini-chip ${sculptSubMode === m.id ? 'active' : ''}`}
              onClick={() => setSculptSubMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        {sculptSubMode === 'drag' && (
          <>
            <div className="panel-hint" style={{ marginBottom: 8 }}>
              直接按住脸上的 19 个五官轮廓控制点向任意方向拖动捏脸；关闭「左右对称」可单独调整大小脸、高低眉、大小眼或歪嘴角
            </div>
            <div className="chip-scroll-row" style={{ marginBottom: 8 }}>
              <button
                className={`mini-chip ${sculptSymmetry ? 'active' : ''}`}
                onClick={() => setSculptSymmetry(!sculptSymmetry)}
              >
                {sculptSymmetry ? '左右对称: 开' : '单侧独立微调: 开'}
              </button>
              <button
                className={`mini-chip ${showSculptOverlay ? 'active' : ''}`}
                onClick={() => setShowSculptOverlay(!showSculptOverlay)}
              >
                {showSculptOverlay ? '显示控制点' : '隐藏控制点'}
              </button>
              {activeNode && activeNodeModified && (
                <button className="mini-chip" onClick={onResetSelectedHandle}>
                  复位「{activeNode.label}」
                </button>
              )}
              <button
                className="mini-chip danger"
                onClick={() =>
                  commitStateChange((p) => {
                    if (!p.manualFaceRig) return p;
                    const resetHandles = { ...p.manualFaceRig.handles };
                    (Object.keys(resetHandles) as SculptHandleId[]).forEach((k) => {
                      resetHandles[k] = {
                        ...resetHandles[k],
                        offsetX: 0,
                        offsetY: 0
                      };
                    });
                    return {
                      ...p,
                      manualFaceRig: {
                        ...p.manualFaceRig,
                        handles: resetHandles
                      }
                    };
                  })
                }
              >
                捏脸归零
              </button>
            </div>

            {rig && (
              <StudioSlider
                label="牵引范围"
                value={Math.round(rig.influenceScale * 100)}
                min={50}
                max={180}
                defaultValue={100}
                onChange={(v) =>
                  updateStateLive((p) =>
                    p.manualFaceRig
                      ? {
                          ...p,
                          manualFaceRig: {
                            ...p.manualFaceRig,
                            influenceScale: v / 100
                          }
                        }
                      : p
                  )
                }
                onCommit={() => commitStateChange()}
              />
            )}
          </>
        )}

        {sculptSubMode === 'calibrate' && (
          <>
            <div className="panel-hint" style={{ marginBottom: 8 }}>
              校准模式不会拉伸画面：按住中心十字准星可整体移动骨架，拖动蓝色锚点对齐侧脸/遮挡脸五官（校准后「五官」自动滑块也会同步生效）
            </div>
            <div className="chip-scroll-row">
              <button
                className="mini-chip"
                onClick={() => onScaleManualRig(1.1)}
              >
                骨架放大 +
              </button>
              <button
                className="mini-chip"
                onClick={() => onScaleManualRig(0.91)}
              >
                骨架缩小 -
              </button>
              <button
                className="mini-chip active"
                onClick={onResetManualRigToFace}
              >
                重新自动贴合人脸
              </button>
            </div>
          </>
        )}

        {sculptSubMode === 'freePush' && (
          <>
            <div className="panel-hint" style={{ marginBottom: 8 }}>
              无需点中固定控制点，直接在面部任意位置单指轻推即可自由塑形；双指可随时放大精修
            </div>
            <StudioSlider
              label="推脸笔径"
              value={Math.round(liquifyRadius * 1000)}
              min={25}
              max={200}
              defaultValue={85}
              onChange={(v) => setLiquifyRadius(v / 1000)}
              onCommit={() => {}}
            />
            <StudioSlider
              label="推脸力度"
              value={Math.round(liquifyStrength * 100)}
              min={10}
              max={100}
              defaultValue={55}
              onChange={(v) => setLiquifyStrength(v / 100)}
              onCommit={() => {}}
            />
          </>
        )}

        {(sculptSubMode === 'freeze' || sculptSubMode === 'unfreeze') && (
          <>
            <div className="panel-hint" style={{ marginBottom: 8 }}>
              涂抹红色冻结保护区（如背景门框、墙线、眼镜），捏脸或调五官时被保护区域将 100% 锁定不发生弯曲变形
            </div>
            <StudioSlider
              label="画笔大小"
              value={Math.round(freezeBrushRadius * 1000)}
              min={20}
              max={180}
              defaultValue={65}
              onChange={(v) => setFreezeBrushRadius(v / 1000)}
              onCommit={() => {}}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <button
                className="mini-chip danger"
                disabled={!hasFreeze}
                onClick={() =>
                  commitStateChange((p) => ({
                    ...p,
                    freezeMask: new Uint8Array(LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE)
                  }))
                }
              >
                清空全部冻结保护
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  // 6. AUTO FACIAL RESHAPE
  if (activeTab === 'reshape') {
    const r = state.reshape;
    const setReshapeField = (key: keyof typeof r, val: number) => {
      updateStateLive((p) => ({
        ...p,
        reshape: { ...p.reshape, [key]: val }
      }));
    };

    return (
      <div className="panel-scroll">
        <div className="panel-header-inline" style={{ marginBottom: 8 }}>
          <span className="face-status-badge">
            {faceLoading
              ? '正在本地识别人脸关键点...'
              : faceCount > 0
              ? `已识别 ${faceCount} 张人脸 (478点高精度网格)`
              : state.manualFaceRig
              ? '已联动「捏脸」手动骨架 · 五官滑块已生效'
              : '未检出正脸 · 可点「捏脸」手动定位五官'}
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            {faceCount > 0 && (
              <button
                className={`mini-chip ${showLandmarks ? 'active' : ''}`}
                onClick={() => setShowLandmarks(!showLandmarks)}
              >
                面部点位
              </button>
            )}
            <button
              className="mini-chip danger"
              onClick={() =>
                commitStateChange((p) => ({
                  ...p,
                  reshape: {
                    slimFace: 0,
                    vFace: 0,
                    cheekbone: 0,
                    chinLength: 0,
                    forehead: 0,
                    bigEyes: 0,
                    eyeDistance: 0,
                    eyeTilt: 0,
                    slimNose: 0,
                    noseTip: 0,
                    mouthSize: 0,
                    smile: 0
                  }
                }))
              }
            >
              重置五官
            </button>
          </div>
        </div>

        <StudioSlider label="自然瘦脸" value={r.slimFace} min={0} max={100} onChange={(v) => setReshapeField('slimFace', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="精致V脸" value={r.vFace} min={0} max={100} onChange={(v) => setReshapeField('vFace', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="收颧骨" value={r.cheekbone} min={0} max={100} onChange={(v) => setReshapeField('cheekbone', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="下巴长短" value={r.chinLength} min={-50} max={50} onChange={(v) => setReshapeField('chinLength', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="发际额头" value={r.forehead} min={-50} max={50} onChange={(v) => setReshapeField('forehead', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="大眼" value={r.bigEyes} min={0} max={100} onChange={(v) => setReshapeField('bigEyes', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="眼距调节" value={r.eyeDistance} min={-50} max={50} onChange={(v) => setReshapeField('eyeDistance', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="眼角走势" value={r.eyeTilt} min={-50} max={50} onChange={(v) => setReshapeField('eyeTilt', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="瘦鼻翼" value={r.slimNose} min={0} max={100} onChange={(v) => setReshapeField('slimNose', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="鼻尖长短" value={r.noseTip} min={-50} max={50} onChange={(v) => setReshapeField('noseTip', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="嘴型大小" value={r.mouthSize} min={-50} max={50} onChange={(v) => setReshapeField('mouthSize', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="微笑唇" value={r.smile} min={0} max={100} onChange={(v) => setReshapeField('smile', v)} onCommit={() => commitStateChange()} />
      </div>
    );
  }

  // 7. MANUAL LIQUIFY
  if (activeTab === 'liquify') {
    const modes: Array<{ id: LiquifyMode; label: string }> = [
      { id: 'push', label: '推拉瘦脸/塑形' },
      { id: 'pucker', label: '局部缩小' },
      { id: 'bloat', label: '局部放大' },
      { id: 'restore', label: '恢复橡皮' }
    ];

    return (
      <div className="panel-scroll">
        <div className="panel-hint" style={{ marginBottom: 8 }}>
          单指在照片上轻推即可自由瘦脸、收腰、调整轮廓；双指可随时缩放画布精修细节
        </div>
        <div className="chip-scroll-row" style={{ marginBottom: 10 }}>
          {modes.map((m) => (
            <button
              key={m.id}
              className={`mini-chip ${liquifyMode === m.id ? 'active' : ''}`}
              onClick={() => setLiquifyMode(m.id)}
            >
              {m.label}
            </button>
          ))}
          <button
            className="mini-chip danger"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                liquifyGrid: new Float32Array(LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE * 2)
              }))
            }
          >
            重置手动液化
          </button>
        </div>

        <StudioSlider
          label="笔触大小"
          value={Math.round(liquifyRadius * 1000)}
          min={25}
          max={220}
          defaultValue={85}
          onChange={(v) => setLiquifyRadius(v / 1000)}
          onCommit={() => {}}
        />
        <StudioSlider
          label="液化力度"
          value={Math.round(liquifyStrength * 100)}
          min={10}
          max={100}
          defaultValue={55}
          onChange={(v) => setLiquifyStrength(v / 100)}
          onCommit={() => {}}
        />
      </div>
    );
  }

  // 8. SPOT HEALING (祛痘祛斑)
  if (activeTab === 'heal') {
    return (
      <div className="panel-scroll">
        <div className="panel-hint" style={{ marginBottom: 10 }}>
          双指放大面部后，单指点击痘印、黑痣或小瑕疵，自动匹配周围干净肤质无痕消除（已修复 {state.healingSpots.length} 处）
        </div>
        <StudioSlider
          label="修复笔径"
          value={Math.round(healRadius * 1000)}
          min={6}
          max={55}
          defaultValue={18}
          onChange={(v) => setHealRadius(v / 1000)}
          onCommit={() => {}}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button
            className="mini-chip"
            disabled={!state.healingSpots.length}
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                healingSpots: p.healingSpots.slice(0, -1)
              }))
            }
          >
            撤销上一处
          </button>
          <button
            className="mini-chip danger"
            disabled={!state.healingSpots.length}
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                healingSpots: []
              }))
            }
          >
            清空全部祛斑
          </button>
        </div>
      </div>
    );
  }

  // 8.1 PHASE 3: AI SMART CUTOUT & BACKGROUND STUDIO (AI 智能抠图)
  if (activeTab === 'aiCutout') {
    const co = state.cutout;
    const hasMask = Boolean(co.alphaMask && co.enabled);

    const idSolidSwatches = [
      { label: '证件蓝', color: '#2b7de9' },
      { label: '证件白', color: '#ffffff' },
      { label: '证件红', color: '#d93025' },
      { label: '高级灰', color: '#cbd5e1' },
      { label: '樱花粉', color: '#fbcfe8' },
      { label: '奶油黄', color: '#fef08a' },
      { label: '暗夜黑', color: '#09090d' }
    ];

    const gradients: Array<{ label: string; pair: [string, string] }> = [
      { label: '蜜桃晚霞', pair: ['#ff9a9e', '#fecfef'] },
      { label: '赛博霓虹', pair: ['#6366f1', '#ec4899'] },
      { label: '海盐薄荷', pair: ['#38bdf8', '#a7f3d0'] },
      { label: '落日流金', pair: ['#f59e0b', '#ef4444'] },
      { label: '迷雾薰衣草', pair: ['#c084fc', '#e0e7ff'] }
    ];

    const bgModes: Array<{ id: CutoutBgMode; label: string }> = [
      { id: 'solid', label: '纯色/证件照' },
      { id: 'transparent', label: '透明底PNG' },
      { id: 'blur', label: '大光圈虚化' },
      { id: 'bwBg', label: '背景黑白抽色' },
      { id: 'gradient', label: '潮流渐变' },
      { id: 'image', label: '相册自定义图' }
    ];

    const handleUploadCutoutBg = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        commitStateChange((p) => ({
          ...p,
          cutout: {
            ...p.cutout,
            bgMode: 'image',
            bgImageDataUrl: reader.result as string
          }
        }));
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    };

    return (
      <div className="panel-scroll">
        <input
          ref={customCutoutBgInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleUploadCutoutBg}
        />

        <div className="chip-scroll-row" style={{ marginBottom: 8 }}>
          <button
            className="mini-chip active"
            disabled={Boolean(aiBusyText)}
            onClick={onRunAutoCutout}
          >
            <Sparkles size={13} />{' '}
            {aiBusyText ? aiBusyText : '一键AI智能抠图'}
          </button>
          <button
            className={`mini-chip ${cutoutInteractMode === 'magicAdd' ? 'active' : ''}`}
            onClick={() => setCutoutInteractMode('magicAdd')}
          >
            点选物体抠图(+)
          </button>
          <button
            className={`mini-chip ${cutoutInteractMode === 'magicSub' ? 'active' : ''}`}
            onClick={() => setCutoutInteractMode('magicSub')}
          >
            点选排除(-)
          </button>
          <button
            className={`mini-chip ${cutoutInteractMode === 'keepBrush' ? 'active' : ''}`}
            onClick={() => setCutoutInteractMode('keepBrush')}
          >
            手动保留笔
          </button>
          <button
            className={`mini-chip ${cutoutInteractMode === 'eraseBrush' ? 'active' : ''}`}
            onClick={() => setCutoutInteractMode('eraseBrush')}
          >
            手动擦除笔
          </button>
        </div>

        <div className="panel-hint" style={{ marginBottom: 8 }}>
          {cutoutInteractMode === 'magicAdd'
            ? '点选照片中任意人物、宠物、美食或物品，离线神经网络将自动识别并抠出该主体（可多次点选叠加）'
            : cutoutInteractMode === 'magicSub'
            ? '点击不需要的多余物体区域，AI 将自动将其从抠图主体中剔除'
            : '用手指涂抹微调发丝或边缘抠图范围'}
        </div>

        {(cutoutInteractMode === 'keepBrush' ||
          cutoutInteractMode === 'eraseBrush') && (
          <StudioSlider
            label="修补笔径"
            value={Math.round(cutoutBrushSize * 1000)}
            min={10}
            max={120}
            defaultValue={35}
            onChange={(v) => setCutoutBrushSize(v / 1000)}
            onCommit={() => {}}
          />
        )}

        {hasMask && (
          <>
            <div className="chip-scroll-row" style={{ margin: '6px 0 8px' }}>
              {bgModes.map((m) => (
                <button
                  key={m.id}
                  className={`mini-chip ${co.bgMode === m.id ? 'active' : ''}`}
                  onClick={() => {
                    if (m.id === 'image' && !co.bgImageDataUrl) {
                      customCutoutBgInputRef.current?.click();
                    } else {
                      commitStateChange((p) => ({
                        ...p,
                        cutout: { ...p.cutout, bgMode: m.id }
                      }));
                    }
                  }}
                >
                  {m.label}
                </button>
              ))}
              <button className="mini-chip" onClick={onConvertCutoutToSticker}>
                <Plus size={13} /> 存为分身贴纸
              </button>
              <button
                className="mini-chip danger"
                onClick={() =>
                  commitStateChange((p) => ({
                    ...p,
                    cutout: { ...p.cutout, enabled: false }
                  }))
                }
              >
                关闭抠图
              </button>
            </div>

            {co.bgMode === 'solid' && (
              <div className="chip-scroll-row" style={{ marginBottom: 8 }}>
                {idSolidSwatches.map((s) => (
                  <button
                    key={s.label}
                    className={`hsl-pill ${co.bgColor === s.color ? 'active' : ''}`}
                    onClick={() =>
                      commitStateChange((p) => ({
                        ...p,
                        cutout: { ...p.cutout, bgColor: s.color }
                      }))
                    }
                  >
                    <span
                      className="hsl-dot"
                      style={{
                        background: s.color,
                        border: '1px solid rgba(255,255,255,0.35)'
                      }}
                    />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            )}

            {co.bgMode === 'gradient' && (
              <div className="chip-scroll-row" style={{ marginBottom: 8 }}>
                {gradients.map((g) => (
                  <button
                    key={g.label}
                    className={`hsl-pill ${
                      co.bgGradient[0] === g.pair[0] ? 'active' : ''
                    }`}
                    onClick={() =>
                      commitStateChange((p) => ({
                        ...p,
                        cutout: { ...p.cutout, bgGradient: g.pair }
                      }))
                    }
                  >
                    <span
                      className="hsl-dot"
                      style={{
                        background: `linear-gradient(135deg, ${g.pair[0]}, ${g.pair[1]})`
                      }}
                    />
                    <span>{g.label}</span>
                  </button>
                ))}
              </div>
            )}

            {co.bgMode === 'image' && (
              <div style={{ marginBottom: 8 }}>
                <button
                  className="mini-chip active"
                  onClick={() => customCutoutBgInputRef.current?.click()}
                >
                  <Upload size={13} /> 更换相册背景图
                </button>
              </div>
            )}

            {(co.bgMode === 'blur' ||
              co.bgMode === 'bwBg' ||
              co.bgMode === 'image') && (
              <StudioSlider
                label="背景虚化"
                value={co.bgBlur}
                min={0}
                max={100}
                defaultValue={45}
                onChange={(v) =>
                  updateStateLive((p) => ({
                    ...p,
                    cutout: { ...p.cutout, bgBlur: v }
                  }))
                }
                onCommit={() => commitStateChange()}
              />
            )}

            <StudioSlider
              label="边缘羽化"
              value={co.edgeFeather}
              min={0}
              max={100}
              defaultValue={28}
              onChange={(v) =>
                updateStateLive((p) => ({
                  ...p,
                  cutout: { ...p.cutout, edgeFeather: v }
                }))
              }
              onCommit={() => commitStateChange()}
            />
            <StudioSlider
              label="手账描边"
              value={co.strokeWidth}
              min={0}
              max={100}
              defaultValue={0}
              onChange={(v) =>
                updateStateLive((p) => ({
                  ...p,
                  cutout: { ...p.cutout, strokeWidth: v }
                }))
              }
              onCommit={() => commitStateChange()}
            />

            {co.strokeWidth > 0 && (
              <div className="swatch-row" style={{ marginTop: 4 }}>
                <span style={{ fontSize: 11, color: '#9ca3af' }}>描边色</span>
                {['#ffffff', '#ff5e9c', '#fadb14', '#38bdf8', '#111827'].map(
                  (sw) => (
                    <button
                      key={sw}
                      className={`color-dot-btn ${
                        co.strokeColor === sw ? 'active' : ''
                      }`}
                      style={{ background: sw }}
                      onClick={() =>
                        commitStateChange((p) => ({
                          ...p,
                          cutout: { ...p.cutout, strokeColor: sw }
                        }))
                      }
                    />
                  )
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // 8.2 PHASE 3: AI MAGIC ERASER (智能消除笔)
  if (activeTab === 'aiErase') {
    return (
      <div className="panel-scroll">
        <div className="panel-hint" style={{ marginBottom: 8 }}>
          涂抹或圈选照片中的路人、杂物、电线、日期水印，端侧多尺度 PatchMatch 纹理合成引擎将自动采样背景纹理无痕填补
        </div>

        <div className="chip-scroll-row" style={{ marginBottom: 10 }}>
          <button
            className={`mini-chip ${eraseMode === 'brush' ? 'active' : ''}`}
            onClick={() => setEraseMode('brush')}
          >
            涂抹消除笔
          </button>
          <button
            className={`mini-chip ${eraseMode === 'lasso' ? 'active' : ''}`}
            onClick={() => setEraseMode('lasso')}
          >
            套索圈选消除
          </button>
          <button
            className={`mini-chip ${autoApplyErase ? 'active' : ''}`}
            onClick={() => setAutoApplyErase(!autoApplyErase)}
          >
            {autoApplyErase ? '松手即消: 开' : '多处选完再消'}
          </button>
        </div>

        {eraseMode === 'brush' && (
          <StudioSlider
            label="消除笔径"
            value={Math.round(eraseBrushSize * 1000)}
            min={10}
            max={110}
            defaultValue={34}
            onChange={(v) => setEraseBrushSize(v / 1000)}
            onCommit={() => {}}
          />
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          {!autoApplyErase && pendingEraseCount > 0 && (
            <button
              className="mini-chip active"
              disabled={Boolean(aiBusyText)}
              onClick={onExecutePendingErase}
            >
              <Sparkles size={13} />{' '}
              {aiBusyText || `立即消除选区 (${pendingEraseCount})`}
            </button>
          )}
          {pendingEraseCount > 0 && (
            <button className="mini-chip" onClick={onClearPendingErase}>
              清空红色选区
            </button>
          )}
          {state.editedBaseDataUrl && (
            <button
              className="mini-chip danger"
              onClick={() =>
                commitStateChange((p) => ({ ...p, editedBaseDataUrl: null }))
              }
            >
              还原至未消除原底图
            </button>
          )}
        </div>
      </div>
    );
  }

  // 8.3 PHASE 3: AI HD ENHANCE & OLD PHOTO RESTORATION (画质修复/老照片)
  if (activeTab === 'aiEnhance') {
    const ai = state.aiEnhance;
    const setAiField = (key: keyof typeof ai, val: number) => {
      updateStateLive((p) => ({
        ...p,
        aiEnhance: { ...p.aiEnhance, [key]: val }
      }));
    };

    return (
      <div className="panel-scroll">
        <div className="panel-header-inline" style={{ marginBottom: 8 }}>
          <span className="face-status-badge">
            当前分辨率: {currentBaseResolution.w} × {currentBaseResolution.h}
          </span>
          <button
            className={`mini-chip ${splitCompareEnabled ? 'active' : ''}`}
            onClick={() => setSplitCompareEnabled(!splitCompareEnabled)}
          >
            {splitCompareEnabled ? '关闭滑动分割线' : '左右分割对比'}
          </button>
        </div>

        <div className="chip-scroll-row" style={{ marginBottom: 10 }}>
          <button
            className="mini-chip active"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                aiEnhance: {
                  denoise: 30,
                  hdDetail: 56,
                  faceHd: 68,
                  dehaze: 18,
                  deyellow: 10,
                  hdrLift: 16,
                  colorize: 0
                }
              }))
            }
          >
            <Sparkles size={13} /> AI一键超清
          </button>
          <button
            className="mini-chip"
            disabled={Boolean(aiBusyText)}
            onClick={onRun2xSuperRes}
          >
            {aiBusyText || '2×超分放大像素'}
          </button>
          <button
            className="mini-chip"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                aiEnhance: {
                  denoise: 42,
                  hdDetail: 50,
                  faceHd: 58,
                  dehaze: 26,
                  deyellow: 75,
                  hdrLift: 18,
                  colorize: 0
                }
              }))
            }
          >
            老照片去黄焕新
          </button>
          <button
            className="mini-chip"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                aiEnhance: {
                  ...p.aiEnhance,
                  colorize: 84,
                  deyellow: 24,
                  hdDetail: 45,
                  faceHd: 52
                }
              }))
            }
          >
            黑白老照片上色
          </button>
          <button
            className="mini-chip"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                aiEnhance: {
                  ...p.aiEnhance,
                  dehaze: 72,
                  hdDetail: 38,
                  hdrLift: 20
                }
              }))
            }
          >
            一键除雾通透
          </button>
          <button
            className="mini-chip"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                aiEnhance: {
                  ...p.aiEnhance,
                  denoise: 68,
                  hdrLift: 62,
                  hdDetail: 32
                }
              }))
            }
          >
            夜景降噪提亮
          </button>
          <button
            className="mini-chip danger"
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                aiEnhance: {
                  denoise: 0,
                  hdDetail: 0,
                  dehaze: 0,
                  deyellow: 0,
                  hdrLift: 0,
                  colorize: 0,
                  faceHd: 0
                }
              }))
            }
          >
            全部归零
          </button>
        </div>

        <StudioSlider label="超清细节" value={ai.hdDetail} min={0} max={100} onChange={(v) => setAiField('hdDetail', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="眉眼精修" value={ai.faceHd} min={0} max={100} onChange={(v) => setAiField('faceHd', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="智能降噪" value={ai.denoise} min={0} max={100} onChange={(v) => setAiField('denoise', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="光学去雾" value={ai.dehaze} min={0} max={100} onChange={(v) => setAiField('dehaze', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="去泛黄褪色" value={ai.deyellow} min={0} max={100} onChange={(v) => setAiField('deyellow', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="暗部HDR" value={ai.hdrLift} min={0} max={100} onChange={(v) => setAiField('hdrLift', v)} onCommit={() => commitStateChange()} />
        <StudioSlider label="黑白上色" value={ai.colorize} min={0} max={100} onChange={(v) => setAiField('colorize', v)} onCommit={() => commitStateChange()} />
      </div>
    );
  }

  // 9. BRUSH & MOSAIC
  if (activeTab === 'brush') {
    const kinds: Array<{ id: BrushKind; label: string }> = [
      { id: 'mosaic', label: '像素马赛克' },
      { id: 'blur', label: '高斯模糊笔' },
      { id: 'neon', label: '霓虹发光笔' },
      { id: 'solid', label: '纯色涂鸦' },
      { id: 'dashed', label: '可爱虚线' },
      { id: 'highlighter', label: '荧光马克笔' },
      { id: 'eraser', label: '局部橡皮擦' }
    ];

    const showColorPicker =
      brushKind !== 'mosaic' && brushKind !== 'blur' && brushKind !== 'eraser';

    return (
      <div className="panel-scroll">
        <div className="chip-scroll-row" style={{ marginBottom: 10 }}>
          {kinds.map((k) => (
            <button
              key={k.id}
              className={`mini-chip ${brushKind === k.id ? 'active' : ''}`}
              onClick={() => setBrushKind(k.id)}
            >
              {k.label}
            </button>
          ))}
          <button
            className="mini-chip danger"
            disabled={!state.brushStrokes.length}
            onClick={() => commitStateChange((p) => ({ ...p, brushStrokes: [] }))}
          >
            清空笔迹
          </button>
        </div>

        {showColorPicker && (
          <div className="swatch-row" style={{ marginBottom: 8 }}>
            {COLOR_SWATCHES.map((sw) => (
              <button
                key={sw}
                className={`color-dot-btn ${brushColor === sw ? 'active' : ''}`}
                style={{ background: sw }}
                onClick={() => setBrushColor(sw)}
              />
            ))}
          </div>
        )}

        <StudioSlider
          label="画笔粗细"
          value={Math.round(brushSize * 1000)}
          min={6}
          max={80}
          defaultValue={28}
          onChange={(v) => setBrushSize(v / 1000)}
          onCommit={() => {}}
        />
        <StudioSlider
          label="不透明度"
          value={Math.round(brushOpacity * 100)}
          min={15}
          max={100}
          defaultValue={100}
          onChange={(v) => setBrushOpacity(v / 100)}
          onCommit={() => {}}
        />
      </div>
    );
  }

  // 10. RICH TEXT OVERLAY
  if (activeTab === 'text') {
    const addText = () => {
      const id = `txt_${Date.now()}`;
      const newItem: TextOverlayItem = {
        id,
        type: 'text',
        text: '亚乐修图 · 美好日常',
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotation: 0,
        fontFamily: FONT_OPTIONS[0].value,
        color: '#ffffff',
        strokeColor: '#111827',
        strokeWidth: 4,
        bgColor: 'transparent',
        shadow: true,
        bold: true,
        italic: false,
        opacity: 1
      };
      commitStateChange((p) => ({
        ...p,
        overlays: [...p.overlays, newItem]
      }));
      setSelectedOverlayId(id);
    };

    const selectedText =
      selectedOverlay?.type === 'text' ? (selectedOverlay as TextOverlayItem) : null;

    const updateTextItem = (
      patch: Partial<TextOverlayItem>,
      commit = false
    ) => {
      if (!selectedText) return;
      const fn = (prev: EditorState): EditorState => ({
        ...prev,
        overlays: prev.overlays.map((o) =>
          o.id === selectedText.id ? ({ ...o, ...patch } as TextOverlayItem) : o
        )
      });
      if (commit) commitStateChange(fn);
      else updateStateLive(fn);
    };

    return (
      <div className="panel-scroll">
        <div style={{ display: 'flex', gap: 8, marginBottom: 10, alignItems: 'center' }}>
          <button className="mini-chip active" onClick={addText}>
            <Plus size={14} /> 添加文字
          </button>
          {selectedText && (
            <>
              <button
                className={`mini-chip ${selectedText.bold ? 'active' : ''}`}
                onClick={() => updateTextItem({ bold: !selectedText.bold }, true)}
              >
                粗体
              </button>
              <button
                className={`mini-chip ${selectedText.italic ? 'active' : ''}`}
                onClick={() => updateTextItem({ italic: !selectedText.italic }, true)}
              >
                斜体
              </button>
              <button
                className={`mini-chip ${selectedText.shadow ? 'active' : ''}`}
                onClick={() => updateTextItem({ shadow: !selectedText.shadow }, true)}
              >
                投影
              </button>
              <button
                className="mini-chip danger"
                onClick={() => {
                  commitStateChange((p) => ({
                    ...p,
                    overlays: p.overlays.filter((o) => o.id !== selectedText.id)
                  }));
                  setSelectedOverlayId(null);
                }}
              >
                <Trash2 size={13} /> 删除
              </button>
            </>
          )}
        </div>

        {selectedText ? (
          <>
            <input
              className="studio-text-input"
              value={selectedText.text}
              placeholder="输入文字内容..."
              onChange={(e) => updateTextItem({ text: e.target.value }, false)}
              onBlur={() => commitStateChange()}
            />

            <div className="chip-scroll-row" style={{ margin: '8px 0' }}>
              {FONT_OPTIONS.map((f) => (
                <button
                  key={f.label}
                  className={`mini-chip ${selectedText.fontFamily === f.value ? 'active' : ''}`}
                  onClick={() => updateTextItem({ fontFamily: f.value }, true)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="swatch-row" style={{ marginBottom: 8 }}>
              <span style={{ fontSize: 11, color: '#9ca3af' }}>字色</span>
              {COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw}
                  className={`color-dot-btn ${selectedText.color === sw ? 'active' : ''}`}
                  style={{ background: sw }}
                  onClick={() => updateTextItem({ color: sw }, true)}
                />
              ))}
            </div>

            <div className="chip-scroll-row" style={{ marginBottom: 8 }}>
              {TEXT_BG_SWATCHES.map((bg) => (
                <button
                  key={bg.label}
                  className={`mini-chip ${selectedText.bgColor === bg.value ? 'active' : ''}`}
                  onClick={() => updateTextItem({ bgColor: bg.value }, true)}
                >
                  {bg.label}
                </button>
              ))}
            </div>

            <StudioSlider
              label="描边粗细"
              value={selectedText.strokeWidth}
              min={0}
              max={10}
              defaultValue={4}
              onChange={(v) => updateTextItem({ strokeWidth: v })}
              onCommit={() => commitStateChange()}
            />
            <StudioSlider
              label="字号缩放"
              value={Math.round(selectedText.scale * 100)}
              min={30}
              max={320}
              defaultValue={100}
              onChange={(v) => updateTextItem({ scale: v / 100 })}
              onCommit={() => commitStateChange()}
            />
            <StudioSlider
              label="旋转角度"
              value={Math.round(selectedText.rotation)}
              min={-180}
              max={180}
              defaultValue={0}
              onChange={(v) => updateTextItem({ rotation: v })}
              onCommit={() => commitStateChange()}
            />
          </>
        ) : (
          <div className="panel-hint">
            点击「添加文字」创建新标题，或直接在画布上点选已有文字拖拽旋转
          </div>
        )}
      </div>
    );
  }

  // 11. STICKERS
  if (activeTab === 'sticker') {
    const addSticker = (label: string, content: string, isImage = false) => {
      const id = `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const item: StickerOverlayItem = {
        id,
        type: 'sticker',
        content,
        isImage,
        label,
        x: 0.5 + (Math.random() - 0.5) * 0.12,
        y: 0.5 + (Math.random() - 0.5) * 0.12,
        scale: 1,
        rotation: 0,
        flipX: false,
        opacity: 1
      };
      commitStateChange((p) => ({
        ...p,
        overlays: [...p.overlays, item]
      }));
      setSelectedOverlayId(id);
    };

    const handleCustomStickerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        addSticker(file.name, reader.result as string, true);
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    };

    const selectedSticker =
      selectedOverlay?.type === 'sticker'
        ? (selectedOverlay as StickerOverlayItem)
        : null;

    const updateSticker = (patch: Partial<StickerOverlayItem>, commit = false) => {
      if (!selectedSticker) return;
      const fn = (prev: EditorState): EditorState => ({
        ...prev,
        overlays: prev.overlays.map((o) =>
          o.id === selectedSticker.id ? ({ ...o, ...patch } as StickerOverlayItem) : o
        )
      });
      if (commit) commitStateChange(fn);
      else updateStateLive(fn);
    };

    return (
      <div className="panel-scroll">
        <input
          ref={customStickerInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleCustomStickerUpload}
        />

        <div className="chip-scroll-row" style={{ marginBottom: 10 }}>
          {STICKER_PACKS.map((pack, idx) => (
            <button
              key={pack.category}
              className={`mini-chip ${stickerPackIdx === idx ? 'active' : ''}`}
              onClick={() => setStickerPackIdx(idx)}
            >
              {pack.category}
            </button>
          ))}
          <button
            className="mini-chip"
            onClick={() => customStickerInputRef.current?.click()}
          >
            <Upload size={13} /> 自定义贴图
          </button>
        </div>

        <div className="sticker-grid">
          {STICKER_PACKS[stickerPackIdx].items.map((stk) => (
            <button
              key={stk.label}
              className="sticker-cell"
              onClick={() =>
                addSticker(stk.label, stk.content, stk.content.startsWith('data:image'))
              }
            >
              {stk.content.startsWith('data:image') ? (
                <img src={stk.content} alt={stk.label} style={{ maxWidth: '100%', maxHeight: 30 }} />
              ) : (
                <span style={{ fontSize: 24 }}>{stk.content}</span>
              )}
            </button>
          ))}
        </div>

        {selectedSticker && (
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <button
                className="mini-chip"
                onClick={() => updateSticker({ flipX: !selectedSticker.flipX }, true)}
              >
                <FlipHorizontal size={13} /> 镜像
              </button>
              <button
                className="mini-chip danger"
                onClick={() => {
                  commitStateChange((p) => ({
                    ...p,
                    overlays: p.overlays.filter((o) => o.id !== selectedSticker.id)
                  }));
                  setSelectedOverlayId(null);
                }}
              >
                <Trash2 size={13} /> 删除贴纸
              </button>
            </div>
            <StudioSlider
              label="贴纸大小"
              value={Math.round(selectedSticker.scale * 100)}
              min={25}
              max={320}
              defaultValue={100}
              onChange={(v) => updateSticker({ scale: v / 100 })}
              onCommit={() => commitStateChange()}
            />
            <StudioSlider
              label="贴纸旋转"
              value={Math.round(selectedSticker.rotation)}
              min={-180}
              max={180}
              defaultValue={0}
              onChange={(v) => updateSticker({ rotation: v })}
              onCommit={() => commitStateChange()}
            />
          </div>
        )}
      </div>
    );
  }

  // 12. FRAMES & WATERMARKS
  const fw = state.frameWatermark;
  const frames: Array<{ id: FrameStyleId; label: string }> = [
    { id: 'none', label: '无边框' },
    { id: 'minimalWhite', label: '极简白边' },
    { id: 'minimalBlack', label: '暗房黑边' },
    { id: 'polaroid', label: '复古拍立得' },
    { id: 'cameraExif', label: '光学参数框' },
    { id: 'filmStrip', label: '35mm胶片' },
    { id: 'magazine', label: '日杂画报' },
    { id: 'roundedCard', label: '悬浮圆角卡' }
  ];

  const watermarks: Array<{ id: WatermarkStyleId; label: string }> = [
    { id: 'none', label: '无水印' },
    { id: 'filmDate', label: '胶片日期戳' },
    { id: 'signatureCorner', label: '角落署名' },
    { id: 'diaryStamp', label: '日签印记' },
    { id: 'tiledGuard', label: '防盗斜纹' }
  ];

  return (
    <div className="panel-scroll">
      <div style={{ fontSize: 12, color: '#9ca3af', marginBottom: 6 }}>画框风格</div>
      <div className="chip-scroll-row" style={{ marginBottom: 10 }}>
        {frames.map((f) => (
          <button
            key={f.id}
            className={`mini-chip ${fw.frameId === f.id ? 'active' : ''}`}
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                frameWatermark: { ...p.frameWatermark, frameId: f.id }
              }))
            }
          >
            {f.label}
          </button>
        ))}
      </div>

      {fw.frameId !== 'none' && fw.frameId !== 'magazine' && (
        <StudioSlider
          label="边框宽度"
          value={fw.frameThickness}
          min={10}
          max={100}
          defaultValue={35}
          onChange={(v) =>
            updateStateLive((p) => ({
              ...p,
              frameWatermark: { ...p.frameWatermark, frameThickness: v }
            }))
          }
          onCommit={() => commitStateChange()}
        />
      )}

      {(fw.frameId === 'polaroid' ||
        fw.frameId === 'cameraExif' ||
        fw.frameId === 'magazine') && (
        <input
          className="studio-text-input"
          style={{ marginBottom: 10 }}
          value={fw.captionText}
          placeholder="相框文案..."
          onChange={(e) =>
            updateStateLive((p) => ({
              ...p,
              frameWatermark: { ...p.frameWatermark, captionText: e.target.value }
            }))
          }
          onBlur={() => commitStateChange()}
        />
      )}

      <div style={{ fontSize: 12, color: '#9ca3af', margin: '6px 0' }}>个性水印</div>
      <div className="chip-scroll-row" style={{ marginBottom: 8 }}>
        {watermarks.map((w) => (
          <button
            key={w.id}
            className={`mini-chip ${fw.watermarkId === w.id ? 'active' : ''}`}
            onClick={() =>
              commitStateChange((p) => ({
                ...p,
                frameWatermark: { ...p.frameWatermark, watermarkId: w.id }
              }))
            }
          >
            {w.label}
          </button>
        ))}
      </div>

      {fw.watermarkId !== 'none' && fw.watermarkId !== 'filmDate' && (
        <input
          className="studio-text-input"
          style={{ marginBottom: 8 }}
          value={fw.watermarkText}
          placeholder="自定义水印文字..."
          onChange={(e) =>
            updateStateLive((p) => ({
              ...p,
              frameWatermark: { ...p.frameWatermark, watermarkText: e.target.value }
            }))
          }
          onBlur={() => commitStateChange()}
        />
      )}

      {fw.watermarkId !== 'none' && (
        <StudioSlider
          label="水印浓度"
          value={fw.watermarkOpacity}
          min={15}
          max={100}
          defaultValue={75}
          onChange={(v) =>
            updateStateLive((p) => ({
              ...p,
              frameWatermark: { ...p.frameWatermark, watermarkOpacity: v }
            }))
          }
          onCommit={() => commitStateChange()}
        />
      )}
    </div>
  );
};
