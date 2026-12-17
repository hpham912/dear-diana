// Capacitor config — native folders (ios/, android/) are added later with
// `npx cap add ios` / `npx cap add android`. See README.md.
// Typed as a plain object so the scaffold typechecks before
// @capacitor/cli is installed.
//
// LANDSCAPE LOCK (Hoang, 2026-12-17): Dear Diana is landscape-only.
// Capacitor itself has no orientation field in this config — the lock
// lives in the native projects, so apply BOTH when the folders are
// created (do not skip, or the app will rotate to portrait):
//
//   iOS — ios/App/App/Info.plist:
//     <key>UISupportedInterfaceOrientations</key>
//     <array>
//       <string>UIInterfaceOrientationLandscapeLeft</string>
//       <string>UIInterfaceOrientationLandscapeRight</string>
//     </array>
//     (and the ~ipad variant the same way; remove Portrait entries)
//
//   Android — android/app/src/main/AndroidManifest.xml, on the
//   MainActivity <activity> element:
//     android:screenOrientation="landscape"
//
// Belt-and-braces at runtime once @capacitor/screen-orientation is
// installed: ScreenOrientation.lock({ orientation: 'landscape' }).
// On the web, public/manifest.webmanifest carries
// "orientation": "landscape" and RotateDeviceOverlay covers portrait.
const config = {
  appId: 'org.deardiana.app',
  appName: 'Dear Diana',
  webDir: 'dist',
};

export default config;
