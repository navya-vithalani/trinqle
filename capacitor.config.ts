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
      backgroundColor: '#faf5eb',
      showSpinner: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_trinqle',
      iconColor: '#9a3412',
    },
  },
}

export default config
