# Kinovea Web

[Open the workbench](https://groscoe.github.io/kinovea-web/) · [Original Kinovea](https://github.com/Kinovea/Kinovea/tree/f905b9fcdb0f7b64b7ba25dcd65fc19b2c683ddd) · [Desktop manual](https://www.kinovea.org/help/en/)

An independent, browser-based port of the Kinovea motion analysis workflow. The player, drawing controls and file handling run in the browser. The analysis engine uses C# compiled ahead of time to WebAssembly. GitHub Pages serves static files. Source videos, camera frames and annotations stay on the device. No account or upload is needed.

![Playback screen with a tracked knee angle, key images and working zone](preview.png)

## Start with a familiar task

1. Try the included synthetic cycling video or drop your own clip on the screen. To resume a session, drop the clip and its KVA file together.
2. Play with **Space**, step with the arrow keys or wheel, set the working zone with **I** and **O**, and use **Home** and **End** to jump to its limits.
3. Add key images with **Insert** or **K**. Write comments in the side panel. Right-click a tool with a triangle for its variants. On a phone, tap the arrow beside a tool or hold its icon, lift your finger and tap an option. Swipe the toolbar to reach more groups. Tap an icon for its name or hold a single-action button to see its label without activating it.
4. Draw a line across a known distance and right-click it to **Calibrate measure**. For a planar scene, position and calibrate the four corners of the perspective grid. Only measure in the calibrated plane.
5. Use **A** to position an angle. Drag the handles, then right-click the drawing to configure it or track it. To track a single feature, choose **Tools → Track path** or press **R**, then place a point. Under **Tools**, inspect linear or angular kinematics and export the data.
6. For a comparison, use **View → Two playback screens**. Align two events, synchronize, step together, and try the overlay with **F9**.
7. Save annotations with **Ctrl+S** or **⌘S**. Keep the original clip. A KVA file contains the analysis, and **Save web project** stores both screens and their relationship. Reopen a project with its original media. Use **Help → Keyboard shortcuts** for the full list.

## Track a point

[Rastreio de pontos](https://groscoe.github.io/kinovea-web/rastreio/) is a 35-second tutorial in Brazilian Portuguese. [Open the editable knee track](https://groscoe.github.io/kinovea-web/?example=joelho) to play the result in slow motion. The project loads the included cycling clip automatically.

1. Pause at the start of the movement. Choose **Tools → Track path** and place the crosshair on a distinct feature, such as a contrasting mark on a shoe. You can also right-click or hold a spot in the video and choose **Track path**. For an existing marker or joint, right-click or hold its handle and choose **Track drawing**.
2. On a touchscreen, keep your finger down and drag to position the point using the magnifier. Tap inside the preview to fine-tune it. On a keyboard, focus the preview and use the arrow keys.
3. Choose **Automatic**, set the direction and number of frames, and select **Start tracking**. If the feature moves quickly, you can increase the search radius under **Matching settings**. Review the result even if tracking reaches the end. A similar-looking feature can produce a strong match.
4. If a match fails, the player shows the missed frame. Place the point on the feature and choose **Resume**. To correct drift later, go to the affected frame and drag the point. **Delete end of track** trims subsequent positions. **Undo** restores them.
5. For **Manual** tracking, confirm the first point, then tap or click the same feature on each new frame. The player advances one frame per mark. Choose **Done** to finish. **Add and step** records only the current position and leaves the next frame untouched.

Start another path for each additional point. Select the desired track under **View → Tracking** or **Tools → Linear kinematics**. Save the analysis as a KVA file to keep the positions with your video.

## Motion analysis and export

- Under **Tools → Configure coordinate system**, show axes, graduations or a grid. The origin uses source image pixels. Readout offsets use the calibrated unit. A line calibration can also define the X or Y direction.
- Choose **Human model** or another template, place it on the video, then drag the joints. Open **Configuration** on Human model for the estimated center of mass or on Bike fit to lock segment lengths. For slow motion, set the capture rate before measuring time. The middle handle of a **Time segment** interpolates between neighboring frames.
- For a shaky camera, track a stationary background feature. Under **Image → Image stabilization**, choose that track. This shifts the view and the exported picture together with the drawings. Measurements keep their original coordinates. It compensates for translation only.
- For an angle-angle diagram, track two angles or two joints of a model. The plot and CSV cover only the time common to both tracks, with positions interpolated between samples. Select a plotted point to jump to its frame.
- **Video → Kinogram** combines 2 to 36 poses in one PNG, from key images or evenly timed frames in the working zone. Choose a smaller crop, drag the first and last tiles into place and select **Interpolate crops** to follow the subject. You can still adjust any tile individually.
- **File → Export comparison video** saves two synchronized views side by side, stacked or overlaid. The active video's working zone sets the duration. The other view holds its nearest boundary frame outside its working zone.

## Compatibility

Use a current browser. An **Indexed** badge means the player mapped the MP4 sample table and can decode by presentation timestamp with WebCodecs. H.264 MP4 is the best starting point. Fallback browser seeking is approximate. On phones, large videos use a native video layer with drawings above it. If the picture looks black, tap the playback badge or choose **Video → Playback mode → Software decoder (Wasm)**. This uses an independent local FFmpeg decoder. **Browser video** and **Decoded frames** (or **Canvas frames**) switch back to the browser's decoders. Check **Video → Configure video timing** for the recording rate, especially for slow motion. Media format support, shortcuts, camera access and export codecs depend on the browser and operating system.

When the browser cannot open a clip, the app automatically tries an optional FFmpeg worker. It reads local file slices and supports a subset of codecs, including H.264, HEVC, Motion JPEG, MPEG-4 Part 2 and ProRes. Software playback is silent and can run slower than real time. It preserves source coordinates but can resample large images for display, tracking and export (longest side up to 1920 pixels on touch devices and 4096 elsewhere). The optional module is downloaded only when needed. Unsupported files can still fail.

This port covers playback, working zones, key images, comments, drawings and posture templates, calibration, tracking, charts, two-screen review, browser camera capture and exports. It has its own interface built around the desktop controls. It does not include the Windows video drivers, industrial camera SDKs or the full desktop codec stack. Annotated video export is silent. Keep a backup of desktop KVA files. The reader and writer support a subset of desktop XML and add a web extension for lossless web editing. Unrecognized desktop objects may have no web equivalent. Windows interoperability has not been verified with a running desktop application.

## Run the published build locally

The repository includes the precompiled site in `docs/`. Serve the directory over HTTP so the browser can load the WebAssembly modules.

```sh
python3 -m http.server 8708 --bind 127.0.0.1 --directory docs
```

Open [localhost](http://127.0.0.1:8708/). For static hosting, publish the contents of `docs/` including `.nojekyll` and `_framework/`. The site uses relative URLs and works under a project path. Camera access requires HTTPS or localhost.

## Build and test

The checked-in source includes the player, tool definitions, icons, demo, browser dependencies and C# sources. Building the engine requires the .NET 8 SDK with the WebAssembly tools workload, plus Python 3. The original build used .NET SDK 8.0.419.

```sh
dotnet workload install wasm-tools
python3 scripts/build.py
npm run serve
```

After a full build, `python3 scripts/build.py --skip-engine` copies UI changes using the last local engine publish. In another terminal, install the developer tools and run the browser tests with Node.js and Google Chrome.

```sh
npm install
npm test
```

The static build versions its script, style and engine URLs together. Check **Help → About Kinovea Web** for the build identifier.

Set `CHROME_PATH` for another Chromium executable and `BASE_URL` for a deployed instance. The tests use an isolated browser profile, the generated demo, synthetic camera input and test fixtures. The touch tests exercise long presses, repeated Android context events, scrolling, tool selection and model editing in portrait and landscape. No user's video is required.

- `engine/upstream/` contains Kinovea geometry, filtering, statistics and timeline sources. `engine/` adds the WebAssembly exports, time mapping, calibration and tracking.
- `decoder/` and `site/decoder/` implement the optional worker. To rebuild its checked-in Wasm and JavaScript, put Emscripten 3.1.34 on your PATH and run `sh scripts/build-decoder.sh` before building the site. The script extracts the included unmodified FFmpeg release, builds static libraries without networking or threads, and links the reader. Only the worker uses these libraries.
- `site/` contains the browser application. `scripts/catalog.py` optionally refreshes the tool catalog and icons when this project is inside the desktop checkout.
- `scripts/demo.mjs` generates the cycling sample and ground-truth marker coordinates. Regeneration also requires FFmpeg.
- `tests/fixtures/` includes the upstream KVA test files and a synthetic, variable-frame-rate video.

## License

[GNU GPL v2](LICENSE.md). Based on Kinovea by Joan Charmant and contributors, including original drawing definitions, graphics and test fixtures. This independent port is unaffiliated with the upstream project. See [third-party notices](licenses/) for .NET, MP4Box.js, mp4-muxer, fflate, Lucide and Emscripten. The optional decoder uses [FFmpeg](https://ffmpeg.org/) 8.1.4, [LGPL v2.1 or later](licenses/FFmpeg.txt). Its [exact source archive](licenses/ffmpeg-8.1.4.tar.xz) and [build script](scripts/build-decoder.sh) are included.

