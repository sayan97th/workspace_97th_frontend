import { stat } from "node:fs/promises";
import path from "node:path";
import { SIGNIN_INTRO_SOURCES, type IntroSource } from "./signin-intro.config";

/**
 * Server only. The intro videos are not in git (see .gitignore), so a fresh clone, a teammate's
 * machine or a release built without them has no files to play. This checks the disk before
 * the sign in page renders, so the intro is only offered when there is something to show.
 */

// `public/` sits in the working directory: the project root under `next dev`, and the release
// folder in production (scripts/deploy copies public/ next to server.js, which runs from there).
const public_dir = path.join(process.cwd(), "public");

let has_warned_missing = false;

const isPlayableFile = async (public_path: string) => {
  try {
    const file_stats = await stat(path.join(public_dir, public_path));
    // An empty file (an interrupted copy or encode) would fail to play just like a missing one.
    return file_stats.isFile() && file_stats.size > 0;
  } catch {
    return false;
  }
};

/**
 * The intro sources that exist on disk, in preference order. Empty when none do, and then the
 * page skips the intro. The last one is always made unconditional (no `media`), so every screen
 * shape still gets a video when only one framing was encoded.
 */
export const getAvailableIntroSources = async (): Promise<IntroSource[]> => {
  const playable_flags = await Promise.all(SIGNIN_INTRO_SOURCES.map((source) => isPlayableFile(source.src)));
  const available_sources = SIGNIN_INTRO_SOURCES.filter((_, index) => playable_flags[index]);

  if (available_sources.length === 0) {
    if (process.env.NODE_ENV !== "production" && !has_warned_missing) {
      has_warned_missing = true;
      console.warn(
        "[signin-intro] No intro videos found in public/videos/signin-intro, the sign in page will skip the intro. " +
          "Generate them with: bash scripts/video/encode-signin-intro.sh"
      );
    }
    return [];
  }

  const last_source = available_sources[available_sources.length - 1];
  return [...available_sources.slice(0, -1), { src: last_source.src, type: last_source.type }];
};
