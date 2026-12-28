#!/bin/sh
# Build the optional single-threaded FFmpeg video decoder, using Emscripten
# 3.1.34, make and a POSIX shell. Run from anywhere inside the checkout.
set -eu
root=$(CDPATH= cd "$(dirname "$0")/.." && pwd)
build="$root/build/decoder"
source="$root/build/ffmpeg-8.1.4"
mkdir -p "$build" "$root/site/decoder"
cd "$root/licenses"
echo "8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac  ffmpeg-8.1.4.tar.xz" | shasum -a 256 -c -
if test ! -e "$source/configure"; then
    tar -xJf ffmpeg-8.1.4.tar.xz -C "$root/build"
fi
cd "$build"
if test ! -e ffbuild/config.mak; then
    "$source/configure" --prefix="$build/installed" --arch=wasm32 --target-os=none --enable-cross-compile \
    --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=emnm --strip=emstrip \
    --disable-everything --disable-autodetect --disable-programs --disable-doc \
    --disable-debug --disable-network --disable-pthreads --disable-w32threads --disable-os2threads \
    --disable-asm --disable-inline-asm --disable-symver --disable-runtime-cpudetect \
    --disable-avdevice --disable-avfilter --disable-swresample --disable-encoders \
    --disable-muxers --disable-hwaccels --disable-devices --disable-filters --disable-protocols \
    --enable-static --disable-shared --enable-small \
    --enable-avcodec --enable-avformat --enable-avutil --enable-swscale \
    --enable-demuxer=mov,avi,matroska,asf,mpegts,mpegps,flv,dv,hevc,h264 \
    --enable-decoder=h264,hevc,mjpeg,prores,mpeg4,msmpeg4v3,mpeg2video,mpeg1video,h263,vp9,vp8,wmv3,vc1,dvvideo,rawvideo,flv \
    --enable-parser=h264,hevc,mjpeg,mpeg4video,mpegvideo,h263,vp9,vp8,vc1 \
    --extra-cflags="-O3 -msimd128 -fno-strict-aliasing -Wno-error=incompatible-function-pointer-types" \
    --extra-ldflags="-msimd128 -sALLOW_MEMORY_GROWTH=1"
fi
make -j "${JOBS:-4}"
emcc -O3 -msimd128 -fno-strict-aliasing -I"$build" -I"$source" "$root/decoder/reader.c" \
    "$build/libavformat/libavformat.a" "$build/libavcodec/libavcodec.a" \
    "$build/libswscale/libswscale.a" "$build/libavutil/libavutil.a" \
    -sENVIRONMENT=worker -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createReader \
    -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sMAXIMUM_MEMORY=805306368 \
    -sSTACK_SIZE=4194304 -sFILESYSTEM=0 -sDYNAMIC_EXECUTION=0 -sEXIT_RUNTIME=0 \
    -o "$root/site/decoder/ffmpeg.js"

