#!/bin/zsh -l
# Builds the Mac app. Needs Apple's command line tools (xcode-select --install).
#   npm run app      BrainMirror.app in the project folder; reads the page from that folder
#   npm run release  release/BrainMirror-<version>-mac.zip; everything inside, for any Mac with macOS 13 or later
# To avoid macOS's "unidentified developer" warning, set SIGN_ID to a Developer ID Application certificate and
# NOTARY to a notarytool keychain profile before running npm run release.
set -e
here="${0:A:h}"; root="${here:h:h}"; app="$root/BrainMirror.app"
version="$(sed -nE 's/.*"version": "([^"]+)".*/\1/p' "$root/package.json")"; release=""; [[ "$1" == --release ]] && release=1; tmp="$(mktemp -d)"; new="$tmp/BrainMirror.app"
mkdir -p "$new/Contents/MacOS" "$new/Contents/Resources" "$tmp/AppIcon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s "$here/icon.png" --out "$tmp/AppIcon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$here/icon.png" --out "$tmp/AppIcon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$tmp/AppIcon.iconset" -o "$new/Contents/Resources/AppIcon.icns"
archs=("$(uname -m)"); [[ -n $release ]] && archs=(arm64 x86_64)
for a in $archs; do swiftc -O -target "$a-apple-macos13.0" "$here/main.swift" "$here/server.swift" "$here/update.swift" -o "$tmp/bm-$a" & done; wait
lipo -create "$tmp"/bm-* -output "$new/Contents/MacOS/BrainMirror"
if [[ -n $release ]]; then cp -R "$root/dist" "$new/Contents/Resources/site"; where=""; else where="<key>BMFolder</key><string>$root</string>"; fi
cat > "$new/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>BrainMirror</string>
<key>CFBundleDisplayName</key><string>BrainMirror</string>
<key>CFBundleIdentifier</key><string>com.cortexbio.brainmirror</string>
<key>CFBundleExecutable</key><string>BrainMirror</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$version</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.education</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSPrincipalClass</key><string>NSApplication</string>
<key>NSCameraUsageDescription</key><string>BrainMirror uses the camera to place the brain on your head. The video stays on this Mac.</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
$where
</dict></plist>
P
plutil -lint "$new/Contents/Info.plist" >/dev/null
if [[ -n $release && -n $SIGN_ID ]]; then
  print '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>com.apple.security.device.camera</key><true/></dict></plist>' > "$tmp/camera.plist"
  codesign --force --options runtime --timestamp --entitlements "$tmp/camera.plist" --sign "$SIGN_ID" "$new"
else codesign --force --sign - "$new"; fi
if [[ -z $release ]]; then rm -rf "$app"; mv "$new" "$app"; rm -rf "$tmp"; touch "$app"; echo "Built $app"; exit; fi
mkdir -p "$root/release"; zip="$root/release/BrainMirror-$version-mac.zip"; rm -f "$zip"
if [[ -n $SIGN_ID && -n $NOTARY ]]; then ditto -c -k --keepParent "$new" "$tmp/n.zip"; xcrun notarytool submit "$tmp/n.zip" --keychain-profile "$NOTARY" --wait; xcrun stapler staple "$new"; fi
ditto -c -k --keepParent "$new" "$zip"; rm -rf "$tmp"
echo "Built $zip ($(du -h "$zip" | cut -f1 | tr -d ' '))"
