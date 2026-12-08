"use client";
import { useEffect, useState } from "react";
import type { BoardPersonOption } from "@/components/board/toolbar/types";
import { boardInvitationService } from "@/services/board-invitation.service";

const getInitials = (full_name: string): string =>
  full_name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Everyone added to a board, as People filter options, the viewer first. */
const useBoardPeopleOptions = (board_id: number, current_person_id: string | null): BoardPersonOption[] => {
  const [people, setPeople] = useState<BoardPersonOption[]>([]);

  useEffect(() => {
    let cancelled = false;
    boardInvitationService
      .listMembers(board_id)
      .catch(() => [])
      .then((members) => {
        if (cancelled) return;
        const options: BoardPersonOption[] = members.map((member, index) => ({
          id: String(member.id),
          name: member.full_name,
          initials: getInitials(member.full_name),
          avatar_seed: index,
          avatar_url: member.profile_photo_url ?? undefined,
          job_title: member.job_title?.trim() || undefined,
        }));
        setPeople(
          options.sort((a, b) => {
            if (a.id === current_person_id) return -1;
            if (b.id === current_person_id) return 1;
            return a.name.localeCompare(b.name);
          })
        );
      });
    return () => {
      cancelled = true;
    };
  }, [board_id, current_person_id]);

  return people;
};

export default useBoardPeopleOptions;
