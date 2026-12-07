import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

export async function initNativeShell(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // Ignore on platforms where StatusBar isn't available
  }
}

export async function triggerLightHaptic(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Ignore
  }
}

export async function saveOrShareCanvasImage(
  canvas: HTMLCanvasElement,
  filenamePrefix = '亚乐修图',
  format: 'jpeg' | 'png' = 'jpeg'
): Promise<{ method: 'native-share' | 'web-share' | 'download'; dataUrl: string }> {
  const timestamp = new Date()
    .toISOString()
    .replace(/[-:T]/g, '')
    .slice(0, 14);
  const ext = format === 'png' ? 'png' : 'jpg';
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const fileName = `${filenamePrefix}_${timestamp}.${ext}`;
  const dataUrl =
    format === 'png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.96);

  // 1. Native Capacitor iOS App: write to Cache and open native iOS Share Sheet ("存储图像" -> 系统相册)
  if (Capacitor.isNativePlatform()) {
    try {
      const base64Data = dataUrl.split(',')[1];
      const written = await Filesystem.writeFile({
        path: fileName,
        data: base64Data,
        directory: Directory.Cache
      });
      await Share.share({
        title: '保存修图作品',
        files: [written.uri]
      });
      return { method: 'native-share', dataUrl };
    } catch (err) {
      console.warn('Capacitor share cancelled or failed, falling back:', err);
    }
  }

  // 2. iOS Safari / PWA Web Share Level 2 with File object
  try {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mime, format === 'png' ? undefined : 0.96)
    );
    if (blob && typeof navigator !== 'undefined' && navigator.canShare) {
      const file = new File([blob], fileName, { type: mime });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: '亚乐修图作品'
        });
        return { method: 'web-share', dataUrl };
      }
    }
  } catch (err) {
    // User dismissed share sheet or desktop browser doesn't prefer share
    if ((err as Error)?.name === 'AbortError') {
      return { method: 'web-share', dataUrl };
    }
  }

  // 3. Standard browser download (Windows / Desktop / Fallback)
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return { method: 'download', dataUrl };
}
