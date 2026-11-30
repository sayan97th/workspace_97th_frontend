"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  SIGNIN_INTRO_COOKIE,
  SIGNIN_INTRO_EMBER_SCENE_AT,
  SIGNIN_INTRO_EXIT_MS,
  SIGNIN_INTRO_SOURCES,
  SIGNIN_INTRO_STALL_TIMEOUT_MS,
} from "./signin-intro.config";
import "./signin-intro.scss";

/**
 * intro: the video plays full screen, the sign in form waits hidden underneath.
 * outro: the video and two sheets lift away while the form rises in (see signin-intro.scss).
 * done:  the overlay is gone.
 */
type IntroPhase = "intro" | "outro" | "done";

type FinishMode = "animated" | "instant";

type NetworkInformationLike = { saveData?: boolean };

const rememberIntroSeen = () => {
  // Session cookie (no max-age), read by the sign in page on the server.
  document.cookie = `${SIGNIN_INTRO_COOKIE}=seen; path=/; SameSite=Lax`;
};

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const prefersSavedData = () =>
  (navigator as Navigator & { connection?: NetworkInformationLike }).connection?.saveData === true;

/**
 * Full screen brand intro shown before the sign in form, once per browser session.
 *
 * It is rendered on the server, so it covers the page from the very first paint and the
 * form never flashes before it. The video has no controls and cannot be paused or
 * fullscreened, it reads as part of the page. Reduced motion, Save Data, blocked autoplay,
 * a failed download or a stall all fall through to the form.
 */
export default function SignInIntro() {
  const [phase, setPhase] = useState<IntroPhase>("intro");
  const phase_ref = useRef<IntroPhase>("intro");
  const root_ref = useRef<HTMLDivElement>(null);
  const video_ref = useRef<HTMLVideoElement>(null);

  const finishIntro = useCallback((mode: FinishMode = "animated") => {
    if (phase_ref.current !== "intro") return;
    const next_phase: IntroPhase = mode === "instant" ? "done" : "outro";
    phase_ref.current = next_phase;
    setPhase(next_phase);
  }, []);

  // Playback wiring. The browser may have started the video before hydration, so the
  // current state is read first instead of waiting for events that already fired.
  useEffect(() => {
    const video = video_ref.current;
    const root = root_ref.current;
    if (!video || !root) return;

    rememberIntroSeen();

    if (prefersReducedMotion()) {
      finishIntro("instant");
      return;
    }
    if (prefersSavedData()) {
      video.preload = "none";
      finishIntro();
      return;
    }

    let frame_id = 0;
    let stall_timer = 0;
    let current_scene = "";

    // Progress line and letterbox color follow the video frame by frame.
    const syncPlayback = () => {
      if (phase_ref.current !== "intro") return;
      if (video.duration > 0) {
        root.style.setProperty("--signin-intro-progress", String(Math.min(video.currentTime / video.duration, 1)));
      }
      const scene = video.currentTime >= SIGNIN_INTRO_EMBER_SCENE_AT ? "ember" : "ink";
      if (scene !== current_scene) {
        current_scene = scene;
        root.dataset.scene = scene;
      }
      frame_id = window.requestAnimationFrame(syncPlayback);
    };

    // A background tab does not play, so the timer only counts while the page is visible.
    const armStallTimer = () => {
      window.clearTimeout(stall_timer);
      stall_timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") finishIntro();
        else armStallTimer();
      }, SIGNIN_INTRO_STALL_TIMEOUT_MS);
    };

    const handlePlaying = () => {
      window.clearTimeout(stall_timer);
      root.dataset.playing = "true";
      window.cancelAnimationFrame(frame_id);
      frame_id = window.requestAnimationFrame(syncPlayback);
    };

    const handleEnded = () => finishIntro();

    // <source> errors do not bubble, the capture phase still sees them. Only the last
    // source failing means there is nothing left to try.
    const handleSourceError = (event: Event) => {
      if (event.target === video || event.target === video.lastElementChild) finishIntro();
    };

    video.addEventListener("playing", handlePlaying);
    video.addEventListener("waiting", armStallTimer);
    video.addEventListener("ended", handleEnded);
    video.addEventListener("error", handleSourceError, true);

    if (video.ended) {
      finishIntro();
    } else if (!video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      handlePlaying();
    } else {
      armStallTimer();
      // React sets `muted` as a property, not in the server HTML, so set it before playing.
      video.muted = true;
      video.play()?.catch((error: DOMException) => {
        // Autoplay blocked (iOS Low Power Mode, strict browser settings): go to the form.
        if (error.name !== "AbortError") finishIntro();
      });
    }

    return () => {
      window.cancelAnimationFrame(frame_id);
      window.clearTimeout(stall_timer);
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("waiting", armStallTimer);
      video.removeEventListener("ended", handleEnded);
      video.removeEventListener("error", handleSourceError, true);
    };
  }, [finishIntro]);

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

  if (phase === "done") return null;

  return (
    <div ref={root_ref} className="signin-intro" data-phase={phase}>
      {/* Bottom to top: the sheets trail the video when it lifts away. */}
      <div className="signin-intro__sheet signin-intro__sheet--blueprint" aria-hidden="true" />
      <div className="signin-intro__sheet signin-intro__sheet--ember" aria-hidden="true" />

      <div className="signin-intro__stage" aria-hidden="true">
        <div className="signin-intro__frame">
          <video
            ref={video_ref}
            className="signin-intro__video"
            autoPlay
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            disableRemotePlayback
            controls={false}
            tabIndex={-1}
            onContextMenu={(event) => event.preventDefault()}
          >
            {SIGNIN_INTRO_SOURCES.map((source) => (
              <source key={source.src} src={source.src} type={source.type} />
            ))}
          </video>
        </div>
        <div className="signin-intro__veil" />
      </div>

      <div className="signin-intro__progress" aria-hidden="true" />

      <button
        type="button"
        className="signin-intro__skip"
        onClick={() => finishIntro()}
        disabled={phase !== "intro"}
        aria-keyshortcuts="Escape"
      >
        Skip intro
        <ArrowRight className="signin-intro__skip-icon" aria-hidden="true" />
      </button>
    </div>
  );
}
