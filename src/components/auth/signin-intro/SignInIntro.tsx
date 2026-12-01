"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  SIGNIN_INTRO_BAND_SAMPLE_MS,
  SIGNIN_INTRO_COMPACT_ASPECT,
  SIGNIN_INTRO_COMPACT_QUERY,
  SIGNIN_INTRO_EXIT_MS,
  SIGNIN_INTRO_MAX_DURATION_S,
  SIGNIN_INTRO_STALL_TIMEOUT_MS,
  SIGNIN_INTRO_WIDE_ASPECT,
  type IntroSource,
} from "./signin-intro.config";
import { createEdgeColorSampler, getBandAxis, type BandAxis } from "./edge-color-sampler";
import "./signin-intro.scss";

/**
 * intro: the video plays full screen, the sign in form waits hidden underneath.
 * outro: the video gives way while the card rises in (see signin-intro.scss).
 * done:  the overlay is gone.
 */
type IntroPhase = "intro" | "outro" | "done";

/**
 * handoff: the video ended on its last frame, which is the page behind the card, so the video
 *          dissolves into the page and only the card arrives.
 * lift:    skipped or interrupted mid video, the video lifts away and the wordmark rises in.
 * instant: no animation at all (reduced motion, nothing could load).
 */
type FinishMode = "handoff" | "lift" | "instant";
type ExitMode = Exclude<FinishMode, "instant">;

type NetworkInformationLike = { saveData?: boolean };

const escapeAttribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * The <video> is written as plain HTML on purpose. React leaves `muted` out of server HTML
 * (it only sets the property after hydration), and iOS Safari refuses to autoplay a video
 * without that attribute. As markup, `autoplay muted playsinline` are there from the first
 * byte, so iPhones start the video while the page is still loading.
 */
const buildVideoMarkup = (sources: readonly IntroSource[]) =>
  `<video class="signin-intro__video" autoplay muted playsinline webkit-playsinline preload="auto" disablepictureinpicture disableremoteplayback x-webkit-airplay="deny" tabindex="-1">${sources
    .map(
      (source) =>
        `<source src="${escapeAttribute(source.src)}" type="${escapeAttribute(source.type)}"${
          source.media ? ` media="${escapeAttribute(source.media)}"` : ""
        }>`
    )
    .join("")}</video>`;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const prefersSavedData = () =>
  (navigator as Navigator & { connection?: NetworkInformationLike }).connection?.saveData === true;

/**
 * Full screen brand intro shown before the sign in form, on every visit.
 *
 * Rendered on the server, so it covers the page from the very first paint and the form never
 * flashes before it. `sources` are the video files found on disk (the page does not render the
 * intro at all when there are none). Reduced motion, Save Data, blocked autoplay, a failed
 * download or a stall all fall through to the form.
 */
export default function SignInIntro({ sources }: { sources: readonly IntroSource[] }) {
  const [phase, setPhase] = useState<IntroPhase>("intro");
  const [exit_mode, setExitMode] = useState<ExitMode>("lift");
  const phase_ref = useRef<IntroPhase>("intro");

  const finishIntro = useCallback((mode: FinishMode = "lift") => {
    if (phase_ref.current !== "intro") return;
    const next_phase: IntroPhase = mode === "instant" ? "done" : "outro";
    phase_ref.current = next_phase;
    if (mode !== "instant") setExitMode(mode);
    setPhase(next_phase);
  }, []);

  // Escape skips, like the Skip intro button.
  useEffect(() => {
    if (phase !== "intro") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") finishIntro();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [phase, finishIntro]);

  // The overlay unmounts once the exit choreography has played.
  useEffect(() => {
    if (phase !== "outro") return;
    const exit_timer = window.setTimeout(() => {
      phase_ref.current = "done";
      setPhase("done");
    }, SIGNIN_INTRO_EXIT_MS);
    return () => window.clearTimeout(exit_timer);
  }, [phase]);

  // Hand the keyboard to the form. Skipped on touch screens so no keyboard pops up.
  useEffect(() => {
    if (phase !== "done") return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const email_input = document.getElementById("email");
    if (email_input instanceof HTMLInputElement && !email_input.value) email_input.focus({ preventScroll: true });
  }, [phase]);

  // Nothing to play: never cover the form (the page already checks, this guards other callers).
  if (phase === "done" || sources.length === 0) return null;

  return <SignInIntroOverlay phase={phase} exit_mode={exit_mode} sources={sources} onFinish={finishIntro} />;
}

type SignInIntroOverlayProps = {
  phase: Exclude<IntroPhase, "done">;
  exit_mode: ExitMode;
  sources: readonly IntroSource[];
  onFinish: (mode?: FinishMode) => void;
};

function SignInIntroOverlay({ phase, exit_mode, sources, onFinish }: SignInIntroOverlayProps) {
  const root_ref = useRef<HTMLDivElement>(null);
  const media_ref = useRef<HTMLDivElement>(null);
  const video_markup = useMemo(() => buildVideoMarkup(sources), [sources]);

  // Playback, framing and letterbox wiring. The browser may have started the video before
  // hydration, so the current state is read first instead of waiting for events already fired.
  useEffect(() => {
    const root = root_ref.current;
    const video = media_ref.current?.querySelector("video");
    if (!root || !video) return;

    if (prefersReducedMotion()) {
      onFinish("instant");
      return;
    }
    if (prefersSavedData()) {
      video.preload = "none";
      video.pause();
      onFinish();
      return;
    }

    const sampleEdgeColors = createEdgeColorSampler();
    let band_axis: BandAxis = "none";
    let band_start = "";
    let band_end = "";
    let last_sample_at = -Infinity;
    let frame_id = 0;
    let stall_timer = 0;

    // Fits the whole video on screen and decides which sides get bands. The real aspect
    // comes from the file once known, until then from the framing the screen shape implies.
    const updateFraming = () => {
      const video_aspect =
        video.videoWidth && video.videoHeight
          ? video.videoWidth / video.videoHeight
          : window.matchMedia(SIGNIN_INTRO_COMPACT_QUERY).matches
            ? SIGNIN_INTRO_COMPACT_ASPECT
            : SIGNIN_INTRO_WIDE_ASPECT;
      root.style.setProperty("--signin-intro-aspect", String(video_aspect));
      band_axis = getBandAxis(root.clientWidth, root.clientHeight, video_aspect);
      root.dataset.bands = band_axis;
      last_sample_at = -Infinity;
    };

    const paintBands = (now: number) => {
      if (!sampleEdgeColors || band_axis === "none" || now - last_sample_at < SIGNIN_INTRO_BAND_SAMPLE_MS) return;
      last_sample_at = now;
      const colors = sampleEdgeColors(video, band_axis);
      if (!colors) return;
      if (colors.start !== band_start) {
        band_start = colors.start;
        root.style.setProperty("--signin-intro-band-start", band_start);
      }
      if (colors.end !== band_end) {
        band_end = colors.end;
        root.style.setProperty("--signin-intro-band-end", band_end);
      }
    };

    // Runs until the overlay unmounts, so the bands keep matching while the video lifts away.
    // Also caps the intro length: past the limit the frame is already the red page, so it
    // hands off exactly as if the video had ended (onFinish ignores repeat calls).
    const syncPlayback = (now: number) => {
      if (video.currentTime >= SIGNIN_INTRO_MAX_DURATION_S) {
        video.pause();
        onFinish("handoff");
      }
      paintBands(now);
      frame_id = window.requestAnimationFrame(syncPlayback);
    };

    // A background tab does not play, so the timer only counts while the page is visible.
    const armStallTimer = () => {
      window.clearTimeout(stall_timer);
      stall_timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") onFinish();
        else armStallTimer();
      }, SIGNIN_INTRO_STALL_TIMEOUT_MS);
    };

    const handlePlaying = () => {
      window.clearTimeout(stall_timer);
      window.cancelAnimationFrame(frame_id);
      frame_id = window.requestAnimationFrame(syncPlayback);
    };

    // The last frame is the page behind the card, so the video can dissolve into it.
    const handleEnded = () => onFinish("handoff");

    // Runtime safety net for a file that existed when the page rendered but cannot be loaded
    // now (deleted since, blocked by a proxy, unsupported codec). <source> errors do not
    // bubble, the capture phase still sees them. Only the last source failing means there is
    // nothing left to try. A video with no usable source at all goes straight to the form.
    const handleSourceError = (event: Event) => {
      if (event.target !== video && event.target !== video.lastElementChild) return;
      onFinish(video.readyState === HTMLMediaElement.HAVE_NOTHING ? "instant" : "lift");
    };

    updateFraming();
    window.addEventListener("resize", updateFraming);
    video.addEventListener("loadedmetadata", updateFraming);
    video.addEventListener("playing", handlePlaying);
    video.addEventListener("waiting", armStallTimer);
    video.addEventListener("ended", handleEnded);
    video.addEventListener("error", handleSourceError, true);

    // Every source may have failed before hydration attached the listeners above (the browser
    // starts loading from the server HTML), in which case no error event is coming anymore.
    if (video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE || video.error) {
      onFinish(video.readyState === HTMLMediaElement.HAVE_NOTHING ? "instant" : "lift");
    } else if (video.ended) {
      onFinish("handoff");
    } else if (!video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      handlePlaying();
    } else {
      armStallTimer();
      video.play()?.catch((error: DOMException) => {
        // Autoplay blocked (iOS Low Power Mode, strict browser settings): go to the form.
        if (error.name !== "AbortError") onFinish();
      });
    }

    return () => {
      window.cancelAnimationFrame(frame_id);
      window.clearTimeout(stall_timer);
      window.removeEventListener("resize", updateFraming);
      video.removeEventListener("loadedmetadata", updateFraming);
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("waiting", armStallTimer);
      video.removeEventListener("ended", handleEnded);
      video.removeEventListener("error", handleSourceError, true);
    };
  }, [onFinish]);

  return (
    <div ref={root_ref} className="signin-intro" data-phase={phase} data-exit={phase === "outro" ? exit_mode : undefined}>
      <div className="signin-intro__stage" aria-hidden="true">
        <div className="signin-intro__frame">
          <div className="signin-intro__band signin-intro__band--start" />
          <div className="signin-intro__band signin-intro__band--end" />
          <div
            ref={media_ref}
            className="signin-intro__media"
            onContextMenu={(event) => event.preventDefault()}
            dangerouslySetInnerHTML={{ __html: video_markup }}
          />
        </div>
        <div className="signin-intro__veil" />
      </div>

      <button
        type="button"
        className="signin-intro__skip"
        onClick={() => onFinish()}
        disabled={phase !== "intro"}
        aria-keyshortcuts="Escape"
      >
        Skip intro
        <ArrowRight className="signin-intro__skip-icon" aria-hidden="true" />
      </button>
    </div>
  );
}
