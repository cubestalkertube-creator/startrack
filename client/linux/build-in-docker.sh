#!/bin/sh
# Сборка AppImage внутри контейнера startrack-linux-build (запускает scripts/linux.mjs).
# /src — папка client, интерфейс в /src/dist уже собран. Результат:
# /src/src-tauri/target/linux/Startrack_<версия>_x86_64.AppImage
set -e
cd /src/linux
cargo build --release
VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -n1)
REL="${CARGO_TARGET_DIR:-target}/release"
CEF_BIN="$REL"
if [ ! -e "$CEF_BIN/libcef.so" ]; then
  FOUND_CEF=$(find /cef "${CARGO_TARGET_DIR:-target}" -type f -name 'libcef.so' 2>/dev/null | head -n1)
  [ -n "$FOUND_CEF" ] && CEF_BIN=$(dirname "$FOUND_CEF")
fi

APPDIR=/tmp/Startrack.AppDir
LIB="$APPDIR/usr/lib/startrack"
rm -rf "$APPDIR"
mkdir -p "$LIB/locales"
cp "$REL/startrack" "$LIB/"
for f in libcef.so libvk_swiftshader.so libvulkan.so.1 vk_swiftshader_icd.json icudtl.dat v8_context_snapshot.bin \
         resources.pak chrome_100_percent.pak chrome_200_percent.pak; do
  if [ -e "$REL/$f" ]; then cp "$REL/$f" "$LIB/"
  elif [ -e "$CEF_BIN/$f" ]; then cp "$CEF_BIN/$f" "$LIB/"
  elif [ -e "$CEF_BIN/../Resources/$f" ]; then cp "$CEF_BIN/../Resources/$f" "$LIB/"
  fi
done
# libEGL/libGLESv2 есть не во всех версиях CEF
for f in libEGL.so libGLESv2.so; do
  if [ -e "$REL/$f" ]; then cp "$REL/$f" "$LIB/"
  elif [ -e "$CEF_BIN/$f" ]; then cp "$CEF_BIN/$f" "$LIB/"
  fi
done
# интерфейс на русском, en-US — запасной
LOC_DIR=""
for d in "$REL/locales" "$CEF_BIN/locales" "$CEF_BIN/../Resources/locales"; do
  [ -f "$d/ru.pak" ] && LOC_DIR="$d" && break
done
if [ -z "$LOC_DIR" ]; then
  FOUND_LOC=$(find /cef "${CARGO_TARGET_DIR:-target}" -type f -name 'ru.pak' 2>/dev/null | head -n1)
  [ -n "$FOUND_LOC" ] && LOC_DIR=$(dirname "$FOUND_LOC")
fi
if [ -n "$LOC_DIR" ]; then
  for loc in ru.pak en-US.pak; do
    [ -f "$LOC_DIR/$loc" ] && cp "$LOC_DIR/$loc" "$LIB/locales/"
  done
fi
# в libcef.so из архива CEF отладочные символы — без них он в несколько раз меньше
for f in "$LIB/libcef.so" "$LIB/libvk_swiftshader.so"; do
  [ -f "$f" ] && strip --strip-unneeded "$f"
done
# Chromium loads PulseAudio dynamically, including on PipeWire desktops.
cp -L /usr/lib/x86_64-linux-gnu/libpulse.so.0 "$LIB/"
cp -L /usr/lib/x86_64-linux-gnu/libasyncns.so.0 "$LIB/"
cp -L /usr/lib/x86_64-linux-gnu/pulseaudio/libpulsecommon-*.so "$LIB/"

cat > "$APPDIR/AppRun" <<'EOF'
#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
export LD_LIBRARY_PATH="$HERE/usr/lib/startrack${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "$HERE/usr/lib/startrack/startrack" "$@"
EOF
chmod +x "$APPDIR/AppRun"
cp ../src-tauri/icons/128x128@2x.png "$APPDIR/startrack.png"
cp "$APPDIR/startrack.png" "$APPDIR/.DirIcon"
cat > "$APPDIR/startrack.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Startrack
Comment=Мессенджер: друзья, сообщения, звонки и демонстрация экрана
Exec=startrack %U
Icon=startrack
Categories=Network;InstantMessaging;Chat;
Terminal=false
X-AppImage-Version=$VERSION
EOF

# appimagetool (своей версии рантайм внутри: libfuse2 на компьютере не нужен)
TOOL=/opt/cargo/appimagetool-1.9.1
if [ ! -x "$TOOL" ]; then
  curl -sSfL -o "$TOOL" https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage
  chmod +x "$TOOL"
fi
OUT=/src/src-tauri/target/linux
mkdir -p "$OUT"
ARCH=x86_64 "$TOOL" --appimage-extract-and-run --no-appstream "$APPDIR" "$OUT/Startrack_${VERSION}_x86_64.AppImage"
ls -la "$OUT"
# в CI папка принадлежит не root — возвращаем владельца, чтобы рядом можно было положить подпись
chown -R "$(stat -c %u:%g /src)" "$OUT" Cargo.lock 2>/dev/null || true
