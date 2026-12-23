#!/bin/bash
# Builds the Mac app into build/Pandemonium.app and build/Pandemonium.zip. Needs Xcode or its command line tools.
# Signs with SIGN_IDENTITY when you set it, otherwise only for this Mac and those you copy it to yourself.
set -euo pipefail
cd "$(dirname "$0")/.."
app=build/Pandemonium.app
rm -rf "$app" build/Pandemonium.zip build/icon.iconset
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" build/icon.iconset
for arch in arm64 x86_64; do
  swiftc -O -swift-version 5 -target "$arch-apple-macos13.0" mac/main.swift -o "build/pandemonium-$arch" &
done
wait
lipo -create build/pandemonium-arm64 build/pandemonium-x86_64 -output "$app/Contents/MacOS/Pandemonium"
rm build/pandemonium-arm64 build/pandemonium-x86_64
swift mac/icon.swift build/icon.iconset
iconutil -c icns build/icon.iconset -o "$app/Contents/Resources/icon.icns"
rm -rf build/icon.iconset
version=$(sed -n 's/^__version__ = "\(.*\)"/\1/p' pandemonium/__init__.py)
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>app.pandemonium.console</string>
<key>CFBundleName</key><string>Pandemonium</string>
<key>CFBundleExecutable</key><string>Pandemonium</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$version</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSLocalNetworkUsageDescription</key><string>To reach your Pandemonium console on this network.</string>
</dict></plist>
PLIST
codesign --force --options runtime --sign "${SIGN_IDENTITY:--}" "$app"
ditto -c -k --keepParent "$app" build/Pandemonium.zip
echo "Built $app"
