"use client";
import React, { useState } from "react";
import { AlertTriangle, ArrowRight, AtSign, CheckCircle2, ExternalLink, RefreshCw } from "lucide-react";
import type { SlackAppKey } from "@/types/slack";
import { useSlackAppIdentity } from "@/hooks/useSlackAppIdentity";
import { FIELD_LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_CARD, SECTION_HINT, SECTION_TITLE, TEXT_INPUT } from "@/components/administration/slack/slackAdminStyles";
import styles from "@/components/administration/slack/SlackAppNameCard.module.scss";

const CONFIGURATION_TOKENS_URL = "https://api.slack.com/apps";
const TOKEN_PREFIX = "xoxe.xoxp-";

type MessagePreviewProps = {
  sender_name: string;
  caption: string;
  tone: "old" | "new" | "current";
};

/** One Slack message as members see it, the sender is the bot name. */
const MessagePreview: React.FC<MessagePreviewProps> = ({ sender_name, caption, tone }) => (
  <div className={styles.preview} data-tone={tone}>
    <div className={styles.caption}>{caption}</div>
    <div className={styles.message}>
      <div className={styles.avatar} aria-hidden="true">
        {sender_name.trim().charAt(0).toUpperCase() || "B"}
      </div>
      <div className={styles.body}>
        <div className={styles.header}>
          <span className={styles.sender} title={sender_name}>
            {sender_name}
          </span>
          <span className={styles.badge}>APP</span>
          <span className={styles.time}>9:41 AM</span>
        </div>
        <div className={styles.text}>
          <b>Launch plan</b> moved to <b>Done</b>
        </div>
      </div>
    </div>
  </div>
);

type FactProps = {
  label: string;
  value: string | null;
  /** Null for a value that is only informative. */
  is_ok: boolean | null;
};

const Fact: React.FC<FactProps> = ({ label, value, is_ok }) => (
  <div className={styles.fact} data-ok={is_ok ?? undefined}>
    {is_ok === null ? (
      <AtSign size={16} strokeWidth={2} className={`${styles.fact_icon} text-shell-text-faint`} aria-hidden="true" />
    ) : is_ok ? (
      <CheckCircle2 size={16} strokeWidth={2} className={styles.fact_icon} aria-label="Up to date" />
    ) : (
      <AlertTriangle size={16} strokeWidth={2} className={styles.fact_icon} aria-label="Old name" />
    )}
    <div className="min-w-0">
      <div className={styles.fact_label}>{label}</div>
      <div className={styles.fact_value} title={value ?? undefined}>
        {value ?? "-"}
      </div>
    </div>
  </div>
);

export type SlackAppNameCardProps = {
  app_key: SlackAppKey;
};

/**
 * Administration > Integrations > Slack > Name in Slack.
 *
 * Slack keeps its own copy of the app name and of the bot name (the sender of every message),
 * taken from the manifest when the app was created. This card shows what Slack shows today and
 * renames both to the product name with an app configuration token, like the one step setup.
 */
const SlackAppNameCard: React.FC<SlackAppNameCardProps> = ({ app_key }) => {
  const identity_api = useSlackAppIdentity(app_key);
  const { identity, is_loading, is_renaming, error, notice } = identity_api;
  const [is_form_open, setIsFormOpen] = useState(false);
  const [configuration_token, setConfigurationToken] = useState("");

  if (!identity && !error) {
    return is_loading ? (
      <section className={SECTION_CARD}>
        <h3 className={SECTION_TITLE}>Name in Slack</h3>
        <p className={SECTION_HINT}>Checking…</p>
      </section>
    ) : null;
  }

  const expected_name = identity?.expected_name ?? "";
  const state = identity?.state ?? "unknown";
  const is_outdated = state === "outdated";
  const is_app_name_ok = (identity?.app_name ?? "").toLowerCase() === expected_name.toLowerCase();
  const is_bot_name_ok = (identity?.bot_name ?? "").toLowerCase() === expected_name.toLowerCase();
  const current_sender = identity?.bot_name ?? identity?.app_name ?? null;
  const can_submit = configuration_token.trim().startsWith(TOKEN_PREFIX) && !is_renaming;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (await identity_api.rename(configuration_token.trim())) {
      setConfigurationToken("");
      setIsFormOpen(false);
    }
  };

  return (
    <section className={SECTION_CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={SECTION_TITLE}>Name in Slack</h3>
            {state === "up_to_date" ? <span className="admin-pill admin-pill-success">Up to date</span> : null}
            {is_outdated ? <span className="admin-pill admin-pill-warning">Old name</span> : null}
            {state === "not_installed" ? <span className="admin-pill admin-pill-info">Not installed</span> : null}
          </div>
          <p className={SECTION_HINT}>
            {identity?.workspace_name ? `As members of ${identity.workspace_name} see it.` : "How Slack shows the app and its messages."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void identity_api.refresh()}
          disabled={is_loading}
          className={`${SECONDARY_BUTTON} flex-none gap-1.5`}
          title="Check again"
        >
          <RefreshCw size={14} strokeWidth={1.75} className={is_loading ? "animate-spin" : undefined} aria-hidden="true" />
          Check
        </button>
      </div>

      {notice ? <div className="mt-4 admin-notice admin-notice-success">{notice}</div> : null}

      {identity && current_sender ? (
        <div className={styles.previews} data-single={!is_outdated}>
          {is_outdated ? (
            <>
              <MessagePreview sender_name={current_sender} caption="Now" tone="old" />
              <span className={styles.arrow} aria-hidden="true">
                <ArrowRight size={16} strokeWidth={2} />
              </span>
              <MessagePreview sender_name={expected_name} caption="After rename" tone="new" />
            </>
          ) : (
            <MessagePreview sender_name={current_sender} caption="Preview" tone="current" />
          )}
        </div>
      ) : null}

      {identity && (state === "up_to_date" || state === "outdated") ? (
        <div className={styles.facts}>
          <Fact label="App name" value={identity.app_name} is_ok={is_app_name_ok} />
          <Fact label="Bot name" value={identity.bot_name} is_ok={is_bot_name_ok} />
          {/* Slack keeps the @username it gave the bot at creation, the manifest cannot change it. */}
          {identity.bot_username ? <Fact label="Username" value={`@${identity.bot_username}`} is_ok={null} /> : null}
        </div>
      ) : null}

      {identity?.error ? <div className="mt-4 admin-notice admin-notice-warning">{identity.error}</div> : null}

      {is_outdated && identity?.can_rename ? (
        is_form_open ? (
          <form onSubmit={(event) => void submit(event)} className={styles.rename_form}>
            <label className="block">
              <span className={FIELD_LABEL}>Configuration token</span>
              <input
                type="password"
                value={configuration_token}
                onChange={(event) => setConfigurationToken(event.target.value)}
                placeholder={`${TOKEN_PREFIX}...`}
                autoComplete="off"
                autoFocus
                className={TEXT_INPUT}
              />
            </label>
            <p className="mt-1.5 text-[12px] text-shell-text-faint">
              <a href={CONFIGURATION_TOKENS_URL} target="_blank" rel="noopener noreferrer" className="admin-link inline-flex items-center gap-1">
                Generate one
                <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
              </a>{" "}
              with a collaborator of the app. Used once, never stored.
            </p>
            {error ? <div className="mt-3 admin-notice admin-notice-error">{error}</div> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="submit" disabled={!can_submit} className={PRIMARY_BUTTON}>
                {is_renaming ? "Renaming…" : `Rename to ${expected_name}`}
              </button>
              <button type="button" onClick={() => setIsFormOpen(false)} className={SECONDARY_BUTTON}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4">
            <button type="button" onClick={() => setIsFormOpen(true)} className={PRIMARY_BUTTON}>
              Rename to {expected_name}
            </button>
          </div>
        )
      ) : null}

      {!is_form_open && error ? <div className="mt-4 admin-notice admin-notice-error">{error}</div> : null}
    </section>
  );
};

export default SlackAppNameCard;
