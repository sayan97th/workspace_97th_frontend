#!/usr/bin/env bash
# Encodes the sign in intro video for the web.
#
# Usage: bash scripts/video/encode-signin-intro.sh [source_video]
# Default source: src/video/blueprint_login.mp4 (the 1920x1080 master from design, not served).
#
# Videos are git ignored. Run this on any machine that builds a release (scripts/deploy copies
# public/ from disk), otherwise the sign in page skips the intro and shows the form directly.
#
# Two framings, each in two codecs (served by Next from public/videos/signin-intro):
#   wide     full 16:9 frame, for PC, TV, landscape tablets and phones
#   compact  1312x1080 center cut that still holds the logo and every pill, for iPhone,
#            iPad and any narrow or portrait screen (content shows about 1.5x larger)
#   *.av1.mp4   AV1, first choice (Chrome, Edge, Firefox, Android, Safari on M3/A17+)
#   *.h264.mp4  H.264, universal fallback (every browser, TV and older iPhone)
#
# Files have no audio, BT.709 color tags (so Safari and Chrome render the same colors) and
# "faststart" (index first, playback starts before the download ends). Keep the names in
# sync with SIGNIN_INTRO_SOURCES in src/components/auth/signin-intro/signin-intro.config.ts.
set -euo pipefail

source_video="${1:-src/video/blueprint_login.mp4}"
output_dir="public/videos/signin-intro"

# Horizontal window of the compact cut. Measured on the master: across the whole video the
# content stays between x=392 and x=1668, this keeps about 20px of air on each side.
compact_crop="crop=1312:1080:372:0"

# Length of the served intro, in seconds (client request: no longer than 7s). The master's
# animation ends at 6.94s on the red page frame, the rest is that frame held still, so the cut
# loses nothing and still ends on the frame the sign in page hands off to.
# Keep in sync with SIGNIN_INTRO_MAX_DURATION_S in signin-intro.config.ts.
intro_duration_s="7"

if [ ! -f "$source_video" ]; then
  echo "Source video not found: $source_video" >&2
  exit 1
fi

command -v ffmpeg >/dev/null || { echo "ffmpeg is required" >&2; exit 1; }
mkdir -p "$output_dir"

color_tags=(-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv)

encodeAv1() {
  local filter="$1" output="$2"
  ffmpeg -v error -y -i "$source_video" -t "$intro_duration_s" -an -vf "$filter" \
    -c:v libsvtav1 -preset 5 -crf 34 -g 60 -pix_fmt yuv420p "${color_tags[@]}" \
    -movflags +faststart "$output"
}

encodeH264() {
  local filter="$1" output="$2"
  ffmpeg -v error -y -i "$source_video" -t "$intro_duration_s" -an -vf "$filter" \
    -c:v libx264 -preset slow -crf 22 -tune animation \
    -profile:v high -level:v 4.0 -pix_fmt yuv420p -g 60 "${color_tags[@]}" \
    -movflags +faststart "$output"
}

encodeAv1 "null" "$output_dir/blueprint-intro-wide.av1.mp4"
encodeH264 "null" "$output_dir/blueprint-intro-wide.h264.mp4"
encodeAv1 "$compact_crop" "$output_dir/blueprint-intro-compact.av1.mp4"
encodeH264 "$compact_crop" "$output_dir/blueprint-intro-compact.h264.mp4"

ls -lh "$output_dir"
