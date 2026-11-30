import SignInForm from "@/components/auth/SignInForm";
import { readSearchParam } from "@/components/auth/AuthPrimitives";
import SignInIntro from "@/components/auth/signin-intro/SignInIntro";
import { SIGNIN_INTRO_COOKIE, SIGNIN_INTRO_REPLAY_PARAM } from "@/components/auth/signin-intro/signin-intro.config";
import { getAvailableIntroSources } from "@/components/auth/signin-intro/signin-intro.server";
import { Metadata } from "next";
import { cookies } from "next/headers";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to Blueprint",
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Search params are read here on the server instead of with `useSearchParams` in the form,
// so the form is part of the first HTML paint rather than appearing after hydration.
export default async function SignIn({ searchParams }: Props) {
  const search_params = await searchParams;
  const cookie_store = await cookies();

  const error_code = readSearchParam(search_params.error);
  const is_intro_replay = readSearchParam(search_params.intro) === SIGNIN_INTRO_REPLAY_PARAM;

  // The intro is decided here, not on the client, so it is in the first paint and the form
  // never flashes before it. It plays once per browser session, and never on the way back
  // from a failed Google sign in, where the error message matters more.
  const should_play_intro = is_intro_replay || (!error_code && !cookie_store.has(SIGNIN_INTRO_COOKIE));

  // The videos are not in git, so they can be missing (fresh clone, release built without
  // them). Without files there is no intro, the form shows right away instead of an error.
  const intro_sources = should_play_intro ? await getAvailableIntroSources() : [];

  return (
    <>
      {intro_sources.length > 0 ? <SignInIntro sources={intro_sources} /> : null}
      <SignInForm callback_url={readSearchParam(search_params.callbackUrl)} error_code={error_code} />
    </>
  );
}
