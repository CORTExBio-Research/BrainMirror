# See your own brain in BrainMirror

If you have an MRI of your head, BrainMirror can show your own brain in place of the average one. Everything happens on your Mac.
Setting up takes some downloading; after that, each scan takes about 2 minutes.

**For viewing and learning only.** It is not a medical tool and cannot tell you whether a scan is normal.

## What you will see

| From your scan | From the average brain, bent to fit yours |
|---|---|
| Brain surface and folds | Region borders and names |
| Size and shape | Deep structures, such as the thalamus |
| Scalp and eyes | All fibers, connections and percentages |
| MRI slices | Simulated activity |

**The fibers are not your own wiring.** BrainMirror does not read diffusion scans (DTI, DSI or HARDI) yet. If you have one, you can trace it in
DSI Studio by itself, but the result cannot be loaded here.

## What you need

- **A Mac with Apple silicon (M1 or later) and macOS 15 or later.** On macOS 14, use the other DSI Studio link in step 4. Intel Macs, Windows and Linux have not been tested for this.
- **A 3D T1 scan of your whole head**, about 1 mm in every direction, with the face left in. A 3T scanner is ideal; 1.5T can work.
- **About 2 GB of free space.**
- **BrainMirror 4.3.0 or later.** The importer in older versions fails with the tools below.

You do **not** need Claude or any other AI, or an account anywhere. If you would like help with the setup, see [the last section](#optional-let-claude-code-help).

## 1. Get your scan

Ask the hospital, clinic or study for your images as **DICOM** files. They usually come on a disc, a USB stick or as a download.

- The scan you want is often called **MPRAGE, BRAVO, SPGR, TFE, TFL** or simply **3D T1**. If you can, ask for "the 3D T1 at about 1 mm".
- Choose the one **without contrast** (not "post" or "+C") if there are both.
- A routine scan may only have thick slices (3 to 5 mm). Those will not work.

Copy the whole DICOM folder to your Mac. The files may have no ending or end in `.dcm`; both are fine. A NIfTI file (`.nii` or `.nii.gz`) works too.

DICOM files hold your name and date of birth. Keep them private, and never post them or add them to a GitHub issue.

## 2. Get the BrainMirror project folder

The importer is not inside the Mac app, so you need the project folder as well.

1. On the [project page](https://github.com/CORTExBio-Research/BrainMirror), select **Code > Download ZIP** and open the zip.
2. You now have a folder called `BrainMirror-main`, normally in Downloads.

## 3. Install the Python packages

Open **Terminal** and run these one at a time. If your Mac offers to install the command line developer tools, accept, wait for it to finish, and run the line again.

```bash
cd ~/Downloads/BrainMirror-main
```

```bash
python3 -m venv .venv
```

```bash
.venv/bin/python3 -m pip install nibabel numpy scipy scikit-image torch dcm2niix
```

They go into a hidden folder inside the project folder, so nothing else on your Mac changes. `dcm2niix` is what reads the DICOM files.

## 4. Install DSI Studio

DSI Studio matches the average brain to yours. **Use the 2024.06.12 release, not the newest one.** Versions from 2026.7 leave out a file the importer needs.

1. Download it: [macOS 15 or later](https://github.com/frankyeh/DSI-Studio/releases/download/2024.06.12/dsi_studio_macos-15_qt6.zip) or [macOS 14](https://github.com/frankyeh/DSI-Studio/releases/download/2024.06.12/dsi_studio_macos-14_qt6.zip) (about 300 MB).
2. Open the zip and drag **dsi_studio** to your Applications folder. Keep that name.
3. Open it once. If macOS blocks it, go to System Settings > Privacy & Security and select **Open Anyway**. If macOS says it is damaged, its
   author's advice for older versions you trust is to run the line below, then open it again. It turns off macOS's download check for this one app, so only do it with a copy from the links above.

```bash
xattr -rd com.apple.quarantine /Applications/dsi_studio.app
```

When its window opens, you can quit it. BrainMirror runs it in the background from now on.

DSI Studio is made by Fang-Cheng Yeh and has its [own license](https://dsi-studio.labsolver.org/download.html): free for academic users. For commercial use, contact its author.

## 5. Import the scan

In the same Terminal window:

```bash
zsh import-scan.command
```

1. Select **DICOM folder** or **NIfTI file**, then choose your scan.
2. Give it a name, such as "My brain". The name is shown in the app.
3. Wait about 2 minutes, until it says **Done**.

## 6. See it

Quit BrainMirror and open it again. In the **Explore** tab, choose your scan under **Brain**. The same menu takes you back to the average brain.

If the size over your face looks off, use the **Size** slider.

## If something goes wrong

| Message | What to do |
|---|---|
| No 3D T1 series was recognized | It lists the series it found. If one is your T1, run the line below this table with its number. |
| The folder holds more than one person or visit | Choose the folder of a single visit. |
| The slices are too thick, or only part of the head is covered | This scan will not work. Ask whether a 3D T1 exists. |
| This version of DSI Studio lacks a file | Install the version in step 4. |
| Some free Python packages are missing | Do step 3 again, in the same project folder. |
| The eyes were not clear | The face was probably removed from the scan. It still works; set the size with the slider. |
| There is already a brain with that name | Choose another name. |

```bash
.venv/bin/python3 tools/import_t1.py "/path/to/your/DICOM folder" --series 5 --name "My brain"
```

## Your privacy

- The import runs with networking blocked, so your scan cannot leave your Mac while it works.
- Your original scan is not copied. Names, dates and IDs in it are not kept.
- The result is saved in `~/Library/Application Support/BrainMirror/brains`. It includes the outline of your face, so treat it as personal.
- To remove a brain, delete its folder there. In Finder, use **Go > Go to Folder** and paste that path.

## How well it is tested

The steps were run from start to finish on an Apple silicon Mac with a stand-in: the average head, stretched, turned and saved as DICOM files. It
has not yet been tried on a real person's scan. Real heads differ more, so region borders in particular are approximate.

## Optional: let Claude Code help

[Claude Code](https://claude.com/claude-code) is an AI assistant that can run setup steps on your Mac. It is a separate product with its own account and
terms, and BrainMirror works without it. What it reads is sent to its maker, Anthropic, so keep the scan itself out of the conversation: do not
attach images or DICOM files, and do step 5 yourself.

Open it in the project folder and paste this:

```text
Help me set up BrainMirror's scan importer by following steps 3 and 4 of docs/your-own-scan.md.
Explain each step, and ask before you download or install anything.
Do not open, list or read my MRI files. I will run step 5 myself.
```
