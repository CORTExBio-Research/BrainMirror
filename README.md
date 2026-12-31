# BrainMirror

See an average human brain and its wiring inside your own head, live, through your webcam.

![Fiber bundles drawn inside a head](docs/camera.jpg)

BrainMirror tracks your face and draws a see-through brain, 3D fiber tracts and labeled regions over the picture. You can also turn
the camera off and explore the brain in 3D.

| | |
|---|---|
| ![Quiz answer with its fibers](docs/quiz.jpg) | ![MRI slices linked to a 3D marker](docs/locate.jpg) |

- **Learn:** a guided tour, a six-topic quiz with animated answers, and notes with further reading on every region
- **Explore:** 13 views, 10 circuits, 78 regions with their connections, and 390 finer parts such as the mediodorsal thalamus
- **Brodmann areas:** a numbered map of 39 areas, approximately matched; search "BA 44" to see its shape and fibers
- **Your own MRI:** with a 3D T1 scan and a Mac, see your own brain's shape and folds ([guide](docs/your-own-scan.md))
- **Larger structures:** 18, such as the dlPFC, Broca's area and the visual cortex. Each opens into its Brodmann areas, and those into finer areas
- **Conditions:** the areas often studied in 12 conditions, from depression to Parkinson's disease, and where brain treatments are aimed
- **Video only:** see just your own camera picture; pick any view, region or feature and the brain comes back
- **Locate:** a 3D marker with three linked MRI slices that says what lies at any point
- **Simulate a lesion:** see which connections a damaged region would cut
- **Show it:** a hands-free showcase of 24 features, about three minutes long, for a talk or a booth, plus pictures and videos up to 2 minutes long

**This is not your brain unless you import your own scan, and it is never for medical use.** Normally it shows a group-average
template. Activity and functional links are computer-generated.

## Get it
### Mac (macOS 13 or later, Apple silicon or Intel)
1. Download `BrainMirror-4.4.0-mac.zip` from **Releases** and open it.
2. Drag **BrainMirror** to your Applications folder and open it.
3. macOS will say it cannot check the app, because it is not signed with a paid Apple developer account. Open System Settings >
   Privacy & Security, scroll down and select **Open Anyway**. You only do this once.
4. Select **Use my camera** and allow access. The first time, the app downloads Google's face model (3.8 MB).

Nothing else to install. After that it works offline.

**Updating:** choose **BrainMirror > Check for Updates…**. If there is a newer version, **Download** opens its release page; quit BrainMirror and
replace the old app with the new one. Versions 4.0.0 and 4.1.0 do not have this, so check **Releases** yourself.

### Windows, Linux, or from the source code
1. Install the LTS version of [Node.js](https://nodejs.org).
2. Select **Code > Download ZIP** and unzip it, or use `git clone`.
3. Open `start.bat` (Windows), `start.command` (Mac) or run `./start.sh` (Linux). The first time, it downloads two code libraries and the
   face model (about 90 MB on disk). Then it opens http://localhost:5178.

The code should run in current Chrome, Edge, Safari and Firefox. It has been used mainly on a Mac; Windows and Linux are not yet tested
by hand. Importing an MRI works on a Mac only.

**If the brain does not appear in Chrome:** turn on "Use graphics acceleration when available" in `chrome://settings/system`.

## Privacy
Video is processed on your computer and never saved or sent. The local server only answers this computer, and the page is blocked from
contacting any other host. The page's only download is the face model. The Mac app
can ask GitHub whether a newer version exists, but only when you choose **BrainMirror > Check for Updates…** or turn on automatic checks
(off at first, at most once a day). That sends no video or personal data, though GitHub sees your internet address, as any website does. "Read more" links open in your browser when you click them.

## Building
- `npm run app` builds a Mac app that reads the page from this folder, for development. Needs Apple's command line tools (`xcode-select --install`).
- `npm run release` builds the self-contained Mac app as a zip in `release/`. See `tools/app/build.sh` for signing it with an Apple developer account.
- `npm run site` builds `dist/`, which can be put on any https website, such as GitHub Pages. On a website, the browser gets the face model from Google.
- `npm test` checks that the notes, quiz, references and data fit together. On a Mac it also tests the update check (`test/update/`).

## Files
- `public/` the page: `main.js` starts it; `stage.js` cameras, zoom and frame loop; `brain.js` 3D drawing; `look.js` what is shown;
  `light.js` the light rig; `shadow.js` fiber self-shadows; `ui.js` panel, info card, tour, quiz, keys; `fit.js` placing the brain; `share.js` pictures and video; `showcase.js` the showcase; `tracker.js` head tracking;
  `quiz.js` the quiz; `mri.js` the linked MRI slices; `probe.js` the 3-axis marker; `sim.js` simulated activity; `state.js` settings
- `public/content.js` the region notes, circuits, views, tour, damage examples and showcase scenes; `public/learn.js` quiz questions, known connections, conditions and references
- `public/brodmann.js` the approximate Brodmann areas: which of the 180 finer areas make up each number, and each larger structure
- `public/data/` the converted brain data (see below); `sources/` what it is made from
- `LICENSE`, `NOTICE`, `THIRD_PARTY.md` who made what, and on which terms
- `public/brains.js` the brain switcher
- `import-scan.command`, `tools/import_t1.py`, `tools/segment.py` the T1 importer; `tools/brainlib.py` geometry shared with the template build
- `server.mjs` small local server; `start.command`, `start.bat`, `start.sh` set up and start it
- `tools/get_model.mjs` downloads the face model; `tools/site.mjs` builds `dist/`; `tools/build_data.py` and `build_head.py` rebuild `public/data`;
  `tools/hindbrain.py` brainstem, cerebellum, locus coeruleus and vagus shapes; `tools/trace.py` traces the fibers; `tools/template.py` reads the fiber template and tract atlas
- `tools/app/` the Mac app: window (`main.swift`), built-in server (`server.swift`), update check (`update.swift`), icon and build script. With `npm run app`, page changes only need View > Reload.
- `docs/your-own-scan.md` how to use your own MRI; the rest of `docs/` is pictures for this page; `.github/workflows/test.yml` runs the tests on Mac, Windows and Linux; `test/` the tests

`http://localhost:5178/?still=/test/astronaut.png` runs tracking on a test photo instead of the camera.

## Where the data comes from
| What | Source | Real or modeled |
|---|---|---|
| MRI and brain surface | ICBM 152 2009b; the surface is drawn from the MRI by `tools/brainlib.py` | Group average |
| Regions and deep structures | CerebrA atlas | Group atlas |
| Finer parts | Thalamic nuclei: THOMAS. Pallidum and midbrain: ATAG. Cortical areas: HCP-MMP 1.0. Locus coeruleus: published average position | Group atlases |
| Major bundles | HCP-1065 tractography atlas (Yeh 2022), a sample of 11,796 streamlines, plus traced ones that follow the same bundles | Group average |
| Whole-brain connectome | Traced by `tools/trace.py` through the HCP-1065 template; 380,338 streamlines, 14,000 shown at first | Group average |
| Thalamus to cortex | Traced the same way, seeded evenly through the whole thalamus; 100,248 streamlines, 10,000 shown at first | Group average |
| Vagus nerve | Drawn by hand along its approximate path | **A drawing, not traced** |
| Functional links, activity | Linear network model run on the whole-brain connectome | **Modeled, not measured** |

The middle of the Density slider gives the usual look; the top shows every stored fiber. If the picture slows down, fewer are drawn while it moves.

Fiber counts depend on how the fibers were traced and are not connection strengths. Credits and licenses: [THIRD_PARTY.md](THIRD_PARTY.md).

Each thalamic fiber is credited to the first nucleus it is really inside, within 4 mm of its thalamic end; fibers that enter none are
left out. The counts reflect this tracing method, not real wiring. One small cortical area, 47m on the right, gets no fibers at all. Fibers credited to the habenula are doubtful too, since
it is tiny and has no known major direct pathway to the cortex.

### Using your own MRI (optional)
**[Step-by-step guide](docs/your-own-scan.md)**, from getting your DICOM files to seeing your own brain. In short: run `import-scan.command`, or
`python3 tools/import_t1.py SCAN --name "My brain"`, where SCAN is a DICOM folder or a NIfTI file. Then reopen the app and choose the brain under
**Explore > Brain**.

- **Scan:** a 3D T1 of the whole head, about 1 mm in every direction, face left in. Thick-slice, partial and unoriented scans are refused. Diffusion (DTI) scans are not used.
- **Needs:** a Mac; [DSI Studio 2024.06.12](https://github.com/frankyeh/DSI-Studio/releases/tag/2024.06.12) in Applications (versions from 2026.7 lack a file it uses; it has its own license,
  free for academic users); and Python 3 with nibabel, numpy, scipy, scikit-image, torch and, for DICOM, dcm2niix.
- **Privacy:** the whole import runs in a sandbox without networking. The result is saved in
  `~/Library/Application Support/BrainMirror/brains`, outside this folder. The original scan is not copied, and names, dates and IDs
  are not kept, but the saved scalp surface shows the outline of the face. To remove a brain, delete its folder there.
- **From the scan:** brain surface, folds, scalp, eyes, MRI slices and size. **From the template, bent to fit:** region borders, deep
  structures and all fibers. Links, fiber counts and activity are the template's. It does not show the person's own wiring.
- **How it works:** DSI Studio matches the head to the template; its segmentation model outlines the brain (`segment.py`). Positions are
  turned to the MNI axes but never stretched. Over the camera, size comes from the distance between the eyes.
- **Accuracy:** tested only on a stand-in head made by bending the template by a known amount. Measured with version 3: brain surface within 0.6 mm (median), eyes
  0.3 mm, region labels 93% the same. Real heads differ more from the template, so expect larger errors.

### Structures and Brodmann areas
These are approximate. No Brodmann atlas is used: the 180 finer areas per side are grouped under the closest Brodmann number in
`public/brodmann.js`. Many already carry one in their name (4, 44, 9-46d); the others were matched for this project from their names and
position. No published table was found to check every match against. Brodmann drew his borders under a microscope, so an MRI cannot
confirm them. The insula has no number in his human map and is left gray. Areas 29 and 30, and 35 and 36, are shown together, and
areas 12, 26 and 34 are left out, because the finer areas do not separate them.

Larger structures, such as the dlPFC, are groups of the same finer areas. Authors define them differently, and some overlap.

### Rebuilding the data (not needed to run the app)
Needs Python 3 with nibabel, numpy, scipy, scikit-image, numba and torch, and two downloads named in `sources/README.md`. Then run
`npm run trace` (about two minutes) and `npm run data` (about two minutes, 4 GB of memory).

`tools/trace.py` is a plain deterministic tracer written for this project. On the published bundles of the atlas it does as well as
DSI Studio's own tracing: averaged over the bundles, 62% of their fibers have a traced fiber within 6 mm, against 61%.

## Alignment
The brain is anchored at the bridge of the nose (MNI 0, 84.5, -42), tilted 11 degrees and scaled 1.015 against the tracker's
standard face. The tracker assumes a 63 degree lens; `tracker.js` corrects the pose using 42 degrees (`FIT0.lens`, an estimate).
"Size" and "Height" under the picture set the fit by eye; size changes about the brain's middle. "Recenter" makes the
tracker find the face again, returns the sideways position to center (or to the last eye alignment) and keeps everything else. The Fit tab has the rest.

"Align to my eyes" moves the brain sideways and up or down until the template's eye centers (measured on its MRI, about 69 mm
apart) fall on the tracked pupils, averaged over 20 frames while you look into the lens. It does not change size, depth or tilt;
repeat it after resizing. The eyes are drawn as plain spheres. The atlas's CN II bundle stops near the
optic chiasm, about 6 cm behind the eyes, so it cannot be used for this.

The brain starts at the template's own proportions. Expect errors of a centimeter or so, and set the size by eye.

## Region connections
"Show connections of highlighted regions" (under Regions, or C) draws one region's own fibers and lists what they reach. Shares
come from all 380,338 whole-brain fibers that join two different regions (`counts.bin`); the drawing starts at a random sample of up to
500 per region, and Density raises it to all of them. "Links to" narrows them to deep structures or cortex. Shares are not signal
strength, and tractography cannot tell direction. Fibers that start and end in the same region are left out.

- **Brainstem and cerebellum:** the whole-brain trace finds few of their links to deep structures, so an extra trace aimed at those is
  added when you choose "Deep structures". It is never counted in the shares.
- **Known gaps:** very few fibers join the cerebellum and thalamus directly, although that pathway is large in real brains. Tracing also
  invents links. Treat the lists as what the method found, not as a wiring diagram.

## Nerves and pathways
Single routes under Explore. The spinal cord entry is the cut end of the template in the lower medulla: the scan holds no spinal cord.
Cranial nerves II, III, V, VII and VIII come from the tract atlas, with only a few fibers each. The vagus nerve is a drawing. The other
cranial nerves are not in the data.

## Locate: the 3-axis marker
"Show the marker" (Locate tab, or X) draws three lines that meet at one point in the brain and follow the head. Dots mark where they leave
the scalp. Move it with the sliders, by dragging the white dot (it slides on the brain plane facing you), or with the arrow keys and
`,` `.`; Shift moves 5 mm. Picking a region moves it there. The position is saved per brain.

- **What lies there:** deep structures by an exact inside test on their shapes; cortex if its surface is within 4 mm; otherwise white
  matter, fluid or outside, judged from the MRI.
- **Fibers:** all stored fibers within the reach (2 to 12 mm), or only those that end there; 1,200 are drawn at first, and Density raises that. The stored fibers are a
  sample that favors small regions, so counts are not comparable between places, and no percentages are given.
- **Limits:** the overlay can be a centimeter or so off, and one camera cannot measure depth from the front. The marker shows anatomy at a
  spot; where attention feels located says nothing about which region produces it.

## Finer parts
The number beside a region opens its parts: 11 thalamic nuclei, the outer and inner pallidum, and 179 cortical areas per side. The
substantia nigra, red nucleus, locus coeruleus, spinal cord entry and vagus nerve are under the brainstem, and the subthalamic nucleus under "Subthalamus". Search finds parts too. A cortical area is listed
under every region that holds more than a quarter of it, because the two atlases draw borders differently.

- The caudate, putamen, accumbens, hippocampus, amygdala and cerebellum have no parts: the atlases for them forbid commercial use or
  are copyleft.
- Fibers for thalamic nuclei come from the thalamus trace and reach the cortex only, so their shares are not comparable with those of
  other parts. The rest come from the whole-brain trace, 120 per part at first.
- Small parts are unreliable: the subthalamic nucleus has about 20 fibers a side and some cortical areas fewer than 30.
- The locus coeruleus is drawn 2.5 mm wide at the average positions in Keren et al. 2009 (44 adults). It is about one voxel of the scan, so
  its fibers (a trace of its own) mostly belong to its neighbors.
- Data files: `mesh_sub.bin` (area of each surface point), `sub_*.bin` (nucleus shapes and fiber counts), `tract_sub.bin`, `subs` in `meta.json`.

## Simulated damage
"What damage can do" (under Explore) has ten one-click examples, and "Simulate damage" works on any region (or L). Red is the damaged
region. Orange regions lose part of their own traced fibers, brighter for a larger share; those losing 8% or more look solid. It ignores
fibers that only pass through and does not predict symptoms. The notes on what damage can cause are general teaching text and have had
no clinical review.

## Notes, quiz and conditions
General teaching material. The papers and book chapters under "Read more" exist and cover the topic, but they are further reading, not
proof of each sentence, and no clinician has reviewed the text. The quiz's connection questions use established anatomy rather than this
app's fiber counts, because tractography misses real links and invents false ones. Circuits are
approximations built from whole atlas regions; structures that are not whole regions, such as the midbrain dopamine cells, are left out.

## Lighting
One light rig (`light.js`) drives the fibers, cortex and deep structures. Fibers use hair shading: brightest where they cross the light,
dimmer on the far side of the brain. Set it under Layers > Lighting; "Off" is the plain look. Lighting changes the brightness and tint
of the direction and lobe colors, so switch it off to compare colors exactly.

Self-shadows (`shadow.js`): the fibers on screen are counted into a grid of 2 mm cells, and the graphics chip works out how much light
reaches each cell. That is redone when the light turns by 1.5 degrees relative to the brain. If the picture drops below about 30 frames
a second, shadows get coarser, then switch off, then fibers go back to thin lines. The Lighting card says so when this happens.

Lit fibers are drawn as flat ribbons that face the viewer, with a "Fiber width" slider. Width is in screen points at the normal size and
grows with the square root of the zoom. Width 0, or lighting "Off", draws the original one-pixel lines.

## Zoom
Scroll, pinch, the on-screen slider, or + / - / 0. "Keep my head centered" (Fit tab) follows you; drag to pan. Distant faces are found by
scanning the picture in tiles, then tracked in an enlarged crop.

## License
The code is under the [Apache License 2.0](LICENSE). **The brain data and pictures of it are not:** the fibers are CC BY-SA 4.0, and other
parts have terms of their own. If you reuse them, follow [THIRD_PARTY.md](THIRD_PARTY.md) and keep it with the files.
