# RITMON — Android APK & Google Play Store Launch Guide

Your RITMON project is now configured as a native **Android Capacitor App** (`com.dlicom.ritmon`) with automatic **GitHub Actions Cloud Builds** (0 GB Android Studio needed on your PC!).

---

## 1. Download Your Android APK Right Now (Phone Testing)

1. Open your GitHub repo: `https://github.com/promanas0/Ritmon/actions`
2. Click the latest **"Build RITMON Android APK & Play Store AAB"** workflow run (wait ~3 minutes for green checkmark).
3. Scroll down to **Artifacts** and download **`ritmon-android-apk`**.
4. Unzip it to get **`app-debug.apk`**, transfer it to your Android phone, and install!

---

## 2. Live Render Backend Connected Automatically

The Android APK & Play Store AAB are already configured to connect directly to **`https://ritmon.onrender.com`**.
If you ever move the server to a different URL, you can override it without editing code by adding a GitHub Repository Variable (`Settings → Secrets and variables → Actions → Variables`):
- **Name:** `VITE_API_URL`
- **Value:** `https://your-new-server-url.onrender.com`

---

## 3. Sign Your Play Store `.aab` (One-Time Keystore Setup)

Google Play Store requires every `.aab` to be cryptographically signed with your personal Release Keystore.

### Step A: Generate Your Keystore Once (PowerShell on your PC)
```powershell
keytool -genkeypair -v -keystore ritmon-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias ritmon
```
> **IMPORTANT:** Keep `ritmon-release.jks` and your passwords backed up safely (Google Drive / USB). Never commit `.jks` to GitHub!

### Step B: Convert Keystore to Base64
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("ritmon-release.jks")) | Set-Clipboard
```

### Step C: Add 4 Secrets in GitHub (`Settings → Secrets and variables → Actions → Secrets`)
- `RITMON_KEYSTORE_BASE64` → Paste clipboard contents from Step B
- `RITMON_KEYSTORE_PASSWORD` → Your keystore password
- `RITMON_KEY_ALIAS` → `ritmon`
- `RITMON_KEY_PASSWORD` → Your key password

Now re-run **"Build RITMON Android APK & Play Store AAB"** in GitHub Actions → download **`ritmon-playstore-aab`** → you now have a **Play-Store-ready signed `app-release.aab`**!

---

## 4. Google Play Console Checklist (Already Built Into RITMON!)

- **Package ID:** `com.dlicom.ritmon`
- **Fullscreen Immersive Landscape:** Enabled automatically (`sensorLandscape` + hidden system bars).
- **Privacy Policy URL:** `https://<your-vercel-domain>/privacy.html` (already live in `client/public/privacy.html`).
- **In-App Account Deletion:** Built into **Lobby → Settings → Delete Account Permanently** (Play Store mandatory compliance).
- **App Icon & Splash Screen:** Generated automatically across all Android densities (`mdpi`–`xxxhdpi`).
