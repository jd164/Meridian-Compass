# Meridian Compass

<p align="center">
  <strong>A precision horological compass, 3D AR optical sighting camera, and dual-axis spirit level built as an offline-first Progressive Web App (PWA).</strong>
  <br />
  <em>Engineered specifically for Samsung Galaxy devices (One UI, Samsung Internet & Chrome), desktop, and modern mobile browsers.</em>
</p>

<p align="center">
  <img src="public/pwa-512x512.png" alt="Meridian Compass Icon" width="128" height="128" />
</p>

<p align="center">
  <a href="#key-features">Key Features</a> •
  <a href="#sensor-architecture--math">Sensor Architecture</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#pwa-installation--samsung-one-ui">Samsung Installation</a> •
  <a href="#building-a-native-android-apk">Build APK</a> •
  <a href="#browser-compatibility">Compatibility</a> •
  <a href="#tech-stack">Tech Stack</a>
</p>

---

## Overview
<img width="572" height="772" alt="165353" src="https://github.com/user-attachments/assets/f8fc67c3-721e-4350-bbd8-f7830ee0d5ad" />

**Meridian Compass** brings the minimalist precision horology of Huawei's renowned Compass (EMUI / HarmonyOS) directly to Samsung Galaxy smartphones without relying on proprietary Huawei framework binaries (`com.huawei.compass`). 

Built with the mathematical rigor and orientation state-machine of [Kr0oked/Compass](https://github.com/Kr0oked/Compass), Meridian Compass features full **3D quaternion sensor fusion**, **offline World Magnetic Model 2025–2030 (WMM2025) True North**, **gimbal-lock-free optical AR sighting**, an **independent 2D/1D spirit level**, and an imperative **60fps `requestAnimationFrame` render engine** that completely bypasses React virtual DOM overhead during device motion.

---

## Key Features

### 1. Precision Horological Compass
- **360° Graduated Dial**: Crisp vector dial with 180 tick marks, cardinal indicators (`N`, `E`, `S`, `W`), and 30° numeric markers.
- **Shortest-Path Circular Smoothing**: Continuous unwrapped angle tracking prevents erratic 359° ↔ 0° visual snapping.
- **Tap-to-Lock Course & Deviation Arc**: Tap anywhere on the dial to lock your current heading. As you deviate, a signature **Course Blue (`#0A59F7`)** arc dynamically spans the difference with live turn direction (`Locked 248° · 14° Turn R`).
- **True North & Offline Magnetic Declination**: Automatically computes geomagnetic variation and expected field strength (µT) via bundled WMM2025 (`magvar`) from live GPS coordinates without internet access.
- **Integrated Center Spirit Level**: Two concentric crosshair rings at the dial center track surface horizontality, snapping green with haptic feedback when level within `±1.0°`.

### 2. Tilt-Upright AR Optical Viewfinder
- **Gimbal-Lock-Free Optical Tracking**: Calculates camera orientation by projecting the device rear-camera optical axis `(0, 0, -1)` onto the Earth horizontal plane from a 3×3 ENU rotation matrix, preventing the Euler-angle gimbal instability common in web compasses.
- **Auto-Tilt Transition**: Automatically triggers camera sighting when tilted upright past `70°` (with hysteresis exit below `52°`), or manually toggled via the bottom navigation bar.
- **Sighting HUD**: Overlays a continuous 60fps sliding azimuth tape, a 3D pitch/horizon reticle, target bearing chevrons, and GPS coordinates directly over the live rear camera (`facingMode: 'environment'`).
- **Synthetic Horizon Fallback**: Gracefully renders a calibrated virtual horizon grid if camera permissions are unavailable or denied.

### 3. Dedicated 2D/1D Spirit Level (Nível)
- **2D Bullseye Surface Mode (Flat)**: Concentric rings calibrated for `10°`, `20°`, and `30°` with dual bubble discs and independent `Roll (X)` and `Pitch (Y)` readouts. Snaps green with a tactile pulse when level within `±0.6°`.
- **1D Edge / Wall Clinometer (Vertical)**: Automatically shifts when standing the phone on edge (tilt `≥ 58°`) to display a rotating horizon vial for hanging picture frames, aligning shelves, or checking wall plumbness (`0°` level and `90°` vertical plumb detents).
- **Relative Zero (Tare)**: Set any current slope as `0.0°` to measure angles relative to another surface.
- **Hold Reading**: Freeze the current measurement on-screen to read in awkward or obstructed spaces.

### 4. Field Reliability & Battery Optimization
- **Screen Wake Lock API**: Keeps your Samsung AMOLED display awake while navigating via `navigator.wakeLock`, re-acquiring seamlessly when returning to the tab.
- **Zero-Thrash 60fps Engine**: Sensor updates stream directly into mutable refs and mutate SVG transforms and DOM text nodes inside a single `requestAnimationFrame` loop, eliminating battery-draining React re-renders.
- **Figure-8 Motion Guide & Stability Heuristic**: Vector animated `∞` motion diagram paired with a circular-variance stability meter (`Stable`, `Moderate Drift`, `High Interference`) debounced at 1 second to reject transient accuracy blips.
- **Bundled Offline Typography**: Includes `@fontsource/plus-jakarta-sans` and `@fontsource/jetbrains-mono` locally in the bundle, guaranteeing perfect typography on cold offline boots in remote areas.
- **Desktop Sensor Simulator**: When running on a laptop or desktop without hardware magnetometers, a collapsible simulator drawer allows testing heading, pitch, roll, and magnetic interference.

---

## Sensor Architecture & Math

Meridian Compass ports and extends the orientation pipeline validated in [Kr0oked/Compass](https://github.com/Kr0oked/Compass):

```text
┌────────────────────────────────────────────────────────┐
│                   Hardware Sensors                     │
│  AbsoluteOrientationSensor  /  DeviceOrientationEvent  │
│  (Unit Quaternion [qx,qy,qz,qw] or Z-X'-Y'' Euler)     │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│             3×3 Rotation Matrix (ENU)                  │
│       quaternionToMat3()  /  eulerToMat3()             │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│      Display Remapping (SensorManager Equivalent)      │
│          remapRotationMatrixForDisplay()               │
│          Compensates for screen.orientation.angle      │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│      3-Regime Hysteresis & Reliability Classifier      │
│  • ROSE (Flat Dial):      Tilt < 70° (exit > 52°)      │
│  • SIGHTING (AR Camera):  Tilt > 70° (exit < 52°)      │
│  • HINT (Face Down):      Tilt > 130° (exit < 110°)    │
│  • Reliability Gate:      Horizontal norm ≥ 0.30       │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│          Imperative 60fps rAF Render Engine            │
│  • SVG Dial Transform:     rotate(-unwrappedDialDeg)   │
│  • AR Azimuth Tape:        translate3d(-heading * px)  │
│  • Spirit Level Bubble:    translate3d(dx, dy, 0)      │
│  • WMM2025 Declination:    True North offset           │
└────────────────────────────────────────────────────────┘
```

### Mathematical Formulas
1. **Flat Azimuth (Screen +Y Axis)**:
   $$\text{Azimuth} = \text{atan2}(R[1], R[4]) \pmod{360^{\circ}}$$
2. **Upright AR Sighting (Rear Camera Axis $-Z$)**:
   $$\text{Sighting Bearing} = \text{atan2}(-R[2], -R[5]) \pmod{360^{\circ}}$$
3. **Screen-Normal Tilt Angle from Zenith**:
   $$\text{Tilt} = \arccos(\text{clamp}(R[8], -1, 1))$$
4. **Roll Angle**:
   $$\text{Roll} = \text{atan2}(-R[6], R[8])$$
5. **Magnetic Field Strength Smoothing (µT)**:
   $$B_{t} = B_{t-1} + 0.25 \times (\sqrt{x^2 + y^2 + z^2} - B_{t-1})$$

---

## Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or later)
- npm, yarn, or pnpm

### Installation & Local Run
```bash
# Clone the repository
git clone https://github.com/jd164/Meridian-Compass.git
cd Meridian-Compass

# Install dependencies
npm install

# Start local development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

> [!NOTE]
> Physical device sensors (`AbsoluteOrientationSensor`, `getUserMedia` rear camera, `WakeLock`, and Geolocation) require a **secure context (`https://` or `localhost`)**. When testing on a physical phone on your local network, run with an HTTPS proxy or deploy to a secure host.

### Production Build
```bash
# Build production bundle with PWA service worker
npm run build

# Preview production build locally
npm run preview
```

---

## PWA Installation & Samsung One UI

Meridian Compass is fully compliant with modern Progressive Web App (PWA) standards (`display: standalone`, `orientation: portrait`, maskable icons, and Workbox offline precaching).

### On Samsung Galaxy (Samsung Internet)
1. Open the app URL in **Samsung Internet**.
2. Tap the **Menu icon (`☰`)** in the bottom right corner.
3. Select **Add page to** → **Home screen**.
4. The app installs as a native-looking, standalone app in your Samsung App Drawer and One UI Home Screen.

### On Samsung Galaxy (Google Chrome)
1. Open the app URL in **Chrome**.
2. Tap the **Install** button directly in the top header, or tap **Menu (`⋮`)** → **Install application**.
3. Confirm installation. The app will launch in full-screen standalone mode without any browser address bar.

---

## Building a Native Android APK

If you prefer distributing a standalone `.apk` file instead of using the browser PWA installation:

### Option A: Using PWABuilder (No Android Studio required)
1. Deploy this repository to a public HTTPS URL (e.g. [Cloudflare Pages](https://pages.cloudflare.com/), [Vercel](https://vercel.com/), or [Netlify](https://www.netlify.com/)).
2. Visit [pwabuilder.com](https://www.pwabuilder.com/).
3. Enter your deployed URL and click **Start**.
4. Click **Package for Stores** → **Android**.
5. Download the generated signed or unsigned `.apk` / `.aab` package and sideload it directly onto your Samsung Galaxy.

### Option B: Using Capacitor (Full Native Wrapper)
```bash
# Install Capacitor core & CLI
npm install @capacitor/core
npm install -D @capacitor/cli @capacitor/android

# Initialize Capacitor project
npx cap init "Meridian Compass" com.meridian.compass --web-dir dist

# Build the web assets
npm run build

# Add the native Android project
npx cap add android
npx cap sync

# Open in Android Studio to build APK
npx cap open android
```
In Android Studio, click **Build → Build Bundle(s) / APK(s) → Build APK(s)** to generate `app-debug.apk`.

---

## Browser Compatibility

| Platform / Browser | Compass Dial | 3D Upright AR | Spirit Level | True North (WMM2025) | Screen Wake Lock | Standalone PWA |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Samsung Internet** | Full (60fps) | Full (Camera) | Full (2D/1D) | Full (Offline) | Supported | Yes (One UI) |
| **Google Chrome (Android)** | Full (60fps) | Full (Camera) | Full (2D/1D) | Full (Offline) | Supported | Yes (WebAPK) |
| **Firefox (Android)** | Full (Fallback) | Full (Camera) | Full (2D/1D) | Full (Offline) | Supported | Yes |
| **Safari (iOS 15+)** | Full (WebKit) | Full (Camera) | Full (2D/1D) | Full (Offline) | Supported (16.4+) | Yes (Add to Home) |
| **Desktop Browsers** | Simulator | Horizon Grid | Simulator | Full (Offline) | Supported | Yes |

---

## Tech Stack

- **Framework**: [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Bundler & Tooling**: [Vite 8](https://vite.dev/) + [vite-plugin-pwa](https://vite-pwa-org.netlify.app/)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/) with custom `@custom-variant dark` support
- **Geomagnetic Model**: [magvar](https://www.npmjs.com/package/magvar) (World Magnetic Model 2025–2030)
- **Typography**: `@fontsource/plus-jakarta-sans` & `@fontsource/jetbrains-mono`
- **Icons**: [Lucide React](https://lucide.dev/)
- **PWA Capabilities**: Service Worker precaching, Web App Manifest, Screen Wake Lock API, Web Geolocation API, MediaDevices Camera API, Vibration API

---

## Privacy & Offline Guarantee

- **Zero Tracking**: No analytics, telemetry trackers, or external logging.
- **100% Client-Side**: All sensor calculations, geomagnetic modeling, and camera streams run exclusively on your device.
- **Full Offline Capability**: All application code, fonts, models, and assets are cached by the Service Worker for reliable off-grid wilderness operation.

---

## Credits & Acknowledgements

- **UI & Horological Inspiration**: Huawei EMUI / HarmonyOS native Compass.
- **Sensor Math & Architecture**: Grounded in the open-source rotation-matrix and regime-hysteresis algorithms of [Kr0oked/Compass](https://github.com/Kr0oked/Compass) by Philipp Bobek.
- **Geomagnetic Field Model**: World Magnetic Model (WMM2025) by NOAA / NCEI & British Geological Survey.

---

## License

This project is licensed under the [MIT License](LICENSE).
