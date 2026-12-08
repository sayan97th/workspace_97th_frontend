/**
 * What the automations of one request changed, see the API's `AutomationEffectCollector`.
 * Arrives two ways: as `automation_effects` on the JSON response of the request that set the
 * automations off, and as the `board_automations_ran` event on the `board-automations.{board_id}`
 * private channel for everyone else with the board open (and for scheduled runs).
 */

/** One finished step of a run that changed something (skipped steps are left out). */
export type AutomationRunLine = {
  /** The run log entry, what "Undo" takes back. Null when the log could not be written. */
  run_log_id: number | null;
  run_uuid: string | null;
  automation_id: number | null;
  automation_name: string | null;
  board_id: number;
  item_id: number | null;
  item_name: string | null;
  action_type: string;
  status: "success" | "failed";
  /** What the step did, e.g. `Moved the item to "Completed".` */
  message: string;
  ran_at: string;
};

/**
 * A short "wait" step (seconds) that just started on an item, with the action that runs once it is
 * over. The board shows the row as "Moving to Review" with a countdown until it does.
 */
export type AutomationScheduledRun = {
  delayed_run_id: number;
  run_uuid: string | null;
  automation_id: number;
  automation_name: string | null;
  board_id: number;
  item_id: number;
  /** The action waiting behind the wait, `move_to_group` for the status move recipes. */
  action_type: string;
  target_group_id: number | null;
  target_group_name: string | null;
  target_group_color: string | null;
  started_at: string;
  run_at: string;
};

/** A waiting run that will not continue: the status changed again, or a newer change replaced it. */
export type AutomationCancelledRun = {
  board_id: number;
  delayed_run_id: number;
  item_id: number | null;
};

export type AutomationBoardEffects = {
  board_id: number;
  /** Root item ids to read again. A requested row that does not come back was archived, deleted or moved away. */
  item_ids: number[];
  /** Groups were created, archived or reordered, so the board reloads its groups too. */
  needs_structure_refresh: boolean;
};

/** The `automation_effects` key of a response. */
export type AutomationEffectsPayload = {
  boards: AutomationBoardEffects[];
  runs: AutomationRunLine[];
  scheduled?: AutomationScheduledRun[];
  cancelled?: AutomationCancelledRun[];
  /** Ids of the socket events already sent for these effects, so the board does not apply them twice. */
  broadcast_ids: string[];
};

/** The `board_automations_ran` socket event. */
export type BoardAutomationsRanEvent = AutomationBoardEffects & {
  broadcast_id: string;
  actor_id: number | null;
  runs: AutomationRunLine[];
  scheduled?: AutomationScheduledRun[];
  cancelled?: AutomationCancelledRun[];
  /** Sent from the queue or the scheduler (a "wait" step ended): no response carries it, apply it at once. */
  is_detached?: boolean;
};

/** What a board receives, from either source. */
export type BoardAutomationEffect = AutomationBoardEffects & {
  runs: AutomationRunLine[];
  scheduled: AutomationScheduledRun[];
  cancelled: AutomationCancelledRun[];
  /** `self`: the viewer's own change set it off. `others`: someone else, or a scheduled run. */
  source: "self" | "others";
};
