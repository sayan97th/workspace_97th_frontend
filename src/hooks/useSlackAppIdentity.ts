"use client";
import { useCallback, useEffect, useState } from "react";
import { apiErrorMessage } from "@/services/profile-preferences.service";
import { slackService } from "@/services/slack.service";
import type { SlackAppIdentityDto, SlackAppKey } from "@/types/slack";

export type SlackAppIdentityApi = {
  identity: SlackAppIdentityDto | null;
  is_loading: boolean;
  is_renaming: boolean;
  error: string | null;
  notice: string | null;
  refresh: () => Promise<void>;
  /** Resolves to true when Slack accepted the new name. */
  rename: (configuration_token: string) => Promise<boolean>;
};

/**
 * How Slack names the app `app_key` and its bot, plus the rename to the product name. Errors stay
 * local to the "Name in Slack" card so they show next to the token field.
 */
export function useSlackAppIdentity(app_key: SlackAppKey | null): SlackAppIdentityApi {
  const [identity, setIdentity] = useState<SlackAppIdentityDto | null>(null);
  const [is_loading, setIsLoading] = useState(false);
  const [is_renaming, setIsRenaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (refresh: boolean) => {
      if (!app_key) return;
      setIsLoading(true);
      setError(null);
      try {
        setIdentity(await slackService.getAppIdentity(app_key, refresh));
      } catch (failure) {
        setError(apiErrorMessage(failure, "Could not read the name Slack uses."));
      } finally {
        setIsLoading(false);
      }
    },
    [app_key]
  );

  useEffect(() => {
    setIdentity(null);
    setNotice(null);
    void load(false);
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  const rename = useCallback(
    async (configuration_token: string) => {
      if (!app_key) return false;
      setIsRenaming(true);
      setError(null);
      setNotice(null);
      try {
        const response = await slackService.renameApp(app_key, configuration_token);
        setIdentity(response.identity);
        setNotice(response.message);
        return true;
      } catch (failure) {
        setError(apiErrorMessage(failure, "Slack did not accept the new name."));
        return false;
      } finally {
        setIsRenaming(false);
      }
    },
    [app_key]
  );

  return { identity, is_loading, is_renaming, error, notice, refresh, rename };
}
