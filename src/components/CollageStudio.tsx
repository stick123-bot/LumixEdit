import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Download,
  ImagePlus,
  Sparkles,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { saveOrShareCanvasImage, triggerLightHaptic } from '../utils/nativeBridge';

interface CollageCellItem {
  id: string;
  img: HTMLImageElement;
  src: string;
  zoom: number;
  offsetX: number; // -1 .. 1
  offsetY: number; // -1 .. 1
}

interface LayoutSlot {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CollageTemplate {
  id: string;
  name: string;
  count: number;
  slots: LayoutSlot[];
}

const COLLAGE_TEMPLATES: CollageTemplate[] = [
  // 2 photos
  {
    id: '2-lr',
    name: '左右双拼',
    count: 2,
    slots: [
      { x: 0, y: 0, w: 0.5, h: 1 },
      { x: 0.5, y: 0, w: 0.5, h: 1 }
    ]
  },
  {
    id: '2-tb',
    name: '上下电影',
    count: 2,
    slots: [
      { x: 0, y: 0, w: 1, h: 0.5 },
      { x: 0, y: 0.5, w: 1, h: 0.5 }
    ]
  },
  {
    id: '2-mag',
    name: '黄金比例',
    count: 2,
    slots: [
      { x: 0, y: 0, w: 1, h: 0.65 },
      { x: 0, y: 0.65, w: 1, h: 0.35 }
    ]
  },
  // 3 photos
  {
    id: '3-top1',
    name: '上主下双',
    count: 3,
    slots: [
      { x: 0, y: 0, w: 1, h: 0.56 },
      { x: 0, y: 0.56, w: 0.5, h: 0.44 },
      { x: 0.5, y: 0.56, w: 0.5, h: 0.44 }
    ]
  },
  {
    id: '3-left1',
    name: '左主右双',
    count: 3,
    slots: [
      { x: 0, y: 0, w: 0.58, h: 1 },
      { x: 0.58, y: 0, w: 0.42, h: 0.5 },
      { x: 0.58, y: 0.5, w: 0.42, h: 0.5 }
    ]
  },
  {
    id: '3-rows',
    name: '三联胶片',
    count: 3,
    slots: [
      { x: 0, y: 0, w: 1, h: 1 / 3 },
      { x: 0, y: 1 / 3, w: 1, h: 1 / 3 },
      { x: 0, y: 2 / 3, w: 1, h: 1 / 3 }
    ]
  },
  // 4 photos
  {
    id: '4-grid',
    name: '经典四宫格',
    count: 4,
    slots: [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }
    ]
  },
  {
    id: '4-hero',
    name: '大图海报',
    count: 4,
    slots: [
      { x: 0, y: 0, w: 1, h: 0.64 },
      { x: 0, y: 0.64, w: 1 / 3, h: 0.36 },
      { x: 1 / 3, y: 0.64, w: 1 / 3, h: 0.36 },
      { x: 2 / 3, y: 0.64, w: 1 / 3, h: 0.36 }
    ]
  },
  // 6 photos
  {
    id: '6-grid',
    name: '六宫格',
    count: 6,
    slots: [
      { x: 0, y: 0, w: 0.5, h: 1 / 3 },
      { x: 0.5, y: 0, w: 0.5, h: 1 / 3 },
      { x: 0, y: 1 / 3, w: 0.5, h: 1 / 3 },
      { x: 0.5, y: 1 / 3, w: 0.5, h: 1 / 3 },
      { x: 0, y: 2 / 3, w: 0.5, h: 1 / 3 },
      { x: 0.5, y: 2 / 3, w: 0.5, h: 1 / 3 }
    ]
  },
  // 9 photos
  {
    id: '9-grid',
    name: '九宫格',
    count: 9,
    slots: Array.from({ length: 9 }, (_, i) => ({
      x: (i % 3) / 3,
      y: Math.floor(i / 3) / 3,
      w: 1 / 3,
      h: 1 / 3
    }))
  }
];

function buildAutoGridSlots(count: number): LayoutSlot[] {
  const cols = count <= 2 ? 2 : count <= 4 ? 2 : 3;
  const rows = Math.ceil(count / cols);
  const slots: LayoutSlot[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const itemsInRow = r === rows - 1 ? count - r * cols : cols;
    const c = i - r * cols;
    slots.push({
      x: c / itemsInRow,
      y: r / rows,
      w: 1 / itemsInRow,
      h: 1 / rows
    });
  }
  return slots;
}

const ASPECT_OPTIONS = [
  { id: '3:4', label: '3:4 小红书', ratio: 3 / 4 },
  { id: '1:1', label: '1:1 正方', ratio: 1 },
  { id: '9:16', label: '9:16 全屏', ratio: 9 / 16 },
  { id: '4:3', label: '4:3 横版', ratio: 4 / 3 }
];

const BG_SWATCHES = [
  '#ffffff',
  '#0f172a',
  '#fdf2f8',
  '#fef3c7',
  '#ecfeff',
  '#f3e8ff',
  '#f1f5f9'
];

interface CollageStudioProps {
  onBack: () => void;
  onSendToEditor: (dataUrl: string) => void;
}

export const CollageStudio: React.FC<CollageStudioProps> = ({
  onBack,
  onSendToEditor
}) => {
  const [items, setItems] = useState<CollageCellItem[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('auto');
  const [aspectId, setAspectId] = useState<string>('3:4');
  const [gap, setGap] = useState<number>(14);
  const [padding, setPadding] = useState<number>(20);
  const [radius, setRadius] = useState<number>(16);
  const [bgColor, setBgColor] = useState<string>('#ffffff');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [swapSourceIndex, setSwapSourceIndex] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{
    idx: number;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  const availableTemplates = COLLAGE_TEMPLATES.filter((t) => t.count === items.length);

  useEffect(() => {
    if (availableTemplates.length > 0) {
      if (!availableTemplates.some((t) => t.id === selectedTemplateId)) {
        setSelectedTemplateId(availableTemplates[0].id);
      }
    } else {
      setSelectedTemplateId('auto');
    }
  }, [items.length]);

  const getCurrentSlots = (): LayoutSlot[] => {
    if (!items.length) return [];
    const found = availableTemplates.find((t) => t.id === selectedTemplateId);
    return found ? found.slots : buildAutoGridSlots(items.length);
  };

  const renderCollage = (targetCanvas: HTMLCanvasElement, exportScale = 1, showSelection = true) => {
    const aspectObj = ASPECT_OPTIONS.find((a) => a.id === aspectId) ?? ASPECT_OPTIONS[0];
    const baseLong = 1440 * exportScale;
    const cw = aspectObj.ratio <= 1 ? Math.round(baseLong * aspectObj.ratio) : baseLong;
    const ch = aspectObj.ratio <= 1 ? baseLong : Math.round(baseLong / aspectObj.ratio);

    targetCanvas.width = cw;
    targetCanvas.height = ch;
    const ctx = targetCanvas.getContext('2d')!;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, cw, ch);

    if (!items.length) return;

    const slots = getCurrentSlots();
    const padPx = padding * exportScale * 1.4;
    const gapPx = gap * exportScale * 1.2;
    const radPx = radius * exportScale * 1.2;

    const innerW = cw - padPx * 2;
    const innerH = ch - padPx * 2;

    slots.forEach((slot, idx) => {
      const cell = items[idx];
      if (!cell) return;

      const sx = padPx + slot.x * innerW + gapPx * 0.5;
      const sy = padPx + slot.y * innerH + gapPx * 0.5;
      const sw = Math.max(10, slot.w * innerW - gapPx);
      const sh = Math.max(10, slot.h * innerH - gapPx);

      ctx.save();
      ctx.beginPath();
      const r = Math.min(radPx, sw / 2, sh / 2);
      ctx.moveTo(sx + r, sy);
      ctx.arcTo(sx + sw, sy, sx + sw, sy + sh, r);
      ctx.arcTo(sx + sw, sy + sh, sx, sy + sh, r);
      ctx.arcTo(sx, sy + sh, sx, sy, r);
      ctx.arcTo(sx, sy, sx + sw, sy, r);
      ctx.closePath();
      ctx.clip();

      // Object-cover calculation + pan/zoom
      const imgW = cell.img.naturalWidth || cell.img.width;
      const imgH = cell.img.naturalHeight || cell.img.height;
      const scaleCover = Math.max(sw / imgW, sh / imgH) * cell.zoom;
      const drawW = imgW * scaleCover;
      const drawH = imgH * scaleCover;
      const maxPanX = Math.max(0, (drawW - sw) * 0.5);
      const maxPanY = Math.max(0, (drawH - sh) * 0.5);

      const dx = sx + (sw - drawW) * 0.5 + cell.offsetX * maxPanX;
      const dy = sy + (sh - drawH) * 0.5 + cell.offsetY * maxPanY;

      ctx.drawImage(cell.img, dx, dy, drawW, drawH);

      if (showSelection && idx === activeIndex) {
        ctx.strokeStyle = '#ff5e9c';
        ctx.lineWidth = 6 * exportScale;
        ctx.stroke();
      }
      ctx.restore();
    });
  };

  useEffect(() => {
    if (canvasRef.current) {
      renderCollage(canvasRef.current, 1, true);
    }
  }, [items, selectedTemplateId, aspectId, gap, padding, radius, bgColor, activeIndex]);

  const handleImportFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;

    const remaining = Math.max(0, 9 - items.length);
    const slice = files.slice(0, remaining);

    Promise.all(
      slice.map(
        (file) =>
          new Promise<CollageCellItem>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              const img = new Image();
              img.onload = () => {
                resolve({
                  id: `${Date.now()}_${Math.random()}`,
                  img,
                  src: reader.result as string,
                  zoom: 1,
                  offsetX: 0,
                  offsetY: 0
                });
              };
              img.src = reader.result as string;
            };
            reader.readAsDataURL(file);
          })
      )
    ).then((loaded) => {
      setItems((prev) => [...prev, ...loaded]);
      triggerLightHaptic();
    });

    e.target.value = '';
  };

  const hitTestSlot = (clientX: number, clientY: number): number | null => {
    const canvas = canvasRef.current;
    if (!canvas || !items.length) return null;
    const rect = canvas.getBoundingClientRect();
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;

    const slots = getCurrentSlots();
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (nx >= s.x && nx <= s.x + s.w && ny >= s.y && ny <= s.y + s.h) {
        return i;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const idx = hitTestSlot(e.clientX, e.clientY);
    if (idx === null) {
      setActiveIndex(null);
      return;
    }

    if (swapSourceIndex !== null && swapSourceIndex !== idx) {
      setItems((prev) => {
        const copy = [...prev];
        const tmp = copy[swapSourceIndex];
        copy[swapSourceIndex] = copy[idx];
        copy[idx] = tmp;
        return copy;
      });
      setSwapSourceIndex(null);
      setActiveIndex(idx);
      triggerLightHaptic();
      return;
    }

    setActiveIndex(idx);
    const cell = items[idx];
    dragRef.current = {
      idx,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: cell.offsetX,
      origOffsetY: cell.offsetY
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    const { idx, startX, startY, origOffsetX, origOffsetY } = dragRef.current;
    const dx = (e.clientX - startX) / 110;
    const dy = (e.clientY - startY) / 110;

    setItems((prev) =>
      prev.map((item, i) =>
        i === idx
          ? {
              ...item,
              offsetX: Math.max(-1, Math.min(1, origOffsetX + dx)),
              offsetY: Math.max(-1, Math.min(1, origOffsetY + dy))
            }
          : item
      )
    );
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleExport = async (toEditor: boolean) => {
    if (!items.length) return;
    const exportCanvas = document.createElement('canvas');
    renderCollage(exportCanvas, 1.5, false);
    if (toEditor) {
      onSendToEditor(exportCanvas.toDataURL('image/jpeg', 0.96));
    } else {
      await saveOrShareCanvasImage(exportCanvas, '亚乐拼图');
      setToastMsg('高清拼图已导出');
      setTimeout(() => setToastMsg(''), 2200);
    }
  };

  return (
    <div className="studio-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleImportFiles}
      />

      {/* Top Bar */}
      <header className="top-bar">
        <button className="icon-btn" onClick={onBack}>
          <ArrowLeft size={20} />
        </button>
        <div style={{ fontWeight: 700, fontSize: 15 }}>拼图工坊 ({items.length}/9)</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="pill-btn secondary"
            disabled={!items.length}
            onClick={() => handleExport(true)}
          >
            <Sparkles size={14} /> 去精修
          </button>
          <button
            className="pill-btn primary"
            disabled={!items.length}
            onClick={() => handleExport(false)}
          >
            <Download size={14} /> 保存
          </button>
        </div>
      </header>

      {/* Canvas Preview */}
      <main className="canvas-stage">
        {items.length === 0 ? (
          <div
            className="empty-collage-box"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={44} color="#ff5e9c" />
            <div style={{ fontSize: 16, fontWeight: 700, marginTop: 12 }}>
              选择 2 ~ 9 张照片开始拼图
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>
              支持网格布局、圆角间距、拖动构图与一键送入精修台
            </div>
          </div>
        ) : (
          <div className="collage-canvas-wrap">
            <canvas
              ref={canvasRef}
              className="collage-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
            />
            {activeIndex !== null && items[activeIndex] && (
              <div className="floating-cell-bar">
                <button
                  className="mini-chip"
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((c, i) =>
                        i === activeIndex
                          ? { ...c, zoom: Math.min(3, c.zoom + 0.2) }
                          : c
                      )
                    )
                  }
                >
                  <ZoomIn size={14} /> 放大
                </button>
                <button
                  className="mini-chip"
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((c, i) =>
                        i === activeIndex
                          ? { ...c, zoom: Math.max(1, c.zoom - 0.2) }
                          : c
                      )
                    )
                  }
                >
                  <ZoomOut size={14} /> 缩小
                </button>
                <button
                  className={`mini-chip ${swapSourceIndex === activeIndex ? 'active' : ''}`}
                  onClick={() =>
                    setSwapSourceIndex(swapSourceIndex === activeIndex ? null : activeIndex)
                  }
                >
                  <ArrowLeftRight size={14} />{' '}
                  {swapSourceIndex === activeIndex ? '点另一张互换' : '互换位置'}
                </button>
                <button
                  className="mini-chip danger"
                  onClick={() => {
                    setItems((prev) => prev.filter((_, i) => i !== activeIndex));
                    setActiveIndex(null);
                  }}
                >
                  移除
                </button>
              </div>
            )}
          </div>
        )}
        {toastMsg && <div className="studio-toast">{toastMsg}</div>}
      </main>

      {/* Bottom Controls */}
      <section className="bottom-dock">
        <div className="panel-scroll">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
            <button
              className="mini-chip active"
              onClick={() => fileInputRef.current?.click()}
              disabled={items.length >= 9}
            >
              <ImagePlus size={14} /> 添加照片
            </button>
            {ASPECT_OPTIONS.map((a) => (
              <button
                key={a.id}
                className={`mini-chip ${aspectId === a.id ? 'active' : ''}`}
                onClick={() => setAspectId(a.id)}
              >
                {a.label}
              </button>
            ))}
          </div>

          {availableTemplates.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, overflowX: 'auto' }}>
              {availableTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  className={`mini-chip ${selectedTemplateId === tpl.id ? 'active' : ''}`}
                  onClick={() => setSelectedTemplateId(tpl.id)}
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          )}

          <div className="slider-row">
            <span className="slider-label">外边距</span>
            <input
              type="range"
              min={0}
              max={60}
              value={padding}
              onChange={(e) => setPadding(Number(e.target.value))}
            />
            <span className="slider-val">{padding}</span>
          </div>
          <div className="slider-row">
            <span className="slider-label">间距</span>
            <input
              type="range"
              min={0}
              max={48}
              value={gap}
              onChange={(e) => setGap(Number(e.target.value))}
            />
            <span className="slider-val">{gap}</span>
          </div>
          <div className="slider-row">
            <span className="slider-label">圆角</span>
            <input
              type="range"
              min={0}
              max={60}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
            />
            <span className="slider-val">{radius}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <span style={{ fontSize: 12, color: '#9ca3af' }}>背景色</span>
            {BG_SWATCHES.map((sw) => (
              <button
                key={sw}
                onClick={() => setBgColor(sw)}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: sw,
                  border: bgColor === sw ? '2px solid #ff5e9c' : '1px solid #475569',
                  cursor: 'pointer'
                }}
              />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
