import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.sqeptix.trinqle',
  appName: 'Trinqle',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2500,
      launchAutoHide: false,
      backgroundColor: '#fff3f6',
      showSpinner: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_trinqle',
      iconColor: '#e0678f',
    },
  },
}

export default config
