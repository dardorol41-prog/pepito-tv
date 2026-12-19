#!/usr/bin/env bash
# Fabrica PEPITO-TV.apk. Lo corre GitHub (ver .github/workflows/apk.yml).
set -euo pipefail
cd "$(dirname "$0")/.."

SDK="${ANDROID_HOME:?falta el SDK de Android}"
BT="$(ls -d "$SDK"/build-tools/* | grep -E '/[0-9.]+$' | sort -V | tail -1)"
JAR="$(ls "$SDK"/platforms/*/android.jar | grep -E '/android-[0-9]+/' | sort -V | tail -1)"
NUMERO="${GITHUB_RUN_NUMBER:-1}"
echo "Herramientas: $BT"; echo "Android: $JAR"

T=build; rm -rf "$T"; mkdir -p "$T"/{res/drawable-xhdpi,assets,clases,dex}

# 1. La app web, con el reproductor adentro y la dirección de la lista en internet
cp pepito-tv/{index.html,app.js,estilo.css,canales.json,config.js} "$T/assets/"
HLS='https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js'
curl -fsSL --retry 3 "$HLS" -o "$T/assets/hls.min.js"
echo "d016c1230496ee59f3f5b01c16cce4cc01b5a1d3d357adec200c908b131ebe49  $T/assets/hls.min.js" | sha256sum -c -
sed -i "s#$HLS#hls.min.js#" "$T/assets/index.html"
grep -q 'src="hls.min.js"' "$T/assets/index.html"
{
  echo "window.PEPITO_LISTA = '${LISTA_URL:-}';"
  echo "window.PepitoNativo = { abrirApp: function (p, n) { window.prompt('pepito:abrirApp', JSON.stringify({ paquete: p, nombre: n })); } };"
} > "$T/assets/config.js"

# 2. Ícono, banner y manifiesto
cp android/icono.png android/banner.png "$T/res/drawable-xhdpi/"
"$BT/aapt2" compile --dir "$T/res" -o "$T/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest android/AndroidManifest.xml \
  --min-sdk-version 21 --target-sdk-version 34 \
  --version-code "$NUMERO" --version-name "1.$NUMERO" \
  -A "$T/assets" -o "$T/base.apk" "$T/res.zip"

# 3. El código
javac -encoding UTF-8 --release 8 -Xlint:-options -classpath "$JAR" -d "$T/clases" android/MainActivity.java
find "$T/clases" -name '*.class' -print0 | xargs -0 "$BT/d8" --release --lib "$JAR" --min-api 21 --output "$T/dex"
(cd "$T/dex" && zip -q ../base.apk classes.dex)
"$BT/zipalign" -f 4 "$T/base.apk" "$T/alineado.apk"

# 4. La firma. Sin una firma propia guardada en GitHub se usa una descartable,
#    y entonces para instalar una versión nueva hay que desinstalar la anterior.
if [ -n "${FIRMA_BASE64:-}" ] && [ -n "${FIRMA_CLAVE:-}" ]; then
  echo "$FIRMA_BASE64" | base64 -d > "$T/firma.p12"
else
  echo "::warning::APK de prueba con firma descartable"
  FIRMA_CLAVE=descartable
  keytool -genkeypair -keystore "$T/firma.p12" -storetype PKCS12 -storepass "$FIRMA_CLAVE" \
    -alias pepito -dname 'CN=PEPITO TV' -keyalg RSA -keysize 2048 -validity 10000
fi
export FIRMA_CLAVE
"$BT/apksigner" sign --ks "$T/firma.p12" --ks-type PKCS12 --ks-pass env:FIRMA_CLAVE \
  --out PEPITO-TV.apk "$T/alineado.apk"
rm -f "$T/firma.p12"

# 5. Control final
"$BT/apksigner" verify --verbose PEPITO-TV.apk
"$BT/aapt2" dump badging PEPITO-TV.apk | tee "$T/datos.txt"
grep -q "leanback-launchable-activity: name='tv.pepito.app.MainActivity'" "$T/datos.txt"
for f in index.html app.js estilo.css canales.json config.js hls.min.js; do
  unzip -l PEPITO-TV.apk "assets/$f" > /dev/null
done
ls -l PEPITO-TV.apk
