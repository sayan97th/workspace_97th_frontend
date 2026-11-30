#!/usr/bin/env bash
# Encodes the sign in intro video for the web.
#
# Usage: bash scripts/video/encode-signin-intro.sh [source_video]
# Default source: src/video/blueprint_login.mp4 (the master export from design, not served).
#
# Output (served by Next from public/):
#   public/videos/signin-intro/blueprint-intro.av1.mp4   AV1, first choice (Chrome, Edge, Firefox, Android, Safari on M3/A17+)
#   public/videos/signin-intro/blueprint-intro.h264.mp4  H.264, universal fallback
#
# Both files have no audio track and "faststart" (index at the front), so playback starts
# before the whole file is downloaded. Keep SIGNIN_INTRO_SOURCES in
# src/components/auth/signin-intro/signin-intro.config.ts in sync with these names.
set -euo pipefail

source_video="${1:-src/video/blueprint_login.mp4}"
output_dir="public/videos/signin-intro"

if [ ! -f "$source_video" ]; then
  echo "Source video not found: $source_video" >&2
  exit 1
fi

command -v ffmpeg >/dev/null || { echo "ffmpeg is required" >&2; exit 1; }
mkdir -p "$output_dir"

# AV1: flat motion graphics compress extremely well, about 10x smaller than the master.
ffmpeg -v error -y -i "$source_video" -an \
  -c:v libsvtav1 -preset 5 -crf 34 -g 60 -pix_fmt yuv420p \
  -movflags +faststart \
  "$output_dir/blueprint-intro.av1.mp4"

# H.264 High@4.0: plays on every browser and device, tuned for flat animation.
ffmpeg -v error -y -i "$source_video" -an \
  -c:v libx264 -preset slow -crf 22 -tune animation \
  -profile:v high -level:v 4.0 -pix_fmt yuv420p -g 60 \
  -movflags +faststart \
  "$output_dir/blueprint-intro.h264.mp4"

ls -lh "$output_dir"
