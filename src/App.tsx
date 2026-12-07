import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eraser,
  Image as ImageIcon,
  LayoutGrid,
  Scissors,
  ShieldCheck,
  Sparkles,
  Wand2,
  Zap
} from 'lucide-react';
import { CollageStudio } from './components/CollageStudio';
import { PhotoEditor } from './components/PhotoEditor';
import { AppScreenMode, MainTabId } from './types/editor';
import { initNativeShell, triggerLightHaptic } from './utils/nativeBridge';
import { createDemoPortraitDataUrl } from './utils/samplePhotos';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<AppScreenMode>('home');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [editorInitialTab, setEditorInitialTab] = useState<MainTabId>('adjust');

  const albumInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pendingTabRef = useRef<MainTabId>('adjust');

  useEffect(() => {
    initNativeShell();
  }, []);

  const openPhotoPicker = (targetTab: MainTabId) => {
    pendingTabRef.current = targetTab;
    albumInputRef.current?.click();
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoDataUrl(reader.result as string);
      setEditorInitialTab(pendingTabRef.current);
      setScreen('editor');
      triggerLightHaptic();
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleStartDemo = () => {
    const demoUrl = createDemoPortraitDataUrl();
    setPhotoDataUrl(demoUrl);
    setEditorInitialTab('sculpt');
    setScreen('editor');
    triggerLightHaptic();
  };

  if (screen === 'editor' && photoDataUrl) {
    return (
      <PhotoEditor
        sourceDataUrl={photoDataUrl}
        initialTab={editorInitialTab}
        onBack={() => setScreen('home')}
      />
    );
  }

  if (screen === 'collage') {
    return (
      <CollageStudio
        onBack={() => setScreen('home')}
        onSendToEditor={(collageUrl) => {
          setPhotoDataUrl(collageUrl);
          setEditorInitialTab('filter');
          setScreen('editor');
        }}
      />
    );
  }

  return (
    <div className="home-screen">
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileSelected}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleFileSelected}
      />

      <div className="brand-hero">
        <div className="brand-badge">
          <Sparkles size={13} /> YALE PHOTO STUDIO · 私人定制版
        </div>
        <h1 className="brand-title">亚乐修图</h1>
        <p className="brand-subtitle">
          全套 WebGL2 调色、19 点手动捏脸、离线 AI 抠图换底、智能消除笔与超清修复工坊
        </p>
      </div>

      {/* Main CTA: Pick Photo */}
      <button
        className="hero-primary-card"
        onClick={() => openPhotoPicker('adjust')}
      >
        <div>
          <div style={{ fontSize: 21, fontWeight: 800, marginBottom: 5 }}>
            导入照片修图
          </div>
          <div style={{ fontSize: 12.5, opacity: 0.9 }}>
            构图 · 16项调色 · 8通道HSL · 滤镜 · 涂鸦贴纸
          </div>
        </div>
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 16,
            background: 'rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <ImageIcon size={26} />
        </div>
      </button>

      {/* Secondary Quick Feature Grid */}
      <div className="feature-grid">
        <button
          className="feature-card"
          onClick={() => openPhotoPicker('beauty')}
        >
          <div
            className="feature-icon-wrap"
            style={{ background: 'rgba(255, 94, 156, 0.16)', color: '#ff7eb3' }}
          >
            <Wand2 size={21} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>人像美颜捏脸</div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
              19点手动捏脸 · 磨皮瘦脸 · 祛痘
            </div>
          </div>
        </button>

        <button
          className="feature-card"
          onClick={() => {
            setScreen('collage');
            triggerLightHaptic();
          }}
        >
          <div
            className="feature-icon-wrap"
            style={{ background: 'rgba(168, 85, 247, 0.16)', color: '#c084fc' }}
          >
            <LayoutGrid size={21} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>多图拼图工坊</div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
              2~9宫格海报 · 圆角间距自定义
            </div>
          </div>
        </button>

        <button
          className="feature-card"
          onClick={() => openPhotoPicker('aiCutout')}
        >
          <div
            className="feature-icon-wrap"
            style={{ background: 'rgba(52, 211, 153, 0.16)', color: '#34d399' }}
          >
            <Scissors size={21} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>AI 抠图证件照</div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
              一键人像/万物抠图 · 换底描边
            </div>
          </div>
        </button>

        <button
          className="feature-card"
          onClick={() => openPhotoPicker('aiErase')}
        >
          <div
            className="feature-icon-wrap"
            style={{ background: 'rgba(251, 113, 133, 0.16)', color: '#fb7185' }}
          >
            <Eraser size={21} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>AI 智能消除笔</div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
              涂抹去路人 · 电线杂物无痕消除
            </div>
          </div>
        </button>

        <button
          className="feature-card"
          onClick={() => openPhotoPicker('aiEnhance')}
        >
          <div
            className="feature-icon-wrap"
            style={{ background: 'rgba(99, 102, 241, 0.16)', color: '#818cf8' }}
          >
            <Zap size={21} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>画质与老照片修复</div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
              2×超分 · 去雾去黄 · 黑白上色
            </div>
          </div>
        </button>

        <button
          className="feature-card"
          onClick={() => {
            pendingTabRef.current = 'beauty';
            cameraInputRef.current?.click();
          }}
        >
          <div
            className="feature-icon-wrap"
            style={{ background: 'rgba(56, 189, 248, 0.16)', color: '#38bdf8' }}
          >
            <Camera size={21} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>相机实拍直修</div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
              调用手机镜头拍摄即刻精修
            </div>
          </div>
        </button>

        <button className="feature-card" onClick={handleStartDemo}>
          <div
            className="feature-icon-wrap"
            style={{ background: 'rgba(250, 204, 21, 0.16)', color: '#facc15' }}
          >
            <Sparkles size={21} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>示例样片试玩</div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
              无需选图，一键体验全部功能
            </div>
          </div>
        </button>
      </div>

      {/* Offline & Privacy Note */}
      <div className="capability-section">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            fontSize: 13,
            fontWeight: 700,
            color: '#e2e8f0',
            marginBottom: 6
          }}
        >
          <ShieldCheck size={16} color="#34d399" /> 纯端侧本地引擎 · 零广告零上传
        </div>
        <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.55 }}>
          内置离线 478 点人脸识别模型与 GPU 实时着色器，所有照片均在你自己的 iPhone
          本地内存中完成渲染与无损导出，断网亦可流畅使用。
        </div>
      </div>
    </div>
  );
};

export default App;
