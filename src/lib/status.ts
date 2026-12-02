import type { leadStatuses } from "./validation";

export type LeadStatus = (typeof leadStatuses)[number];

export const ALLOWED_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  new: ["contacted", "closed_lost"],
  contacted: ["qualified", "closed_lost"],
  qualified: ["closed_won", "closed_lost"],
  closed_won: [],
  closed_lost: [],
};

export function canTransition(from: LeadStatus, to: LeadStatus): boolean {
  return from === to || ALLOWED_TRANSITIONS[from].includes(to);
}
