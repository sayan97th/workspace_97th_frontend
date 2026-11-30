/**
 * Sign in intro settings, shared by the sign in page (server) and `SignInIntro` (client).
 * The video files are produced by `scripts/video/encode-signin-intro.sh`.
 */

/** Session cookie set when the intro starts, so it plays once per browser session. */
export const SIGNIN_INTRO_COOKIE = "blueprint_signin_intro";

/** `/signin?intro=replay` plays the intro again even when the cookie is set (design review, QA). */
export const SIGNIN_INTRO_REPLAY_PARAM = "replay";

/**
 * Sources in order of preference. The browser takes the first `type` it can decode,
 * so AV1 (about 200 KB) wins wherever it is supported and H.264 (about 500 KB) covers the rest.
 */
export const SIGNIN_INTRO_SOURCES = [
  { src: "/videos/signin-intro/blueprint-intro.av1.mp4", type: 'video/mp4; codecs="av01.0.08M.08"' },
  { src: "/videos/signin-intro/blueprint-intro.h264.mp4", type: 'video/mp4; codecs="avc1.640028"' },
] as const;

/**
 * Second at which the video wipes from ink to brand red. Phones in portrait show the video
 * letterboxed, and the bands switch color here so they stay part of the frame.
 */
export const SIGNIN_INTRO_EMBER_SCENE_AT = 6.8;

/** If playback has not started (or stalls) for this long, the intro gives way to the form. */
export const SIGNIN_INTRO_STALL_TIMEOUT_MS = 3500;

/**
 * Length of the exit choreography, after which the overlay unmounts.
 * Keep in sync with `$exit_total_ms` in `signin-intro.scss`.
 */
export const SIGNIN_INTRO_EXIT_MS = 1800;
