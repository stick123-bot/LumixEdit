import {
  ColorParams,
  EditorState,
  FilterPresetDefinition,
  HSLChannelKey,
  HSLChannelValues,
  ManualFaceRig,
  SculptHandleId,
  SculptHandleNode
} from '../types/editor';

export const LIQUIFY_GRID_SIZE = 96;

export const HSL_CHANNELS: Array<{
  key: HSLChannelKey;
  label: string;
  swatch: string;
}> = [
  { key: 'red', label: '红', swatch: '#ff4d4f' },
  { key: 'orange', label: '橙', swatch: '#ff8c38' },
  { key: 'yellow', label: '黄', swatch: '#fadb14' },
  { key: 'green', label: '绿', swatch: '#52c41a' },
  { key: 'aqua', label: '青', swatch: '#13c2c2' },
  { key: 'blue', label: '蓝', swatch: '#1677ff' },
  { key: 'purple', label: '紫', swatch: '#722ed1' },
  { key: 'magenta', label: '洋红', swatch: '#eb2f96' }
];

export function createDefaultHSL(): Record<HSLChannelKey, HSLChannelValues> {
  return {
    red: { hue: 0, saturation: 0, luminance: 0 },
    orange: { hue: 0, saturation: 0, luminance: 0 },
    yellow: { hue: 0, saturation: 0, luminance: 0 },
    green: { hue: 0, saturation: 0, luminance: 0 },
    aqua: { hue: 0, saturation: 0, luminance: 0 },
    blue: { hue: 0, saturation: 0, luminance: 0 },
    purple: { hue: 0, saturation: 0, luminance: 0 },
    magenta: { hue: 0, saturation: 0, luminance: 0 }
  };
}

export function createDefaultColorParams(): ColorParams {
  return {
    exposure: 0,
    brightness: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    temperature: 0,
    tint: 0,
    saturation: 0,
    vibrance: 0,
    clarity: 0,
    sharpen: 0,
    vignette: 0,
    grain: 0,
    fade: 0,
    hsl: createDefaultHSL()
  };
}

export function createDefaultEditorState(): EditorState {
  return {
    editedBaseDataUrl: null,
    color: createDefaultColorParams(),
    filter: {
      filterId: 'none',
      intensity: 80
    },
    transform: {
      rotate90: 0,
      fineAngle: 0,
      flipX: false,
      flipY: false,
      perspectiveX: 0,
      perspectiveY: 0,
      crop: { x: 0, y: 0, w: 1, h: 1 },
      aspectRatio: 'free'
    },
    beauty: {
      smooth: 0,
      whiten: 0,
      ruddy: 0,
      brightenEyes: 0,
      whitenTeeth: 0,
      darkCircles: 0,
      contour: 0
    },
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
    },
    healingSpots: [],
    cutout: {
      enabled: false,
      maskWidth: 0,
      maskHeight: 0,
      alphaMask: null,
      bgMode: 'solid',
      bgColor: '#2b7de9',
      bgGradient: ['#ff9a9e', '#fecfef'],
      bgImageDataUrl: null,
      bgBlur: 45,
      edgeFeather: 28,
      strokeWidth: 0,
      strokeColor: '#ffffff'
    },
    aiEnhance: {
      denoise: 0,
      hdDetail: 0,
      dehaze: 0,
      deyellow: 0,
      hdrLift: 0,
      colorize: 0,
      faceHd: 0
    },
    brushStrokes: [],
    overlays: [],
    frameWatermark: {
      frameId: 'none',
      frameThickness: 35,
      frameColor: '#ffffff',
      captionText: 'SHOT ON YALE STUDIO',
      watermarkId: 'none',
      watermarkText: '亚乐修图 · YALE',
      watermarkOpacity: 75
    },
    liquifyGrid: new Float32Array(LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE * 2),
    manualFaceRig: null,
    freezeMask: new Uint8Array(LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE)
  };
}

export function cloneManualFaceRig(rig: ManualFaceRig | null): ManualFaceRig | null {
  if (!rig) return null;
  const clonedHandles = {} as Record<SculptHandleId, SculptHandleNode>;
  (Object.keys(rig.handles) as SculptHandleId[]).forEach((k) => {
    clonedHandles[k] = { ...rig.handles[k] };
  });
  return {
    influenceScale: rig.influenceScale,
    handles: clonedHandles
  };
}

export function cloneEditorState(state: EditorState): EditorState {
  return {
    editedBaseDataUrl: state.editedBaseDataUrl,
    color: {
      ...state.color,
      hsl: {
        red: { ...state.color.hsl.red },
        orange: { ...state.color.hsl.orange },
        yellow: { ...state.color.hsl.yellow },
        green: { ...state.color.hsl.green },
        aqua: { ...state.color.hsl.aqua },
        blue: { ...state.color.hsl.blue },
        purple: { ...state.color.hsl.purple },
        magenta: { ...state.color.hsl.magenta }
      }
    },
    filter: { ...state.filter },
    transform: {
      ...state.transform,
      crop: { ...state.transform.crop }
    },
    beauty: { ...state.beauty },
    reshape: { ...state.reshape },
    healingSpots: state.healingSpots.map((s) => ({ ...s })),
    cutout: {
      ...state.cutout,
      bgGradient: [...state.cutout.bgGradient] as [string, string],
      alphaMask: state.cutout.alphaMask
        ? new Uint8Array(state.cutout.alphaMask)
        : null
    },
    aiEnhance: { ...state.aiEnhance },
    brushStrokes: state.brushStrokes.map((b) => ({
      ...b,
      points: b.points.map((p) => ({ ...p }))
    })),
    overlays: state.overlays.map((o) => ({ ...o })),
    frameWatermark: { ...state.frameWatermark },
    liquifyGrid: new Float32Array(state.liquifyGrid),
    manualFaceRig: cloneManualFaceRig(state.manualFaceRig),
    freezeMask: new Uint8Array(state.freezeMask)
  };
}

export const FILTER_PRESETS: FilterPresetDefinition[] = [
  {
    id: 'none',
    name: '原图',
    category: '原生',
    badgeColor: '#6b7280',
    adjustments: {}
  },
  // 人像
  {
    id: 'cold_white',
    name: '冷白皮',
    category: '人像',
    badgeColor: '#f472b6',
    adjustments: {
      exposure: 12,
      brightness: 10,
      contrast: -6,
      highlights: -10,
      shadows: 18,
      temperature: -14,
      tint: 8,
      saturation: -6,
      vibrance: 12,
      hsl: {
        orange: { hue: 4, saturation: -14, luminance: 22 },
        red: { hue: -3, saturation: 8, luminance: 8 }
      },
      rgbCurveLift: [0.01, 0.015, 0.03],
      rgbCurveGain: [1.02, 1.03, 1.06]
    }
  },
  {
    id: 'cream_skin',
    name: '奶油肌',
    category: '人像',
    badgeColor: '#fb7185',
    adjustments: {
      exposure: 10,
      brightness: 8,
      contrast: -12,
      highlights: -18,
      shadows: 22,
      temperature: 6,
      tint: 6,
      fade: 14,
      vibrance: 10,
      hsl: {
        orange: { hue: 5, saturation: -10, luminance: 18 },
        yellow: { hue: -6, saturation: -15, luminance: 12 }
      },
      rgbCurveLift: [0.03, 0.025, 0.02]
    }
  },
  {
    id: 'peach_soda',
    name: '元气蜜桃',
    category: '人像',
    badgeColor: '#ff7eb3',
    adjustments: {
      exposure: 8,
      contrast: 4,
      shadows: 14,
      temperature: 8,
      tint: 16,
      vibrance: 22,
      hsl: {
        red: { hue: 6, saturation: 16, luminance: 8 },
        orange: { hue: 4, saturation: -4, luminance: 14 },
        magenta: { hue: -8, saturation: 18, luminance: 6 }
      },
      rgbCurveLift: [0.03, 0.01, 0.02]
    }
  },
  {
    id: 'oxygen_clear',
    name: '清透氧气',
    category: '人像',
    badgeColor: '#38bdf8',
    adjustments: {
      exposure: 10,
      contrast: 6,
      highlights: -12,
      shadows: 16,
      temperature: -10,
      saturation: 4,
      clarity: 8,
      hsl: {
        orange: { hue: 2, saturation: -8, luminance: 15 },
        blue: { hue: -4, saturation: 14, luminance: 6 },
        aqua: { hue: 4, saturation: 16, luminance: 8 }
      }
    }
  },
  // 日系
  {
    id: 'kamakura',
    name: '镰仓夏日',
    category: '日系',
    badgeColor: '#06b6d4',
    adjustments: {
      exposure: 14,
      contrast: -8,
      highlights: -14,
      shadows: 26,
      temperature: -12,
      vibrance: 18,
      fade: 12,
      hsl: {
        blue: { hue: -10, saturation: 22, luminance: 10 },
        aqua: { hue: -6, saturation: 24, luminance: 12 },
        green: { hue: 14, saturation: -10, luminance: 14 },
        orange: { hue: 3, saturation: -6, luminance: 12 }
      },
      rgbCurveLift: [0.0, 0.025, 0.04]
    }
  },
  {
    id: 'fuji_pro400h',
    name: '富士胶片',
    category: '日系',
    badgeColor: '#10b981',
    adjustments: {
      exposure: 8,
      contrast: 6,
      highlights: -16,
      shadows: 18,
      temperature: -6,
      tint: -6,
      fade: 10,
      grain: 14,
      hsl: {
        green: { hue: 18, saturation: -14, luminance: 6 },
        blue: { hue: -12, saturation: 12, luminance: -4 },
        orange: { hue: 4, saturation: -4, luminance: 10 }
      },
      rgbCurveLift: [0.0, 0.025, 0.02],
      rgbCurveGain: [1.0, 1.03, 1.02]
    }
  },
  {
    id: 'warm_magazine',
    name: '温柔日杂',
    category: '日系',
    badgeColor: '#f59e0b',
    adjustments: {
      exposure: 6,
      contrast: -10,
      shadows: 24,
      temperature: 14,
      saturation: -12,
      fade: 18,
      hsl: {
        yellow: { hue: -10, saturation: -16, luminance: 10 },
        green: { hue: -14, saturation: -24, luminance: 8 },
        orange: { hue: 2, saturation: -6, luminance: 12 }
      },
      rgbCurveLift: [0.035, 0.028, 0.015]
    }
  },
  // 胶片 & 复古
  {
    id: 'kodak_gold',
    name: '柯达金200',
    category: '胶片',
    badgeColor: '#eab308',
    adjustments: {
      exposure: 4,
      contrast: 14,
      highlights: -10,
      shadows: 8,
      temperature: 22,
      tint: 4,
      vibrance: 16,
      grain: 22,
      vignette: -18,
      hsl: {
        yellow: { hue: -12, saturation: 22, luminance: 4 },
        orange: { hue: -4, saturation: 14, luminance: 6 },
        blue: { hue: -8, saturation: -12, luminance: -10 }
      },
      rgbCurveLift: [0.03, 0.018, 0.0],
      rgbCurveGain: [1.06, 1.02, 0.94]
    }
  },
  {
    id: 'hk_neon',
    name: '港风霓虹',
    category: '复古',
    badgeColor: '#ef4444',
    adjustments: {
      exposure: -4,
      contrast: 22,
      highlights: -14,
      shadows: -6,
      temperature: 12,
      tint: 8,
      saturation: 12,
      clarity: 16,
      vignette: -28,
      grain: 20,
      hsl: {
        red: { hue: 4, saturation: 26, luminance: 4 },
        orange: { hue: 2, saturation: 8, luminance: 8 },
        aqua: { hue: -10, saturation: 20, luminance: -6 },
        blue: { hue: -12, saturation: 16, luminance: -12 }
      },
      rgbCurveLift: [0.025, 0.01, 0.015],
      rgbCurveGamma: [0.96, 1.0, 1.05]
    }
  },
  {
    id: 'cinema_teal_orange',
    name: '电影青橙',
    category: '胶片',
    badgeColor: '#f97316',
    adjustments: {
      contrast: 18,
      highlights: -16,
      shadows: 10,
      clarity: 14,
      vignette: -22,
      hsl: {
        orange: { hue: -4, saturation: 24, luminance: 6 },
        yellow: { hue: -22, saturation: 10, luminance: 0 },
        green: { hue: -25, saturation: -35, luminance: -8 },
        aqua: { hue: 8, saturation: 28, luminance: -6 },
        blue: { hue: -16, saturation: 26, luminance: -10 }
      },
      rgbCurveLift: [0.0, 0.022, 0.038],
      rgbCurveGain: [1.05, 1.0, 0.96]
    }
  },
  {
    id: 'wkw_green',
    name: '复古暗绿',
    category: '复古',
    badgeColor: '#15803d',
    adjustments: {
      exposure: -8,
      contrast: 20,
      highlights: -18,
      temperature: 10,
      tint: -18,
      fade: 16,
      vignette: -32,
      grain: 26,
      rgbCurveLift: [0.01, 0.038, 0.018],
      rgbCurveGain: [1.02, 1.04, 0.9]
    }
  },
  {
    id: 'retro_brown',
    name: '美式暖棕',
    category: '复古',
    badgeColor: '#b45309',
    adjustments: {
      contrast: 12,
      highlights: -20,
      shadows: 14,
      temperature: 18,
      saturation: -18,
      fade: 20,
      vignette: -20,
      grain: 16,
      rgbCurveLift: [0.035, 0.022, 0.01],
      rgbCurveGain: [1.04, 0.99, 0.91]
    }
  },
  // 黑白与高级灰
  {
    id: 'nordic_grey',
    name: '高级冷灰',
    category: '黑白',
    badgeColor: '#64748b',
    adjustments: {
      contrast: 12,
      highlights: -16,
      shadows: 12,
      temperature: -8,
      saturation: -38,
      clarity: 16,
      fade: 10
    }
  },
  {
    id: 'classic_bw',
    name: '经典银盐',
    category: '黑白',
    badgeColor: '#334155',
    adjustments: {
      contrast: 24,
      highlights: -10,
      shadows: 6,
      saturation: -100,
      clarity: 18,
      grain: 18,
      vignette: -16
    }
  },
  {
    id: 'moriyama_bw',
    name: '森山高反差',
    category: '黑白',
    badgeColor: '#0f172a',
    adjustments: {
      exposure: -6,
      contrast: 56,
      whites: 18,
      blacks: -24,
      saturation: -100,
      clarity: 32,
      grain: 38,
      vignette: -30
    }
  }
];

export const STICKER_PACKS: Array<{
  category: string;
  items: Array<{ label: string; content: string }>;
}> = [
  {
    category: '少女闪光',
    items: [
      { label: '闪耀星', content: '✨' },
      { label: '粉红心', content: '💖' },
      { label: '蝴蝶结', content: '🎀' },
      { label: '蝴蝶', content: '🦋' },
      { label: '樱花', content: '🌸' },
      { label: '郁金香', content: '🌷' },
      { label: '皇冠', content: '👑' },
      { label: '魔法棒', content: '🪄' },
      { label: '气泡心', content: '🫧' },
      { label: '流星', content: '🌠' },
      { label: '彩虹', content: '🌈' },
      { label: '珍珠', content: '🤍' }
    ]
  },
  {
    category: '日常元气',
    items: [
      { label: '开心猫', content: '🐱' },
      { label: '小兔', content: '🐰' },
      { label: '小熊', content: '🧸' },
      { label: '小狗', content: '🐶' },
      { label: '草莓', content: '🍓' },
      { label: '蜜桃', content: '🍑' },
      { label: '冰美式', content: '☕' },
      { label: '奶茶', content: '🧋' },
      { label: '蛋糕', content: '🍰' },
      { label: '太阳', content: '☀️' },
      { label: '云朵', content: '☁️' },
      { label: '相机', content: '📸' }
    ]
  },
  {
    category: '态度潮贴',
    items: [
      { label: '火焰', content: '🔥' },
      { label: '满分', content: '💯' },
      { label: '闪电', content: '⚡' },
      { label: '墨镜', content: '😎' },
      { label: '耳机', content: '🎧' },
      { label: '胶卷', content: '🎞️' },
      { label: '场记板', content: '🎬' },
      { label: '星球', content: '🪐' },
      { label: '爱心火', content: '❤️‍🔥' },
      { label: '禁止', content: '🚫' },
      { label: '感叹', content: '❗' },
      { label: 'OK', content: '👌' }
    ]
  },
  {
    category: '精致徽章',
    items: [
      {
        label: 'GOOD DAY',
        content: `data:image/svg+xml;utf8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="80" viewBox="0 0 220 80"><rect x="4" y="8" width="212" height="64" rx="32" fill="#ff5e9c" stroke="#ffffff" stroke-width="5"/><text x="110" y="49" font-family="Arial, sans-serif" font-weight="900" font-size="26" fill="#ffffff" text-anchor="middle" letter-spacing="2">GOOD DAY</text></svg>`
        )}`
      },
      {
        label: 'OOTD',
        content: `data:image/svg+xml;utf8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="80" viewBox="0 0 180 80"><rect x="6" y="10" width="168" height="60" rx="14" fill="#111827" stroke="#fadb14" stroke-width="5"/><text x="90" y="50" font-family="Impact, Arial, sans-serif" font-weight="900" font-size="32" fill="#fadb14" text-anchor="middle" letter-spacing="4">OOTD</text></svg>`
        )}`
      },
      {
        label: 'SWEET',
        content: `data:image/svg+xml;utf8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="84" viewBox="0 0 200 84"><rect x="6" y="12" width="188" height="60" rx="30" fill="#fff0f6" stroke="#ff85c0" stroke-width="4" stroke-dasharray="8 5"/><text x="100" y="51" font-family="Georgia, serif" font-weight="bold" font-size="28" fill="#eb2f96" text-anchor="middle">✿ SWEET ✿</text></svg>`
        )}`
      },
      {
        label: 'VLOG',
        content: `data:image/svg+xml;utf8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80"><rect x="6" y="12" width="188" height="56" rx="10" fill="#000000" fill-opacity="0.78" stroke="#ffffff" stroke-width="3"/><circle cx="38" cy="40" r="9" fill="#ff4d4f"/><text x="114" y="49" font-family="Arial, sans-serif" font-weight="800" font-size="26" fill="#ffffff" text-anchor="middle" letter-spacing="3">REC · VLOG</text></svg>`
        )}`
      },
      {
        label: '胶带粉',
        content: `data:image/svg+xml;utf8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="64" viewBox="0 0 220 64"><polygon points="12,8 208,12 202,56 6,52" fill="#ffadd2" fill-opacity="0.82"/><line x1="20" y1="24" x2="196" y2="27" stroke="#ffffff" stroke-width="2" stroke-dasharray="6 6"/><line x1="18" y1="40" x2="194" y2="43" stroke="#ffffff" stroke-width="2" stroke-dasharray="6 6"/></svg>`
        )}`
      },
      {
        label: '复古邮戳',
        content: `data:image/svg+xml;utf8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140" viewBox="0 0 140 140"><circle cx="70" cy="70" r="60" fill="none" stroke="#ef4444" stroke-width="4" stroke-dasharray="10 4"/><circle cx="70" cy="70" r="46" fill="none" stroke="#ef4444" stroke-width="2"/><text x="70" y="64" font-family="serif" font-weight="bold" font-size="18" fill="#ef4444" text-anchor="middle">MEMORY</text><text x="70" y="88" font-family="monospace" font-size="15" fill="#ef4444" text-anchor="middle">LIMITED</text></svg>`
        )}`
      }
    ]
  }
];

export const FONT_OPTIONS = [
  { label: '系统黑体', value: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif' },
  { label: '文艺宋体', value: '"Songti SC", "SimSun", Georgia, serif' },
  { label: '手写楷体', value: '"Kaiti SC", "KaiTi", cursive, serif' },
  { label: '现代圆体', value: '"YouYuan", "Arial Rounded MT Bold", sans-serif' },
  { label: '胶片等宽', value: '"Courier New", ui-monospace, monospace' },
  { label: '杂志粗黑', value: 'Impact, "Arial Black", "PingFang SC", sans-serif' }
];
