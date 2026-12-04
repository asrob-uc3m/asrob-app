# asrob-app

## 1. Local Web Development

```bash
nvm use
npm install
npm run dev
```

Build and preview the production web bundle locally:

```bash
npm run build
npm run preview
```


## 2. Android (via Docker)

First, download or build the Docker image (only needed once or when `Dockerfile` changes)


**Option A: Pull the pre-built image (Fastest)**

The build environment is hosted privately on the GitHub Container Registry to save time.

1. Create a [GitHub Personal Access Token (Classic)](https://github.com/settings/tokens) and check the `read:packages` scope.
2. Log in to the registry (replace with your username and token):
   ```bash
   echo "YOUR_TOKEN" | docker login ghcr.io -u YOUR_USERNAME --password-stdin
   ```
3. Later on (when you run the compiler), Docker will automatically pull the image.

**Option B: Build locally**

1. Build the Docker compiler image:
    ```bash
    docker compose build
    ```

### 2.1. Android (via Docker): Debug

Compile the debug APK (`android/app/build/outputs/apk/debug/app-debug.apk`):

```bash
docker compose up
```

Install the debug APK onto a USB-connected Android device:

```bash
docker compose run --rm android-builder adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

If fails, possibly you may locally (`sudo apt install android-tools-adb`):

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

More useful debug commands: debug/view live Android device logs:

```bash
docker compose run --rm android-builder adb logcat | grep -i capacitor
```

Even more useful debug commands: Open an interactive shell inside the Android builder container:

```bash
docker compose run --rm android-builder bash
```

### 2.2. Android (via Docker): Release APK

Or compile the release APK (`ls android/app/build/outputs/apk/release/app-release-*.apk`):

```bash
GRADLE_TASK=assembleRelease docker compose up
```

### 2.3. Android (via Docker): Play Store bundle

Or compile the Play Store bundle (`ls android/app/build/outputs/bundle/release/app-release.aab`):

```bash
GRADLE_TASK=bundleRelease docker compose up
```


## 3. How to bump version

E.g. bumping `v0.2.0` to `v0.2.1`,

Manually upgrade `android/app/build.gradle` (required for Google Play):
```json
versionCode 2
versionName "0.2.1"
```

Where:

- versionCode 2 (an integer that must increment by +1 for every APK/AAB uploaded)
- versionName "0.2.1" (the version string shown in Android App Info).

Then bump `package.json` and `package-lock.json`:

```bash
npm version v0.2.1 --no-git-tag-version
```

And finally create the annotated tag on latest commit and push it:

```bash
git tag -a v0.2.1 -m "v0.2.1 - <msg>"
git push origin v0.2.1
```
 