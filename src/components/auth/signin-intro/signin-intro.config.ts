/**
 * Sign in intro settings, shared by the sign in page (server) and `SignInIntro` (client).
 * The video files are produced by `scripts/video/encode-signin-intro.sh`.
 */

/** Session cookie set when the intro starts, so it plays once per browser session. */
export const SIGNIN_INTRO_COOKIE = "blueprint_signin_intro";

/** `/signin?intro=replay` plays the intro again even when the cookie is set (design review, QA). */
export const SIGNIN_INTRO_REPLAY_PARAM = "replay";

/** Width / height of each framing, see the encode script. */
export const SIGNIN_INTRO_WIDE_ASPECT = 1920 / 1080;
export const SIGNIN_INTRO_COMPACT_ASPECT = 1312 / 1080;

/**
 * Screens narrower than this (width / height) get the compact framing: phones, iPad, square
 * windows. It sits halfway (geometric mean) between the two framings, so each screen gets the
 * one that leaves the least empty space. Keep in sync with `$compact_query` in signin-intro.scss.
 */
export const SIGNIN_INTRO_COMPACT_QUERY = "(max-aspect-ratio: 147/100)";

/** One <source> of the intro video. `src` is a path inside public/. */
export type IntroSource = { src: string; type: string; media?: string };

const AV1_TYPE = 'video/mp4; codecs="av01.0.08M.08"';
const H264_TYPE = 'video/mp4; codecs="avc1.640028"';

/**
 * Sources in order of preference. The browser takes the first one whose `media` matches and
 * whose `type` it can decode: the framing for the screen shape, AV1 (about 200 KB) where
 * supported and H.264 (about 500 KB) everywhere else. The last one has no conditions, so
 * something always plays. Files missing on disk are dropped on the server first, see
 * `getAvailableIntroSources` in signin-intro.server.ts.
 */
export const SIGNIN_INTRO_SOURCES: readonly IntroSource[] = [
  { src: "/videos/signin-intro/blueprint-intro-compact.av1.mp4", type: AV1_TYPE, media: SIGNIN_INTRO_COMPACT_QUERY },
  { src: "/videos/signin-intro/blueprint-intro-compact.h264.mp4", type: H264_TYPE, media: SIGNIN_INTRO_COMPACT_QUERY },
  { src: "/videos/signin-intro/blueprint-intro-wide.av1.mp4", type: AV1_TYPE },
  { src: "/videos/signin-intro/blueprint-intro-wide.h264.mp4", type: H264_TYPE },
];

/** How often the letterbox bands re-sample the video's edge color. */
export const SIGNIN_INTRO_BAND_SAMPLE_MS = 80;

/** If playback has not started (or stalls) for this long, the intro gives way to the form. */
export const SIGNIN_INTRO_STALL_TIMEOUT_MS = 3500;

/**
 * Length of the exit choreography, after which the overlay unmounts.
 * Keep in sync with `$exit_total_ms` in `signin-intro.scss`.
 */
export const SIGNIN_INTRO_EXIT_MS = 1800;
