# Playground for iPhone and Android

Open this folder in Unity 6000.3.30f1 with iOS Build Support on an Apple Silicon Mac. The entry scene is [Playground](Assets/Playground.unity). Press Play and switch between portrait and landscape Game views. The renderer uses URP and Metal on iOS 16 or later. All entries except Soft Machines and Village Life can run offline.

Use the [iOS 27.1 SDK or newer](https://developer.apple.com/iphone-duo/prepare/) for edge-to-edge rendering on both iPhone Duo displays. The iOS player supports portrait and either landscape orientation. The camera fills the current window and touch controls stay inside its safe area. The two pixel adventures preserve the entire room and its original proportions. Their backgrounds extend behind the controls. Rotating or folding keeps the current game open.

## First checkout and web game changes

From the repository root, use Node 24, npm and Python 3 with NumPy (tested with 2.0.2) to prepare the local resources. The Sand3D converter verifies the program dataset checksums before executing them.

```sh
npm ci --prefix native/tools
npm test --prefix native/tools
native/tools/unity.sh Smoke
```

The tests rebuild the resources. Repeat them after changing the web sources or the adapters. Generated bundles, Unity imports and Xcode outputs stay outside version control. The builder reads local game files first. For older checkouts missing an experience it reads the snapshot at `c18a5573dc89773eeba52b8e8496286458a1aa1e` from local Git history. A shallow checkout without those game files needs that commit fetched first.

Unity Hub lists the project as **native**. The build scripts default to `/Volumes/Extra/Unity` for the editor, package cache and build outputs. Override `UNITY_ROOT` to move that layout or set `UNITY` to the editor executable, `UPM_CACHE_ROOT` and `PLAYGROUND_OUTPUT` individually. In the original checkout the ignored Library symlink points at Extra. On a new checkout use a separate empty Library folder per project if choosing another external cache. Quit the editor before running Unity in batch mode against the same project.

## Play

Choose **Games** or **Tech Demos**. The website is the source for both shelves, including their order. Use the arrows or shoulder buttons to switch pages. **Exit**, B and Android Back return to the same shelf and page.

### New mobile controls and differences

The existing web games and studies provide the source assets and logic. Mobile rendering and some simulations differ from the originals. In particular the GPU studies use smaller simulation budgets, lighting and materials differ, and audio and desktop editor controls are incomplete.

| Experience | Controls and mobile scope |
| --- | --- |
| Soft Machines | Load NeDO to play Jelly Delivery. Drag the gripper, lower it and release inside each ring. Switch to Motion Lab for manual, circular and waving motions. Uses the original solver, mesh and weights. The browser benchmarking panel stays on the web. |
| Village Life | Load all three models before starting. Switch among the seven islanders, type a line, check Jobs, fetch and deliver favours. Uses the original evening scenarios, judgment, relationships, voice, gestures and scoring. The app moves the camera between islanders and uses task buttons in place of free walking and background schedules. |
| Ember | Tap to add logs, kindling, wind or water. Toggle the pot or a field slice. A smaller 3D advection and buoyancy simulation drives the volume. |
| Pour | Select a liquid and drag to pour. Drag a vessel in Hand mode to lift and tip it. Stir, slow, drain and reset are available. Uses the web vessel profiles with a smaller particle and grid solver. |
| Festival | Fly, walk, inspect density and ring the bell. The original town, walk grid, rig and clips run with a 3,072-person crowd. The mobile release sequence omits the full evening timetable. |
| Mycelia | Switch between all six sculptures. Drag to orbit or apply seed, food, pruning or light. Growth runs on the reduced surface graph. |
| Planetfall | Orbit, descend or land at Verdance Reach. Drag left to move and right to look. Uses three precomputed levels of terrain near the landing site. |
| Million Trees | Tour, fly or walk through a deterministic grid. Detailed trees near the camera switch to simpler crowns at distance. |
| The Leaf Kit and The Lantern Keeper | Drag left to move and right to orbit. Jump, wave, double take, run or slow time. Study toggles each of the original twelve principles. |
| Texgen | Change material, style, overlay, seed and hue. Models opens the rotating character and prop gallery. Full world editing and exports remain on the website. |
| Final Fantasy VII | Play, pause, walk, switch chapters and read the full text. The paper pieces and printed grounds come from the original stages. |
| Sand3D and A World from Code | Browse the hundred objects, inspect code, rotate and animate joints, or walk around the house and garden. Python programs run during the asset build. The mobile layout uses the source placements with simpler scenery and collisions. |
| Painting Styles | All eight original scenes have movement, actions and a guide. Use the left side to move and right to look. The Unity materials approximate the original shader effects. |

### Other controls

| Experience | Controls and scope |
| --- | --- |
| Pebblepaws | Hold to dig, drag to aim or climb, release to glide or bank stars. Visit the burrow, spend gold, collect gifts and resume locally. Uses the web game's rules and pixel art with Unity menus and simpler sound cues. |
| Tandem Rally | Pick a team and race three laps against five rivals. Hold to drive. Drag horizontally to steer, up to drift, down to brake. Use Recover to return to the circuit. Collect pickups, tap the item to use it or Swap to exchange riders. |
| Murmuration | Drag through the birds to part the flock. Tap the count to cycle between 2,048, 8,192 and 32,768 birds. This is a screen-space adaptation of the density and velocity grid, with a procedural dusk sky. |
| Topple | Choose one of three layouts or drag a fresh path of up to 160 dominoes. Push the first tile, slow down the action, tap a standing tile to nudge it or reset to try again. This port focuses on dominoes. |
| Floodgate | Protect the golden square in Millbrook and Brindle Bridges. Draw levees or channels with a limited earth budget, undo a stroke and start the storm. The square must stay dry, and saving more homes improves the result. Five storms use a smaller 64 × 64 water grid. |
| Chimes | Brush across the rods. Change the breeze, switch among eight tunings or play Echo. Listen to the notes and repeat them in order as the melody grows from three notes to eight. |
| Bramblewick | Use the stick to guide Tansy. Tap A to talk, open chests or strike and X to roll. Find the Wickstone in the Rootwarren and bring it to the shrine. Progress lasts until you leave. |
| Qanat | Use the stick to explore. A talks, advances dialogue or strikes. X throws fluid. Map opens the journal of rooms and errands. The desert and Vael are both included. Progress saves locally at room transitions and checkpoints. A continues a save on the title screen. Press X twice there to replace it. |
| Firebreak | Drag to cut a fire line between the red ignition marks and the town. Undo removes the last stroke. Start the clock, then tap to drop water. Protect the town until 19:00 in five valleys. |
| Tidewater | Hold to sail. Slide left or right of center to steer and release to slow down. Follow the bearing to the nearest bell. Ring all eight to finish, then choose a new course. |
| Gloamhollow | Hold the stick right, jump the gaps and climb ladders by pushing up. Spark dispels gloamlings. Light five checkpoint lanterns on the way to the beacon. |
| The Long Noon | Follow the pointer to the nearest sun-shard. Use the arrows to turn the camera. Hold Run to move faster. Cross the oasis on the stepping stones from the northwest. Talk to villagers and set all three shards at the Lantern. |
| Thornmeadow | Follow the pointer with your dog. Wake three stones, take the key and unlock the shrine. Roll clear of Thornback’s charge and strike while he’s dazed. Find the camp and defeat the Matriarch. |
| Thornmeadow Survivors | Move to dodge and collect gems. Attacks are automatic. Choose Power or Heal when you level up. Survive two minutes to see dawn. |
| Erosion | Drag to add water or sculpt. Tap with Spring to add or remove a source. Toggle rain or tap the landscape name to switch among five terrains. |
| Libération | Choose Lucien with X or Josette with A. Move with the stick, aim up or crouch down. Hold X to fire, tap A to jump and Y to throw. Jump on a car to drive it. Down and A gets out. Use X to continue or advance to the next mission. |
| Bulwark | Tap the tool to cycle defences. Tap a + to build, or an existing defence to sell it. Start the wave and tap below the bridges to send the champion. Hold three waves with fewer than six breaches. |
| Condemned | Mark landing points in the striped zone, then tap Drop. Keep the rubble off neighbouring properties. Tap the site name to pick the next of eight contracts. |
| Undermine | Choose a job and equipment. Move with the left stick and drag to look. Hold Use with the pick, drill, prop or pump selected. Use Act to interact. Check Map to find the vault and return loot to the cellar before dawn. |
| Burrow | Move with the left stick, drag to aim and hold Use. Tap Dig to switch to backfill. Drill cuts farther. Use Sonar to locate undiscovered chambers and Slice to see a cross-section of the hill. Find five geodes, the cellar, the Hollow and the lake. |
| Voxel Getaway | Steer or walk, enter nearby vehicles and take jobs. Use View for first person. Progress saves locally. |
| Open Road | Hold up to accelerate. Drift, boost, take fares or join a race. Shop opens the garage. The Unity terrain uses a lower resolution road map and omits the web map overlay. |
| Les Automates | Walk with the stick, drag to look and use the action buttons. Complete both missions. Lighting, architecture details, damage effects and audio are simplified. |
| Voxels and Sprite Stacking | Drive, leave a vehicle, explore on foot and switch between the countryside and Paris. Drag to rotate and use Layers to separate slices. |
| Hock Shop Blues | Hold left or right on the stage to walk. Use Act near a door or character. Choose dialogue, items and moves with the arrows. The original paintings are baked as scenery and animation sheets. |
| Verdigris | Move with the stick, press up to interact, use Jump to select and Map to travel. The original room data, abilities and saves run locally. Unity draws the art with a reduced lighting pass. |
| Colossus | Move toward the giant, drag to look, jump and hold Grip to climb. Rest to recover stamina. Wake all five lanterns. Unity uses fewer fur layers and distant trees. |
| Banjo-Kazooie | Explore the supplied Spiral Mountain paper story with the stick. Select a chapter to walk there. Collect five Jiggies. The paper scenery starts unfolded. |

## Android handhelds

Download [Playground-arm64.apk](https://github.com/rnaud/playground/releases/latest/download/Playground-arm64.apk) from [GitHub Releases](https://github.com/rnaud/playground/releases). Open the file on a 64-bit ARM Android device running Android 8 or newer. If prompted, allow installation from the app opening the download. The companion checksum file gives the SHA-256 digest. Install later releases over the existing app to retain saves. Murmuration also needs compute shader support.

The Android player uses landscape orientation. Use the left stick to select, A to confirm and B to go back. Touch controls remain available. Button labels assume the Android Xbox-style layout.

| Experience | Gamepad |
| --- | --- |
| Pebblepaws | Hold A, aim with the stick and release to glide. X opens the collection, Y the burrow, Start pauses. |
| Tandem Rally | Left stick to steer, A to accelerate, X to brake, R1 to drift, Y to recover. L1 uses the current item, Select swaps riders and Start pauses. |
| Murmuration | Move the stick to part the flock and tap A to change its size. |
| Topple | A pushes or resets. Use Y for a different layout, X to clear, L1 for speed and R1 plus the stick to draw. |
| Floodgate | Hold A and use the stick to draw. X undoes, Y switches tools, R1 starts or retries a storm, L1 changes the map or storm. |
| Chimes | Choose a rod with the stick and ring it with A. X changes wind or leaves Echo, Y starts or repeats Echo, R1 changes tuning. |
| Bramblewick | Stick to move, A to start, talk or strike, X to roll. Start pauses. |
| Qanat | Stick to move, A to start, talk or strike, X to throw fluid, Y for the journal. Start pauses. |
| Firebreak | Aim with the stick. Hold A to cut, X to undo, R1 to start or retry and L1 to change valley. Tap A during the fire to drop water. |
| Tidewater | Hold A to sail and steer with the stick. A starts a new course after the last bell. |
| Gloamhollow | A jumps, X casts a spark, Y restarts. |
| The Long Noon | A interacts or advances dialogue, X runs, Y restarts and the shoulder buttons rotate the camera. |
| Thornmeadow | A strikes, X rolls, Y restarts. |
| Thornmeadow Survivors | Choose A for power or X for healing on level up. Y restarts. |
| Erosion | Aim with the stick and apply the brush with A. X changes tools, Y toggles rain, L1 resets and R1 switches terrain. |
| Libération | X chooses Lucien, A chooses Josette. Stick moves and aims, X fires, A jumps, Y throws. Start pauses. |
| Bulwark | Aim and press A to build, sell or rally. X changes tools and Y starts a wave. L1 resets and R1 switches nights. |
| Condemned | Aim with the stick and mark with A. X undoes and Y drops or retries. L1 resets and R1 changes sites. |
| Undermine | Left stick moves, right stick looks. A jumps, X uses the tool, R1 cycles tools, Y interacts and Start opens the map. |
| Burrow | Left stick moves, right stick aims. A jumps, X uses the tool, R1 toggles backfill, Y drills, L1 uses sonar and Start toggles the cross-section. |

### Building and releasing an APK

Use Unity 6000.3.30f1 with Android Build Support, OpenJDK 17, SDK platform and build tools 36.0.0 and NDK r27c on Apple Silicon. The Android build runs in a disposable copy at `$PLAYGROUND_OUTPUT/AndroidProject`. It requires a private PKCS12 keystore with alias `playground` in `$HOME/.config/playground/android/release.p12` and its password in the adjacent `password` file. Override the directory with `PLAYGROUND_KEY_DIR`. Back up that directory securely. Never commit it or upload it with the APK.

```sh
npm ci --prefix native/tools
native/tools/android.sh
```

This builds and verifies a local `Playground-arm64.apk` in the output folder. It pins the Maven JavaScriptCore binary by SHA-256 and includes the native library notices under `assets/Licenses`. The Android runtime uses [JavaScriptCore for Android](https://github.com/react-native-community/jsc-android-buildscripts) 2026004.0.1 and the NDK C++ shared library.

### Automatic mobile releases

Every push to main starts a separate GitHub Actions run, including web-only changes. GitHub checks the games and scripts. The release Mac polls the queue and processes successful pushes in order, using their exact Git revisions. Keep this Mac online with Extra mounted, Codex running and Xcode signed in. A missing drive or a sleeping Mac delays publication. Credentials stay local. A local Codex task checks every 15 minutes. It uses the release tools from origin/main and sets PLAYGROUND_REPO to the local Git checkout, so ongoing work in that checkout is left alone. For unattended uploads, configure the team key and issuer identifiers as `keyID` and `issuerID` in `~/.config/playground/apple.json` or set `ASC_KEY_ID` and `ASC_ISSUER_ID`. The existing private key stays in `~/.appstoreconnect/private_keys/AuthKey_<ID>.p8`.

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

The first command after selecting a simulator exports the ARM64 development project, the next builds and launches it, and the last captures both shelves and all 44 experiences (including the model download screens) in `$PLAYGROUND_OUTPUT/Review`. The review runs via a development-only environment flag, skips Pebblepaws and Qanat save writes, and relaunches the normal app. It exercises scene loading and scripted gameplay. Run the review with the Duo open and closed in Device Hub. Check that the landscape captures span the full display, the controls clear the camera, and Tidewater continues through both landscape orientations and back to portrait. Fold and unfold during a storm or with the burrow open to check continuity. Check actual touch input, audio, thermal performance and interruptions on a phone.

## Device archive

```sh
export BUILD_NUMBER=1
# Optional overrides for a different App Store Connect record or signing team
# export BUNDLE_ID=com.rnaud.playground
# export TEAM_ID=...
native/tools/unity.sh Device
native/tools/archive.sh
```

The Device export clears the Unity build cache because simulator builds disable Burst. The script checks the static library, its Xcode linkage and the PixelBatch raster job. This produces a local Release archive in `/Volumes/Extra/Unity/Builds/Playground` by default. The archive script uses an existing matching local development team when unique. It does not request new profiles, upload to Apple or modify a store listing. Keep credentials out of Git. The Xcode project is generated each time. The Unity export script links JavaScriptCore, so use it for new exports.

For a local development IPA, run `native/tools/development-ipa.sh /path/to/Playground.xcarchive`. This export works only on devices covered by the provisioning profile.

For TestFlight, confirm the bundle identifier and app record, increment the build number on subsequent uploads, then open the archive in Xcode Organizer, select **Distribute App** and choose **TestFlight Internal Only**. Distribution requires an enrolled team and appropriate App Store Connect access. Add the processed build to an internal group containing your account.

## How the bridge works

- [GameScript](Assets/Scripts/GameScript.cs) creates one JavaScriptCore context per scripted game using the system framework on Apple platforms and libjsc on Android. The game returns a typed array per frame. Unity consumes it immediately. These scripts are bundled at build time.
- [ComputeStage](Assets/Scripts/ComputeStage.cs) uses an unrendered system web page to run the original WebGPU and model workers on the device. Only Soft Machines and Village Life use this path. It requires the associated GitHub Pages deployment, compatible WebGPU hardware and system web engine, plus access to the model hosting sites. Unity draws both scenes and plays generated audio. Village Life requires the full LFM 2.5, KittenTTS and SprongMotion downloads and has no dialogue fallback. Its speech and motion data stay on the device. The model downloads can exceed 700 MB. A successful launch-screen review does not test model execution.
- [studio.mjs](tools/studio.mjs) bakes meshes, bind data, maps, paper scenes and galleries. Character studies and Painting Styles run the original update code with a Unity rendering adapter. Sand3D attributions are available from the library information button.
- [build.mjs](tools/build.mjs) assembles Pebblepaws in the original script order. [mine.js](tools/mine.js) caches the entrance and tracks changes to tunnel tiles. [PixelBatch](Assets/Scripts/PixelBatch.cs) uses a Burst job to rasterize drawing commands directly into Unity texture memory. Smoke records script plus raster CPU times for 150 digging frames after warmup. The iOS simulator disables Burst, so measure release performance on hardware.
- [Tandem Rally](tools/race.mjs) reuses the track, physics, teams, AI, pickups and items. The Node exporter mirrors X and bakes colors and geometry into Unity mesh buffers. The race is single-player. Rider animation and audio are simplified.
- [Flock.compute](Assets/Resources/Flock.compute) clears the grid, accumulates birds and updates velocities. [Wings.shader](Assets/Resources/Wings.shader) reads the GPU buffer directly. The app does not read bird positions back to the CPU.
- [games.mjs](tools/games.mjs) bundles Topple's original path smoothing and placement, Chimes' pendulum solver and tunings, and a survey of two Floodgate towns from the web map generator. Unity handles the domino rigid bodies, chime synthesis and display. [flood.js](tools/flood.js) advances a reduced water simulation with depth-limited transfers across adjacent cells. The mobile ports omit Topple's fracture and replay systems and Floodgate's pumps, sluices and erosion.
- [adventures.mjs](tools/adventures.mjs) packages Bramblewick and Qanat using their original game loops, level data, artwork and music sequences. Unity decodes Qanat's PNGs and passes each painting to the script once. [pixels.js](tools/pixels.js) writes a frame with 1,024 bytes of metadata and sound events followed by the game's original-resolution RGBA surface. [Adventure](Assets/Scripts/Adventure.cs) provides multitouch and controller input, display, pause and storage. [AdventureAudio](Assets/Scripts/AdventureAudio.cs) synthesizes the original note events with simplified filters and modulation. When changing the browser boot sequence or Qanat's asset list, rerun the bundle tests and both device reviews.
- [Firebreak](tools/fire.js) shares [MapGame](Assets/Scripts/MapGame.cs) with Floodgate. The builder samples each original 512 × 512 valley for a 64 × 64 fire simulation driven by wind, slope, moisture and fuel. Planning uses a fixed budget of instantaneous cuts. Water drops replace vehicle routing. The mobile version omits crews, back-burning and airborne embers.
- [Tidewater](tools/tidewater.mjs) bakes the original sloop and buoy models and isolates the web steering, hull motion and buoy layout for JavaScriptCore. The mobile game uses a fixed wind, faster crossings and two waves shared by the hull probes and [sea shader](Assets/Resources/Sea.shader). The browser weather cycle and spectrum simulation are omitted.
- [Expeditions](tools/expeditions.mjs) bundles Gloamhollow’s platforming and encounters, plus The Long Noon’s collision, movement and dialogue. [Noon.shader](Assets/Resources/Noon.shader) projects the original splats, including roaming animals and moving villagers. Mobile uses a depth cutoff and a slightly wider stepping-stone crossing.
- [Thornmeadow](tools/thorns.js) uses the original models in a compact clearing. The campaign shortens the two shrine quests and omits inventory and side quests. Survivors condenses the night to two minutes and offers two upgrades.
- [Erosion](Assets/Scripts/Erosion.cs) simulates four-way flow, sediment transport and deposition on a 128 × 128 grid with a shaded overhead view. Terrain generation approximates the web presets. The phone version omits the orbit camera and audio probes.
- [Libération](tools/liberation.mjs) bundles all seven missions, player, vehicles, enemies, HUD and sprite atlases. The single-player port uses [normal-mapped Unity lighting](Assets/Resources/Paris.shader) with the original dynamic lights, original music and voice clips, and simplified synthesized effects. The high score, postcard album, best ranks and unlocked missions share a save slot. Select a cleared or unlocked mission with left and right on the title screen.
- [Bulwark](tools/siege.js) uses the five original night layouts, wave mixes and prices. A compact simulation uses two defence slots per bridge, automatic attacks, one champion and smaller waves.
- [Condemned](Assets/Scripts/Condemned.cs) uses the eight original site models and their fracture geometry. Mobile play uses landing markers and ballistic motion with a containment score. It omits the web structural solver, placement timeline and replay.
- [Undermine](tools/heist.mjs) uses the original five levels, full digging volume, patrols, tools, loot, job and shop logic. [Tunnels.shader](Assets/Resources/Tunnels.shader) ray marches the density field. Unity renders the exported street, hand tools and loot. Materials, lighting, effects and sound differ from WebGPU.
- [Burrow](tools/burrow.mjs) bakes the hill and cave density offline. The original player, brush, camera and landmark checks run against a moving 64³ window backed by the full 512 × 128 × 512 world. Unity draws the animated mole, trees, crystals and cellar. Mobile approximates strata and lighting, uses a fixed water table and omits sand slumping, dynamic seepage, time-of-day controls and grass.
- [ports.mjs](tools/ports.mjs) prepares city models, district and room registries, the original jazz paintings, the moving giant and the paper story. Canvas is a build dependency only. Unity draws the games from local assets and simulation data. Sound, touch interfaces and some effects differ from the web versions.
- New experiences need a Unity scene controller and an adapter for their own rendering and input needs. This bridge does not translate arbitrary browser pages or WebGPU shaders.
