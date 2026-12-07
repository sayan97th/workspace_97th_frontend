"use client";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Video } from "lucide-react";
import type { BoardPersonOption } from "../toolbar/types";
import PersonAvatar from "../PersonAvatar";
import { AttachIcon, FormatToggleIcon, ReactSmileyIcon, SendIcon } from "@/icons/drawer-icons";
import { BellIcon, ClockIcon } from "@/icons/workspace-icons";
import { useEmojiShortcut } from "@/hooks/useEmojiShortcut";
import { useModKeyLabel } from "@/hooks/useModKeyLabel";
import { useCommentDraft } from "@/hooks/useCommentDrafts";
import { useRecordingTarget, useScreenRecorder } from "@/components/recorder/ScreenRecorderProvider";
import { COMMENT_ATTACHMENT_ACCEPT } from "./drawerAttachments";
import ComposerAttachmentTray from "./media/ComposerAttachmentTray";
import { buildRecordingRequest, recordingTargetKey } from "./media/recordingTarget";
import { useComposerDraftContext } from "./ComposerDraftContext";
import ComposerDraftStatus from "./ComposerDraftStatus";
import ComposerScheduleMenu from "./ComposerScheduleMenu";
import ComposerSuggestionMenu from "./ComposerSuggestionMenu";
import EmojiPalette from "./EmojiPalette";
import MentionPicker from "./MentionPicker";
import { usePastedMentions } from "./usePastedMentions";
import type { MentionOption } from "./mentionOptions";
import { useMentionPickerNavigation } from "./useMentionPickerNavigation";
import { useComposerActive } from "./useComposerActive";
import RichTextComposer, { type ComposerTrigger, type RichTextComposerRef } from "./RichTextComposer";
import SavedRepliesMenu from "./SavedRepliesMenu";
import { formatScheduledTime } from "./scheduleFormat";
import { filterReferenceItems } from "./itemReferences";
import type { CommentMentionRequest, CommentQuoteRequest, DrawerAttachment, DrawerComposerTarget, DrawerReferenceItem } from "./types";

export type CommentComposerProps = {
  /** Identifies this composer among the drawer's shared mention/emoji palette state: "composer" for the top-level update box, or the parent comment id for a reply box. */
  target: DrawerComposerTarget;
  /**
   * Shown beside the box when given, the per-reply box inside a thread
   * uses this to stay visually aligned with the avatar column every posted
   * reply already has. Omitted by the top-level "write an update" composer,
   * which reclaims that width for the editor instead (who's typing there is
   * implicit: it's always the current user).
   */
  avatar_person?: BoardPersonOption;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  submit_label: string;
  /** "update" shows the always-visible toolbar + attachments tray; "reply" only reveals its (lighter) toolbar once a draft is in progress. */
  variant?: "update" | "reply";
  mention_target: DrawerComposerTarget | null;
  mention_matches: MentionOption[];
  onPickMention: (option: MentionOption, target?: DrawerComposerTarget) => void;
  /** Drops ids from this box's draft mentions, when a tag added from pasted text is removed. */
  onUnpickMention?: (user_ids: string[], target: DrawerComposerTarget) => void;
  /**
   * The `@query` typed right before the caret ("" for a bare `@`), or null when
   * the caret is not in one, which opens and closes the drawer's `@` picker.
   */
  onMentionQueryChange?: (target: DrawerComposerTarget, query: string | null) => void;
  /** All people who could be flagged via "Notify", same roster as `mention_matches` draws from, unfiltered. */
  mentionable_people?: BoardPersonOption[];
  notify_target?: DrawerComposerTarget | null;
  onToggleNotifyPicker?: (target: DrawerComposerTarget) => void;
  onCloseNotifyPicker?: () => void;
  onPickNotifyPerson?: (person: BoardPersonOption) => void;
  notified_people?: BoardPersonOption[];
  onRemoveNotifyPerson?: (person_id: string) => void;
  emoji_palette_target: DrawerComposerTarget | null;
  onToggleEmojiPalette: (target: DrawerComposerTarget) => void;
  onCloseEmojiPalette: () => void;
  onInsertEmoji: (emoji: string) => void;
  attachments?: DrawerAttachment[];
  onAddFiles?: (files: File[]) => void;
  onRemoveAttachment?: (attachment_id: string) => void;
  /** 0 to 1 while the update and its files upload, null otherwise. Sending is blocked meanwhile. */
  upload_progress?: number | null;
  /** Items typing `#` can link to. Omit to switch the `#` picker off. */
  reference_items?: DrawerReferenceItem[];
  /** ISO time the update will be sent at. Passing `onScheduleChange` switches the "Schedule send" button on. */
  schedule_at?: string | null;
  onScheduleChange?: (scheduled_at: string | null) => void;
  /** A comment to quote into this box, appended below whatever is already typed. */
  quote_request?: CommentQuoteRequest;
  /** Someone to `@mention` at the end of the draft, sent by Reply under a reply. */
  mention_request?: CommentMentionRequest;
};

/**
 * Textarea + `@mention` autocomplete + emoji insert (+ file attach, for updates) used
 * both for the drawer's top-level "write an update" box and every comment's reply box.
 * Typing `/` opens the editor's block menu (titles, lists, to-dos, toggles, callouts,
 * tables, media, mention, emoji, date and the user's saved replies, see
 * `RichTextSlashMenu`), typing `#` links another item of the board, and the
 * "Saved replies" toolbar button inserts or saves reusable templates.
 */
const CommentComposer: React.FC<CommentComposerProps> = ({
  target,
  avatar_person,
  value,
  onChange,
  onSubmit,
  placeholder,
  submit_label,
  variant = "update",
  mention_target,
  mention_matches,
  onPickMention,
  onUnpickMention,
  onMentionQueryChange,
  mentionable_people = [],
  notify_target,
  onToggleNotifyPicker,
  onCloseNotifyPicker,
  onPickNotifyPerson,
  notified_people = [],
  onRemoveNotifyPerson,
  emoji_palette_target,
  onToggleEmojiPalette,
  onCloseEmojiPalette,
  onInsertEmoji,
  attachments = [],
  onAddFiles,
  onRemoveAttachment,
  upload_progress = null,
  reference_items = [],
  schedule_at = null,
  onScheduleChange,
  quote_request,
  mention_request,
}) => {
  const mod_key_label = useModKeyLabel();
  const file_input_ref = useRef<HTMLInputElement>(null);
  const emoji_trigger_ref = useRef<HTMLButtonElement>(null);
  const notify_trigger_ref = useRef<HTMLButtonElement>(null);
  const notify_picker_ref = useRef<HTMLDivElement>(null);
  const editor_root_ref = useRef<HTMLDivElement>(null);
  const rich_text_ref = useRef<RichTextComposerRef>(null);
  const is_update = variant === "update";
  const effective_submit_label = schedule_at ? "Schedule" : submit_label;
  // Only quote requests that arrive after this box mounted count, so remounting a thread never replays an old one.
  const handled_quote_key_ref = useRef(quote_request?.key ?? 0);
  const handled_mention_key_ref = useRef(mention_request?.key ?? 0);
  // An update can also be submitted with only an attachment and no text
  // (mirrors the `isRichTextEmpty(body) && attachments.length === 0` guard
  // in `useBoardItemDrawer`'s `postComment`), so the send button shouldn't
  // disable itself in that case.
  // An inline image still uploading counts as a draft, and holds Send until it has its stored URL.
  const [is_image_uploading, setIsImageUploading] = useState(false);
  const has_draft = value.trim().length > 0 || value.includes("![") || attachments.length > 0 || is_image_uploading;
  const is_uploading = upload_progress !== null || is_image_uploading;
  const show_notify_picker = notify_target === target;
  const show_emoji_palette = emoji_palette_target === target;
  const can_notify = Boolean(onToggleNotifyPicker && onPickNotifyPerson);
  // The formatting toolbar only shows while the box is in use, so a drawer
  // full of idle reply boxes stays quiet. "Aa" still hides it while typing.
  const [is_active, setIsActive] = useComposerActive(editor_root_ref);
  const [toolbar_hidden, setToolbarHidden] = useState(false);
  const show_toolbar = is_active && !toolbar_hidden;
  // A reply box stays a single line until it is used or holds a draft.
  const show_actions = is_update || has_draft || is_active;
  // Read on press, before the press itself wakes the box: "Aa" on an idle box opens the toolbar instead of hiding it.
  const was_idle_on_press_ref = useRef(false);

  const handleFormatToggle = (event: React.MouseEvent) => {
    const opens_from_idle = was_idle_on_press_ref.current && event.detail > 0;
    was_idle_on_press_ref.current = false;
    if (opens_from_idle) {
      setToolbarHidden(false);
      setIsActive(true);
      rich_text_ref.current?.focus();
      return;
    }
    setToolbarHidden((hidden) => !hidden);
  };

  // The drawer saves this box's text as a draft while it is typed, see `useComposerDrafts`.
  const draft_scope = useComposerDraftContext();
  const draft = useCommentDraft(
    draft_scope ? { board_id: draft_scope.board_id, item_id: draft_scope.item_id, parent_id: target === "composer" ? null : Number(target) } : null
  );
  // Loom style "Record" button: the app wide recorder hands the finished video back to this box's file tray.
  const recorder = useScreenRecorder();
  const fallback_target_id = useId();
  const can_record = is_update && Boolean(onAddFiles) && Boolean(recorder?.is_supported);
  const recording_target_key = recordingTargetKey(draft_scope, fallback_target_id);
  useRecordingTarget(can_record ? recording_target_key : null, (file) => onAddFiles?.([file]));
  const is_recording_here = Boolean(recorder?.is_busy) && recorder?.active_target_key === recording_target_key;
  const is_recording_elsewhere = Boolean(recorder?.is_busy) && !is_recording_here;

  // Only while the box still holds the text, so the pill never lingers next to an empty box.
  const show_draft_status = draft_scope !== null && draft !== null && value.trim() !== "";

  // `#` menu: the editor reports the trigger at the caret, this owns the keyboard cursor.
  const [trigger, setTrigger] = useState<ComposerTrigger | null>(null);
  const [suggestion_index, setSuggestionIndex] = useState(0);
  // Escape hides the menu for the text typed so far, it returns once the query changes.
  const [dismissed_key, setDismissedKey] = useState<string | null>(null);
  const trigger_key = trigger ? `${trigger.kind}:${trigger.query}` : null;

  const reference_matches = useMemo(
    () => (trigger ? filterReferenceItems(reference_items, trigger.query) : []),
    [trigger, reference_items]
  );
  const menu_length = reference_matches.length;
  const is_suggestion_menu_open = menu_length > 0 && dismissed_key !== trigger_key;

  useEffect(() => {
    setSuggestionIndex(0);
  }, [trigger_key]);

  useEffect(() => {
    if (!quote_request || quote_request.key === handled_quote_key_ref.current) return;
    handled_quote_key_ref.current = quote_request.key;
    rich_text_ref.current?.appendMarkdownBlock(quote_request.markdown);
  }, [quote_request]);

  useEffect(() => {
    if (!mention_request || mention_request.key === handled_mention_key_ref.current) return;
    handled_mention_key_ref.current = mention_request.key;
    rich_text_ref.current?.mentionAtEnd(mention_request.person.name);
    onPickMention(mention_request.person, target);
    // Only a new request runs this, the handler changing identity on re-render must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mention_request]);

  const handlePickMention = (option: MentionOption) => {
    rich_text_ref.current?.insertMentionText(option.name);
    onPickMention(option);
  };

  // The drawer shares one mention list between every composer, only the one being typed in offers it.
  const own_mention_matches = useMemo(
    () => (mention_target === target ? mention_matches : []),
    [mention_target, target, mention_matches]
  );
  const mention_navigation = useMentionPickerNavigation(own_mention_matches, handlePickMention);

  // Slack style tags from pasted text: each person is picked like a mention, and dropped again once their `@Name` is gone.
  const pasted_mentions = usePastedMentions({
    markdown: value,
    people: mentionable_people,
    onTag: (people) => people.forEach((person) => onPickMention(person, target)),
    onDropped: (people) =>
      onUnpickMention?.(
        people.map((person) => person.id),
        target
      ),
  });
  const show_mention_picker = mention_navigation.is_open;

  const handleTriggerChange = (next: ComposerTrigger | null) => {
    setTrigger(next);
    if (next === null) setDismissedKey(null);
  };

  const pickSuggestion = (index: number) => {
    const item = reference_matches[index];
    if (!item) return;
    rich_text_ref.current?.insertItemReference(item.name, item.href);
    setTrigger(null);
  };

  // While a menu is open it claims the arrows, Enter, Tab and Escape, so Enter picks a row instead of sending the update.
  const handleSuggestionKeyDown = (event: KeyboardEvent): boolean => {
    if (mention_navigation.handleKeyDown(event)) return true;
    if (!is_suggestion_menu_open) return false;

    if (event.key === "ArrowDown") setSuggestionIndex((index) => (index + 1) % menu_length);
    else if (event.key === "ArrowUp") setSuggestionIndex((index) => (index - 1 + menu_length) % menu_length);
    else if (event.key === "Enter" || event.key === "Tab") pickSuggestion(suggestion_index);
    else if (event.key === "Escape") setDismissedKey(trigger_key);
    else return false;

    return true;
  };

  const handleInsertEmoji = (emoji: string) => {
    rich_text_ref.current?.insertText(emoji);
    onInsertEmoji(emoji);
  };

  // Mac's own emoji-picker chord (Control + Command + Space), scoped to this
  // composer's own editable root so it opens this draft's palette rather
  // than whichever one last toggled.
  useEmojiShortcut(editor_root_ref, () => onToggleEmojiPalette(target));

  // Unlike the `@mention` picker (which closes itself once the trigger text
  // no longer matches), the Notify picker is opened by an explicit button
  // press and has no such natural close signal, dismiss it on any click
  // outside its own trigger + dropdown instead.
  useEffect(() => {
    if (!show_notify_picker || !onCloseNotifyPicker) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target_node = event.target as Node;
      if (notify_trigger_ref.current?.contains(target_node)) return;
      if (notify_picker_ref.current?.contains(target_node)) return;
      onCloseNotifyPicker();
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [show_notify_picker, onCloseNotifyPicker]);

  return (
    // The top-level "write an update" composer omits `avatar_person` (who's
    // typing there is implicit, it's always the current user, and the
    // reclaimed width goes straight to the editor); each thread's reply box
    // still passes it, to stay aligned with the avatar column every posted
    // reply already has.
    <div className={avatar_person ? `flex ${is_update ? "gap-[11px]" : "gap-2.5"}` : undefined}>
      {avatar_person && <PersonAvatar person={avatar_person} size={is_update ? 34 : 27} className="mt-0.5" />}
      <div className={avatar_person ? "relative flex-1" : "relative"}>
        {notified_people.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <BellIcon size={13} className="text-shell-text-faint" />
            {notified_people.map((person) => (
              <span key={person.id} className="rich-text-chip">
                {person.name}
                {onRemoveNotifyPerson && (
                  <button
                    type="button"
                    onClick={() => onRemoveNotifyPerson(person.id)}
                    aria-label={`Stop notifying ${person.name}`}
                    className="rich-text-chip__remove"
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
        )}

        {schedule_at && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="rich-text-chip rich-text-chip--accent">
              <ClockIcon size={12} />
              Sends {formatScheduledTime(schedule_at)}
              <button
                type="button"
                onClick={() => onScheduleChange?.(null)}
                aria-label="Send right away instead"
                className="rich-text-chip__remove"
              >
                ×
              </button>
            </span>
          </div>
        )}


        {/* One bordered container: formatting toolbar, editor, then the action row, each separated by a hairline divider. */}
        <div ref={editor_root_ref} className="rich-text-box">
          <RichTextComposer
            ref={rich_text_ref}
            embedded
            show_toolbar={show_toolbar}
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            min_height_class={is_update ? "min-h-16" : has_draft ? "min-h-[52px]" : "min-h-10"}
            // Command/Control + Enter sends, plain Enter adds a new line. Not while a
            // picker is open: the mention picker claims Enter to pick its highlighted
            // row, and the Notify picker (click only) must not fire a submit mid-pick.
            onSubmitShortcut={show_mention_picker || show_notify_picker ? undefined : onSubmit}
            onTriggerChange={handleTriggerChange}
            onMentionQueryChange={onMentionQueryChange ? (query) => onMentionQueryChange(target, query) : undefined}
            onSuggestionKeyDown={handleSuggestionKeyDown}
            {...pasted_mentions.editor_props}
            can_mention
            can_link_items={reference_items.length > 0}
            onOpenEmojiPalette={() => onToggleEmojiPalette(target)}
            onAttachFiles={is_update && onAddFiles ? () => file_input_ref.current?.click() : undefined}
            onImageUploadingChange={setIsImageUploading}
          />

          {show_actions && (
            <div className="rich-text-actions">
              <div className="rich-text-actions__group">
                <button
                  type="button"
                  onPointerDown={() => {
                    was_idle_on_press_ref.current = !is_active;
                  }}
                  onClick={handleFormatToggle}
                  aria-label={show_toolbar ? "Hide formatting options" : "Show formatting options"}
                  aria-pressed={show_toolbar}
                  title={show_toolbar ? "Hide formatting options" : "Show formatting options"}
                  data-active={show_toolbar ? "true" : undefined}
                  className="rich-text-tool"
                >
                  <FormatToggleIcon size={is_update ? 16 : 15} />
                </button>
                {is_update && onAddFiles && (
                  <>
                    <button
                      type="button"
                      onClick={() => file_input_ref.current?.click()}
                      aria-label="Attach a file"
                      title="Attach a file"
                      className="rich-text-tool"
                    >
                      <AttachIcon />
                    </button>
                    {can_record && (
                      <button
                        type="button"
                        onClick={() => recorder?.requestRecording(buildRecordingRequest(draft_scope, recording_target_key))}
                        disabled={recorder?.is_busy}
                        aria-label="Record a video"
                        title={is_recording_here ? "Recording in progress" : is_recording_elsewhere ? "Another recording is in progress" : "Record your screen or camera"}
                        data-active={is_recording_here ? "true" : undefined}
                        className="rich-text-tool rich-text-tool--record"
                      >
                        <Video size={17} />
                        <span className="rich-text-tool__record-dot" aria-hidden="true" />
                      </button>
                    )}
                    <input
                      ref={file_input_ref}
                      type="file"
                      multiple
                      accept={COMMENT_ATTACHMENT_ACCEPT}
                      className="hidden"
                      onChange={(event) => {
                        onAddFiles(Array.from(event.target.files ?? []));
                        event.target.value = "";
                      }}
                    />
                  </>
                )}
                <span className="relative">
                  <button
                    ref={emoji_trigger_ref}
                    type="button"
                    onClick={() => onToggleEmojiPalette(target)}
                    aria-label="Add an emoji"
                    title="Add an emoji"
                    className="rich-text-tool"
                  >
                    <ReactSmileyIcon size={is_update ? 17 : 16} />
                  </button>
                  <EmojiPalette
                    anchor_el={emoji_trigger_ref.current}
                    is_open={show_emoji_palette}
                    onClose={onCloseEmojiPalette}
                    onPick={handleInsertEmoji}
                    mode="insert"
                  />
                </span>
                <SavedRepliesMenu
                  draft={value}
                  onInsert={(reply) => rich_text_ref.current?.insertMarkdown(reply.body)}
                  icon_size={is_update ? 17 : 16}
                />
                {can_notify && (
                  <span className="relative">
                    <button
                      ref={notify_trigger_ref}
                      type="button"
                      onClick={() => onToggleNotifyPicker?.(target)}
                      aria-label="Notify someone"
                      title="Notify someone without mentioning them"
                      data-active={show_notify_picker ? "true" : undefined}
                      className="rich-text-tool"
                    >
                      <BellIcon size={is_update ? 16 : 15} />
                    </button>
                  </span>
                )}
                {onScheduleChange && <ComposerScheduleMenu value={schedule_at} onChange={onScheduleChange} icon_size={is_update ? 16 : 15} />}
              </div>
              <div className="flex min-w-0 items-center gap-3">
                {show_draft_status && draft_scope && draft && (
                  <ComposerDraftStatus draft={draft} compact={!is_update} onDiscard={() => draft_scope.discardDraft(target)} />
                )}
                <span className={`rich-text-hint max-sm:!hidden ${show_draft_status && !is_update ? "!hidden" : ""}`}>
                  <kbd>{mod_key_label}</kbd>+<kbd>Enter</kbd> to send
                </span>
                <button
                  type="button"
                  onClick={onSubmit}
                  disabled={!has_draft || is_uploading}
                  aria-label={effective_submit_label}
                  aria-keyshortcuts="Meta+Enter Control+Enter"
                  title={`${effective_submit_label} (${mod_key_label} + Enter)`}
                  className={`rich-text-send ${is_update ? "" : "rich-text-send--sm"}`}
                >
                  <SendIcon size={is_update ? 16 : 15} />
                </button>
              </div>
            </div>
          )}
        </div>

        {show_mention_picker && (
          <MentionPicker
            people={own_mention_matches}
            onPick={handlePickMention}
            getAnchorRect={() => rich_text_ref.current?.getTriggerAnchorRect("@") ?? null}
            active_index={mention_navigation.active_index}
            onHover={mention_navigation.setActiveIndex}
          />
        )}
        {is_suggestion_menu_open && (
          <ComposerSuggestionMenu
            title="Link an item"
            items={reference_matches.map((item) => ({ id: item.id, label: item.name }))}
            active_index={suggestion_index}
            onPick={pickSuggestion}
            onHover={setSuggestionIndex}
            getAnchorRect={() => rich_text_ref.current?.getTriggerAnchorRect("#") ?? null}
          />
        )}
        {show_notify_picker && onPickNotifyPerson && (
          <MentionPicker
            people={mentionable_people}
            onPick={onPickNotifyPerson}
            getAnchorRect={() => notify_trigger_ref.current?.getBoundingClientRect() ?? null}
            panel_ref={notify_picker_ref}
          />
        )}

        {is_update && onRemoveAttachment && (
          <ComposerAttachmentTray attachments={attachments} onRemove={onRemoveAttachment} upload_progress={upload_progress} />
        )}
      </div>
    </div>
  );
};

export default CommentComposer;
