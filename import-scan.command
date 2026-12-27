#!/bin/zsh
# Double-click to import a T1 MRI. Asks for the scan and a name, then runs tools/import_t1.py.
cd "$(dirname "$0")" || exit 1
kind=$(osascript -e 'button returned of (display dialog "Import a T1 MRI into BrainMirror.\n\nWhich kind of scan do you have?" buttons {"Cancel", "NIfTI file", "DICOM folder"} default button "DICOM folder" with title "BrainMirror")' 2>/dev/null) || exit 0
if [[ $kind == "DICOM folder" ]]; then scan=$(osascript -e 'POSIX path of (choose folder with prompt "Choose the folder of DICOM files")' 2>/dev/null) || exit 0
else scan=$(osascript -e 'POSIX path of (choose file with prompt "Choose the .nii or .nii.gz file")' 2>/dev/null) || exit 0; fi
name=$(osascript -e 'text returned of (display dialog "Name to show in BrainMirror:" default answer "My brain" with title "BrainMirror")' 2>/dev/null) || exit 0
py=""
for p in "$PYTHON" python3 "$HOME/miniforge3/envs/cortexbio/bin/python3" "$HOME/miniforge3/bin/python3"; do
  [[ -n $p ]] && "$p" -c 'import nibabel, numpy, scipy, skimage, torch' 2>/dev/null && { py=$p; break; }
done
if [[ -z $py ]]; then echo "This needs Python 3 with: nibabel numpy scipy scikit-image torch"; echo "Install them with: python3 -m pip install nibabel numpy scipy scikit-image torch"; exit 1; fi
"$py" tools/import_t1.py "$scan" --name "$name"
