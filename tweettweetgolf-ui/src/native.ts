import { Capacitor } from "@capacitor/core";

/** True inside the iOS (later Android) app built with Capacitor; false in the PWA/browser. */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();
