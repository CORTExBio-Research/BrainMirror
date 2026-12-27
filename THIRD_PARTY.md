# Credits and licenses

BrainMirror builds on other people's work. BrainMirror's own code is under the Apache License 2.0. **The data below is not:** each part keeps its owner's terms, and anyone who passes it on must do the same.

## Included in this repository
| Part | Files | Source | Terms |
|---|---|---|---|
| All fibers | `public/data/tract_*`, `pool_*`; also drawn in `tools/app/icon.png` and `docs/` | A sample of the HCP-1065 population-averaged tractography atlas ([Yeh 2022](https://brain.labsolver.org/hcp_trk_atlas.html)), and fibers traced by this project's own `tools/trace.py` through the HCP-1065 template and matched to that atlas | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): credit, say what changed, and share changed versions under the same license. Also the Human Connectome Project terms below |
| Fiber counts and simulated activity | `public/data/counts.bin`, `sub_counts.bin`, `sc.bin`, `fc.bin` | Counted from the traced fibers | [HCP Open Access Data Use Terms](https://www.humanconnectome.org/study/hcp-young-adult/document/wu-minn-hcp-consortium-open-access-data-use-terms) |
| Brain template fibers are traced through | not included; `tools/` reads `ICBM152_adult.1mm.fz` | [HCP-1065 template](https://brain.labsolver.org/hcp_template.html), Yeh 2022 | HCP Open Access Data Use Terms |
| MRI, brain surface and scalp | `public/data/t1.bin`, `head_*`, `mesh_*`; `sources/atlas/human.T1W.nii.gz` | ICBM 152 2009b nonlinear asymmetric, McConnell Brain Imaging Centre. The surface was drawn from it by this project | Notice below |
| Region names and borders, deep structures | region labels in `public/data`; `sources/atlas/CerebrA*` | CerebrA, Manera, Dadar, Fonov, Collins | Notice below |
| Thalamic nuclei | `public/data/sub_*`; `sources/atlas/THOMAS*` | [THOMAS atlas](https://springernature.figshare.com/articles/dataset/Metadata_record_for_In_vivo_high-resolution_structural_MRI-based_atlas_of_human_thalamic_nuclei/16601045) | CC0 |
| Pallidum, substantia nigra, subthalamic and red nuclei | `public/data/sub_*`; `sources/atlas/ATAG*` | ATAG basal ganglia atlas, Keuken et al.; this copy is shifted 3 mm to fit the MRI | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| Cortical areas | `mesh_sub.bin`, `tract_sub.bin` in `public/data`; `sources/atlas/HCP-MMP*` | HCP-MMP 1.0, Glasser et al. | HCP Open Access Data Use Terms |
| Spelled-out names of cortical areas | `sources/area_names.txt`, `subs` in `public/data/meta.json` | Names as listed with the HCPex atlas, Huang et al. | Names only; no HCPex atlas data is used |
| Locus coeruleus position | numbers in `tools/hindbrain.py` | Mean positions from Keren et al., Table 1 | Drawn by this project from published numbers |
| Vagus nerve | numbers in `tools/hindbrain.py` | Drawn by hand for this project | Not data |
| Test photo | `public/test/astronaut.png` | NASA portrait of Eileen Collins | Public domain |

The data files were changed from the originals: resampled, simplified, subsampled and converted for the browser.

## Not in the repository
Downloaded during setup. The first two are also inside the released Mac app, with their license files.

| Part | Source | Terms |
|---|---|---|
| three.js 0.188.0 | npm | MIT |
| MediaPipe Tasks Vision 1.5.0 | npm, Google | Apache 2.0 |
| Face Landmarker model | Google; downloaded on first use, never redistributed | See Google's [Face Landmarker page](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) |

## Human Connectome Project terms, in short
You may pass this data on, including changed versions, under the same terms: do not try to identify or contact any participant, follow your
institution's rules, and include the acknowledgment below when you present results. The full text is in `sources/atlas/HCP-MMP_license.txt`.

## Used only by the optional scan importer
[DSI Studio](https://dsi-studio.labsolver.org) (Fang-Cheng Yeh) is not included. People who import a scan install it themselves under its own
license, CC BY-NC-SA 4.0, which is for non-commercial use.

## Please cite
- Yeh, F.-C. Population-based tract-to-region connectome of the human brain and its hierarchical topology. *Nature Communications* 13, 4933 (2022). doi:10.1038/s41467-022-32595-4
- Manera, A. L., Dadar, M., Fonov, V., Collins, D. L. CerebrA, registration and manual label correction of Mindboggle-101 atlas for MNI-ICBM152 template. *Sci Data* 7, 237 (2020).
- Saranathan, M., Iglehart, C., Monti, M., Tourdias, T., Rutt, B. In vivo high-resolution structural MRI-based atlas of human thalamic nuclei. *Sci Data* 8, 275 (2021).
- Glasser, M. F. et al. A multi-modal parcellation of human cerebral cortex. *Nature* 536, 171-178 (2016).
- Keren, N. I. et al. In vivo mapping of the human locus coeruleus. *NeuroImage* 47, 1261-1267 (2009).
- Keuken, M. C. et al. Quantifying inter-individual anatomical variability in the subcortex using 7T structural MRI. *NeuroImage* 94, 40-46 (2014).

Data were provided in part by the Human Connectome Project, WU-Minn Consortium (Principal Investigators: David Van Essen and Kamil Ugurbil; 1U54MH091657) funded by the 16 NIH Institutes and Centers that support the NIH Blueprint for Neuroscience Research; and by the McDonnell Center for Systems Neuroscience at Washington University.

## ICBM 152 and CerebrA notice
Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological Institute, McGill University.
Permission to use, copy, modify, and distribute this software and its documentation for any purpose and without fee is hereby
granted, provided that the above copyright notice appear in all copies. The authors and McGill University make no representations
about the suitability of this software for any purpose. It is provided "as is" without express or implied warranty. The authors are
not responsible for any data loss, equipment damage, property loss, or injury to subjects or patients resulting from the use or
misuse of this software package.
