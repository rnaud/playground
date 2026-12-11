# Playground for iPhone and Android

Open this folder in Unity 6000.3.30f1 with iOS Build Support on an Apple Silicon Mac. The entry scene is [Playground](Assets/Playground.unity). Choose a portrait Game view such as 390 × 844 and press Play. The app targets iPhone, portrait, iOS 16 or later, URP and Metal. It works offline.

## First checkout and web game changes

From the repository root, use Node 24 and npm to prepare the local resources.

```sh
npm ci --prefix native/tools
npm test --prefix native/tools
native/tools/unity.sh Smoke
```

The tests rebuild the resources. Repeat them after changing the web sources or the adapters. Generated bundles, Unity imports and Xcode outputs stay outside version control. The builder reads local game files first. For older checkouts missing an experience it reads the snapshot at `c18a5573dc89773eeba52b8e8496286458a1aa1e` from local Git history. A shallow checkout without those game files needs that commit fetched first.

Unity Hub lists the project as **native**. The build scripts default to `/Volumes/Extra/Unity` for the editor, package cache and build outputs. Override `UNITY_ROOT` to move that layout or set `UNITY` to the editor executable, `UPM_CACHE_ROOT` and `PLAYGROUND_OUTPUT` individually. In the original checkout the ignored Library symlink points at Extra. On a new checkout use a separate empty Library folder per project if choosing another external cache. Quit the editor before running Unity in batch mode against the same project.

## Play

Use the arrows beside the page number or the shoulder buttons to switch pages. The left arrow on page 1 goes straight to the adventures on page 3. Exiting a game returns to its page.

| Experience | Controls and scope |
| --- | --- |
| Pebblepaws | Hold to dig, drag to aim or climb, release to glide or bank stars. Visit the burrow, spend gold, collect gifts and resume locally. Uses the web game's rules and pixel art with Unity menus and simpler sound cues. |
| Tandem Rally | Hold to drive. Drag horizontally to steer, up to drift, down to brake. Recover returns you to the circuit. One timed lap with Clover and Pip, with a saved best time. No rivals, items or multiplayer in this build. |
| Murmuration | Drag through the birds to part the flock. Tap the count to cycle between 2,048, 8,192 and 32,768 birds. This is a screen-space adaptation of the density and velocity grid, with a procedural dusk sky. |
| Topple | Choose one of three layouts or drag a fresh path of up to 160 dominoes. Push the first tile, slow down the action, tap a standing tile to nudge it or reset to try again. This port focuses on dominoes. |
| Floodgate | Protect the golden square in Millbrook and Brindle Bridges. Draw levees or channels with a limited earth budget, undo a stroke and start the storm. The square must stay dry, and saving more homes improves the result. Five storms use a smaller 64 × 64 water grid. |
| Chimes | Brush across the rods. Change the breeze, switch among eight tunings or play Echo. Listen to the notes and repeat them in order as the melody grows from three notes to eight. |
| Bramblewick | Use the stick to guide Tansy. Tap A to talk, open chests or strike and X to roll. Find the Wickstone in the Rootwarren and bring it to the shrine. Pause lets you resume or end the run. Progress lasts until you leave. |
| Qanat | Use the stick to explore. A talks, advances dialogue or strikes. X throws fluid. Map opens the journal of rooms and errands. The desert and Vael are both included. Progress saves locally at room transitions and checkpoints. A continues a save on the title screen. Press X twice there to replace it. |

## Android handhelds

Download [Playground-arm64.apk](https://github.com/rnaud/playground/releases/latest/download/Playground-arm64.apk) from [GitHub Releases](https://github.com/rnaud/playground/releases). Open the file on a 64-bit ARM Android device running Android 8 or newer. If prompted, allow installation from the app opening the download. The companion checksum file gives the SHA-256 digest. Install later releases over the existing app to retain saves. Murmuration also needs compute shader support.

The Android player uses landscape orientation. Use the left stick to select, A to confirm and B to go back. Touch controls remain available. Button labels assume the Android Xbox-style layout.

| Experience | Gamepad |
| --- | --- |
| Pebblepaws | Hold A, aim with the stick and release to glide. X opens the collection, Y the burrow, Start pauses. |
| Tandem Rally | Left stick to steer, A to accelerate, X to brake, R1 to drift, Y to recover. A restarts after a lap. |
| Murmuration | Move the stick to part the flock and tap A to change its size. |
| Topple | A pushes or resets. Use Y for a different layout, X to clear, L1 for speed and R1 plus the stick to draw. |
| Floodgate | Hold A and use the stick to draw. X undoes, Y switches tools, R1 starts or retries a storm, L1 changes the map or storm. |
| Chimes | Choose a rod with the stick and ring it with A. X changes wind or leaves Echo, Y starts or repeats Echo, R1 changes tuning. |
| Bramblewick | Stick to move, A to start, talk or strike, X to roll. B or Start pauses. Choose Back to library to end the run. |
| Qanat | Stick to move, A to start, talk or strike, X to throw fluid, Y for the journal. B or Start pauses. Choose Back to library to leave. |

### Building and releasing an APK

Use Unity 6000.3.30f1 with Android Build Support, OpenJDK 17, SDK platform and build tools 36.0.0 and NDK r27c on Apple Silicon. The Android build runs in a disposable copy at `$PLAYGROUND_OUTPUT/AndroidProject`. It requires a private PKCS12 keystore with alias `playground` in `$HOME/.config/playground/android/release.p12` and its password in the adjacent `password` file. Override the directory with `PLAYGROUND_KEY_DIR`. Back up that directory securely. Never commit it or upload it with the APK.

```sh
npm ci --prefix native/tools
native/tools/android.sh
```

This builds and verifies a local `Playground-arm64.apk` in the output folder. It pins the Maven JavaScriptCore binary by SHA-256 and includes the native library notices under `assets/Licenses`. The Android runtime uses [JavaScriptCore for Android](https://github.com/react-native-community/jsc-android-buildscripts) 2026004.0.1 and the NDK C++ shared library.

### Automatic mobile releases

Every push to main starts a separate GitHub Actions run, including web-only changes. GitHub checks the games and scripts. The release Mac polls the queue and processes successful pushes in order, using their exact Git revisions. Keep this Mac online with Extra mounted, Codex running and Xcode signed in. A missing drive or a sleeping Mac delays publication. Credentials stay local. The current Mac checks every 15 minutes via Codex. For unattended uploads, configure the team key and issuer identifiers as `keyID` and `issuerID` in `~/.config/playground/apple.json` or set `ASC_KEY_ID` and `ASC_ISSUER_ID`. The existing private key stays in `~/.appstoreconnect/private_keys/AuthKey_<ID>.p8`.

Use `python3 native/tools/testflight_status.py 2` with the desired build number to check processing errors, state, and internal groups. A successful Xcode delivery can still fail during Apple processing. Both the display name and the bundle name must match the registered name, Arnaud's Playground.

```sh
python3 native/tools/mobile.py check
python3 native/tools/mobile.py release
```

Use `build` and then `publish` for separate verification of the oldest pending revision. Use `--run ID` to require a specific run at the head of the queue. The run number supplies increasing build numbers. The script exports to internal TestFlight only, then publishes the signed APK and checksum under an Android tag keyed by the GitHub run ID. It remembers successful uploads on Extra and skips existing tags. If an upload is interrupted check its receipt in App Store Connect before retrying. Failed game checks can be rerun on GitHub. Review the encryption declaration in PlaygroundBuild before adding networking or cryptography.

## Simulator

```sh
xcrun simctl list devices available
export SIMULATOR_ID="your simulator UDID"
native/tools/unity.sh Simulator
native/tools/simulator.sh
native/tools/review.sh
```

The first command after selecting a simulator exports the ARM64 development project, the next builds and launches it, and the last captures the library and all eight experiences in `$PLAYGROUND_OUTPUT/Review`. The review runs via a development-only environment flag, skips Pebblepaws and Qanat save writes, and relaunches the normal app. It exercises scene loading and scripted gameplay. Check actual touch input, audio, thermal performance and interruptions on a phone.

## Device archive

```sh
export BUILD_NUMBER=1
# Optional overrides for a different App Store Connect record or signing team
# export BUNDLE_ID=com.rnaud.playground
# export TEAM_ID=...
native/tools/unity.sh Device
native/tools/archive.sh
```

This produces a local Release archive in `/Volumes/Extra/Unity/Builds/Playground` by default. The archive script uses an existing matching local development team when unique. It does not request new profiles, upload to Apple or modify a store listing. Keep credentials out of Git. The Xcode project is generated each time. The Unity export script links JavaScriptCore, so use it for new exports.

For a local development IPA, run `native/tools/development-ipa.sh /path/to/Playground.xcarchive`. This export works only on devices covered by the provisioning profile.

For TestFlight, confirm the bundle identifier and app record, increment the build number on subsequent uploads, then open the archive in Xcode Organizer, select **Distribute App** and choose **TestFlight Internal Only**. Distribution requires an enrolled team and appropriate App Store Connect access. Add the processed build to an internal group containing your account.

## How the bridge works

- [GameScript](Assets/Scripts/GameScript.cs) creates one JavaScriptCore context per scripted game using the system framework on Apple platforms and libjsc on Android. The game returns a typed array per frame. Unity consumes it immediately. No WebView, hosted scripts or remote code updates are used.
- [build.mjs](tools/build.mjs) assembles Pebblepaws from the script order in its HTML. [platform.js](tools/platform.js) implements the pixel operations that game uses. The game draws into a small RGBA surface uploaded to a Unity texture. The bridge exposes menu actions and save data separately.
- Tandem Rally uses the original physics and track modules with only the required Three.js math and curve classes in its runtime bundle. The Node exporter runs the model factories offline, mirrors X, and bakes colors and geometry into Unity vertex and index buffers. The frame protocol sends 15 floats per kart. The game includes the source and license notices in the information screen.
- [Flock.compute](Assets/Resources/Flock.compute) clears the grid, accumulates birds and updates velocities. [Wings.shader](Assets/Resources/Wings.shader) reads the GPU buffer directly. The app does not read bird positions back to the CPU.
- [games.mjs](tools/games.mjs) bundles Topple's original path smoothing and placement, Chimes' pendulum solver and tunings, and a survey of two Floodgate towns from the web map generator. Unity handles the domino rigid bodies, chime synthesis and display. [flood.js](tools/flood.js) advances a reduced water simulation with depth-limited transfers across adjacent cells. The mobile ports omit Topple's fracture and replay systems and Floodgate's pumps, sluices and erosion.
- [adventures.mjs](tools/adventures.mjs) packages Bramblewick and Qanat using their original game loops, level data, artwork and music sequences. Unity decodes Qanat's PNGs and passes each painting to the script once. [pixels.js](tools/pixels.js) writes a frame with 1,024 bytes of metadata and sound events followed by the game's original-resolution RGBA surface. [Adventure](Assets/Scripts/Adventure.cs) provides multitouch and controller input, display, pause and storage. [AdventureAudio](Assets/Scripts/AdventureAudio.cs) synthesizes the original note events with simplified filters and modulation. When changing the browser boot sequence or Qanat's asset list, rerun the bundle tests and both device reviews.
- New experiences need a Unity scene controller and an adapter for their own rendering and input needs. This bridge does not translate arbitrary browser pages or WebGPU shaders.
