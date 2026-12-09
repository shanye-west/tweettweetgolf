import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Native iOS shell around the same React app the PWA serves. `npm run ios`
 * builds the web app, copies it into ios/, and opens Xcode. The PWA on
 * Firebase Hosting is unaffected.
 */
const config: CapacitorConfig = {
  // Must be unique across all of Apple. If Xcode says it's taken when you
  // first sign with your Personal Team, change it here and in Xcode.
  appId: "com.tweettweetgolf.app",
  appName: "Tweet Tweet Golf",
  webDir: "dist",
  ios: {
    // Let the web layout handle the notch/home indicator via env(safe-area-inset-*).
    contentInset: "never",
    backgroundColor: "#10243A",
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: "#10243A",
      showSpinner: false,
    },
    FirebaseMessaging: {
      // Show the banner even while the app is open.
      presentationOptions: ["badge", "sound", "alert"],
    },
    StatusBar: {
      // "DARK" = light text, for the navy header.
      style: "DARK",
      overlaysWebView: true,
    },
  },
};

export default config;
