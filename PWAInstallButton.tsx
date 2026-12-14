import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, MonitorDown, PackageCheck, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { triggerDownload } from '../utils/pdfEngine';

const ANDROID_WORKFLOW_YAML = `name: Build Signet PDF Pro Android APK

on:
  push:
    branches:
      - main
      - master
  workflow_dispatch:

jobs:
  build-apk:
    name: Build Android APK
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '24'
          cache: 'npm'

      - name: Set up Java 21
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Set up Android SDK
        uses: android-actions/setup-android@v3

      - name: Install Android SDK platform & build tools
        run: |
          yes | sdkmanager --licenses > /dev/null 2>&1 || true
          sdkmanager "platforms;android-37" "build-tools;37.0.0" "platform-tools" || sdkmanager "platforms;android-36" "build-tools;36.0.0" "platform-tools" || true

      - name: Install npm dependencies
        run: npm ci || npm install

      - name: Build web bundle
        run: npm run build

      - name: Generate and configure Capacitor Android project
        run: |
          if [ ! -d "android" ]; then
            npx cap add android
          fi
          node scripts/configure-android-pdf.mjs
          npx cap sync android

      - name: Build debug APK
        working-directory: android
        run: |
          chmod +x gradlew
          ./gradlew assembleDebug --no-daemon

      - name: Upload Signet PDF Pro APK
        uses: actions/upload-artifact@v4
        with:
          name: Signet-PDF-Pro-Android-APK
          path: android/app/build/outputs/apk/debug/app-debug.apk
          if-no-files-found: error`;

export function triggerSignetInstall() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('signet-trigger-install'));
  }
}

export async function downloadCloudflarePagesZip(): Promise<boolean> {
  try {
    const res = await fetch('/signet-pdf-pro-cloudflare-pages.zip', { cache: 'no-store' });
    if (!res.ok) return false;
    const blob = await res.blob();
    triggerDownload(blob, 'signet-pdf-pro-cloudflare-pages.zip', 'application/zip');
    return true;
  } catch {
    return false;
  }
}

export async function downloadGitHubSourceZip(): Promise<boolean> {
  try {
    const res = await fetch('/signet-pdf-pro-complete-github-source.zip', { cache: 'no-store' });
    if (!res.ok) return false;
    const blob = await res.blob();
    triggerDownload(blob, 'signet-pdf-pro-complete-github-source.zip', 'application/zip');
    return true;
  } catch {
    return false;
  }
}

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [inIframe, setInIframe] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedYaml, setCopiedYaml] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadingSourceZip, setDownloadingSourceZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [sourceZipError, setSourceZipError] = useState<string | null>(null);
  const urlInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      setInIframe(window.self !== window.top);
    } catch {
      setInIframe(true);
    }
  }, []);

  const handleClick = useCallback(async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
    } else {
      setShowGuide(true);
    }
  }, [isInstallable, install]);

  useEffect(() => {
    const onExternalTrigger = () => {
      void handleClick();
    };
    window.addEventListener('signet-trigger-install', onExternalTrigger);
    return () => window.removeEventListener('signet-trigger-install', onExternalTrigger);
  }, [handleClick]);

  const isNativeAndroid =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { SignetAndroidBridge?: unknown }).SignetAndroidBridge);

  if (isInstalled || isNativeAndroid) {
    return null;
  }

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  const handleCopyUrl = async () => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(standaloneUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && urlInputRef.current) {
      try {
        urlInputRef.current.focus();
        urlInputRef.current.select();
        urlInputRef.current.setSelectionRange(0, standaloneUrl.length);
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }

    if (urlInputRef.current) {
      urlInputRef.current.focus();
      urlInputRef.current.select();
    }

    if (copied) {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    }
  };

  const handleDownloadZip = async () => {
    setZipError(null);
    setDownloadingZip(true);
    const ok = await downloadCloudflarePagesZip();
    setDownloadingZip(false);
    if (!ok) {
      setZipError('Could not download deployment ZIP. Please try again.');
    }
  };

  const handleDownloadSourceZip = async () => {
    setSourceZipError(null);
    setDownloadingSourceZip(true);
    const ok = await downloadGitHubSourceZip();
    setDownloadingSourceZip(false);
    if (!ok) {
      setSourceZipError('Could not download GitHub source ZIP. Please try again.');
    }
  };

  const handleCopyYaml = async () => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(ANDROID_WORKFLOW_YAML);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = ANDROID_WORKFLOW_YAML;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedYaml(true);
      setTimeout(() => setCopiedYaml(false), 2500);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={
          isInstallable
            ? 'Install Signet PDF Pro directly on this device'
            : 'Open Signet PDF Pro install & Cloudflare Pages ZIP'
        }
        className="px-2.5 sm:px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-colors"
      >
        <MonitorDown className="w-3.5 h-3.5 shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onMouseDown={() => setShowGuide(false)}
        >
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Install &amp; Deploy Signet PDF Pro
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Download the ready-to-upload Cloudflare Pages ZIP or install as a desktop/mobile app.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700 dark:text-slate-300 overflow-y-auto studio-scroll">
              <div className="p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                      Direct Upload ZIP for Cloudflare Pages
                    </h3>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                      Contains all built static files (<code className="font-mono">index.html</code>, <code className="font-mono">assets/</code>, <code className="font-mono">sw.js</code>, <code className="font-mono">manifest.webmanifest</code>, icons, <code className="font-mono">_headers</code>, <code className="font-mono">_redirects</code>). Go to <strong>Cloudflare Dashboard → Workers &amp; Pages → Create → Pages → Upload assets</strong> and drop this ZIP.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    disabled={downloadingZip}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold shadow-xs disabled:opacity-60 whitespace-nowrap"
                  >
                    <PackageCheck className="w-4 h-4" />
                    {downloadingZip ? 'Preparing ZIP...' : 'Download Cloudflare Pages ZIP'}
                  </button>
                  {zipError && <span className="text-red-600 font-medium">{zipError}</span>}
                </div>
              </div>

              {inIframe ? (
                <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-amber-950 dark:text-amber-200 space-y-2.5">
                  <p className="leading-relaxed">
                    <strong>Embedded preview detected:</strong> Browsers block app installation inside preview frames. Once you open the standalone URL (or your Cloudflare Pages site) in its own tab, <strong>Install App</strong> triggers the one-click browser installer.
                  </p>
                  <input
                    ref={urlInputRef}
                    type="text"
                    readOnly
                    value={standaloneUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full px-2.5 py-1.5 rounded border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={standaloneUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 text-white font-semibold hover:bg-slate-800 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open in New Tab
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-medium hover:bg-amber-100/50 whitespace-nowrap"
                    >
                      {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedUrl ? 'Copied URL' : 'Copy App URL'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Install directly from your browser
                  </p>
                  <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                    <strong>Chrome / Edge:</strong> Click the install icon in the address bar, or open <strong>⋮</strong> → <strong>Cast, save, and share</strong> → <strong>Install page as app...</strong><br />
                    <strong>Mac Safari:</strong> <strong>File</strong> → <strong>Add to Dock...</strong><br />
                    <strong>iPhone / iPad Safari:</strong> Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.
                  </p>
                </div>
              )}

              <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/25 space-y-2.5">
                <div>
                  <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    Standalone Android App (.apk) — Opens Like Adobe Reader
                  </h3>
                  <p className="leading-relaxed text-slate-600 dark:text-slate-300 mt-1">
                    Builds a native Android <code className="font-mono">.apk</code> that never opens Chrome and handles Android <strong>Open with → Signet PDF Pro → Always</strong>:<br />
                    1. Download the <strong>GitHub Source ZIP</strong> below and unzip it.<br />
                    2. Upload all files to GitHub (if <code className="font-mono">.github</code> is hidden on your computer, click <strong>Add file → Create new file</strong> on GitHub, name it <code className="font-mono">.github/workflows/build-android-apk.yml</code>, and paste using <strong>Copy Workflow YAML</strong>).<br />
                    3. Open <strong>GitHub → Actions → Build Signet PDF Pro Android APK</strong> and download <strong>Signet-PDF-Pro-Android-APK</strong> (<code className="font-mono">app-debug.apk</code>).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadSourceZip}
                    disabled={downloadingSourceZip}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold shadow-xs disabled:opacity-60 whitespace-nowrap"
                  >
                    <PackageCheck className="w-4 h-4" />
                    {downloadingSourceZip ? 'Preparing Source ZIP...' : 'Download GitHub Source ZIP'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyYaml}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-medium hover:bg-emerald-100/50 whitespace-nowrap"
                  >
                    {copiedYaml ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedYaml ? 'Copied Workflow YAML' : 'Copy Workflow YAML'}
                  </button>
                  {sourceZipError && <span className="text-red-600 font-medium">{sourceZipError}</span>}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Set as Default PDF App on Desktop (Chrome / Edge PWA)
                </h3>
                <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                  Signet PDF Pro is configured to open <code className="font-mono">.pdf</code> files directly from your computer:<br />
                  <strong>Windows 11 / 10:</strong> Right-click any <code className="font-mono">.pdf</code> file → <strong>Open with</strong> → <strong>Choose another app</strong> → select <strong>Signet PDF Pro</strong> → click <strong>Always</strong>.<br />
                  <strong>macOS:</strong> Right-click any <code className="font-mono">.pdf</code> → <strong>Get Info</strong> → under <strong>Open with</strong> pick <strong>Signet PDF Pro</strong> → click <strong>Change All...</strong>
                </p>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
