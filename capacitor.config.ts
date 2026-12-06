import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.yale.photoedit',
  appName: '亚乐修图',
  webDir: 'dist',
  backgroundColor: '#09090d',
  ios: {
    contentInset: 'never',
    backgroundColor: '#09090d',
    preferredContentMode: 'mobile'
  }
};

export default config;
