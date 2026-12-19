import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.matter.entry',
  appName: '拼搭台',
  webDir: 'dist',
  server: { androidScheme: 'http', cleartext: true },
  android: { allowMixedContent: true }
};

export default config;
