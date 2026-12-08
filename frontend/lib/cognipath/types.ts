// View-model types for the /cognipath dashboard.
// The Planner API sends `Plan` objects (see lib/types.ts). lib/cognipath/planner-adapter.ts turns
// them into the shapes below, which are easier to draw on a calendar.

import type { PlanStatus } from '@/lib/types';

export type GoalType = 'study' | 'career' | 'social';
export type AgentSource = 'event' | 'tutor' | 'career' | 'user';
export type Decision = 'accepted' | 'rejected' | 'pending';
export type ChangeTag = 'NEW' | 'MOVED' | 'REJECTED' | 'UNCHANGED';

/** The four plan versions the Planner returns for one run (Plan.mode). */
export type PlanMode = 'balanced' | 'lean_study' | 'lean_career' | 'lean_social';

/** One block of time. "YYYY-MM-DDTHH:mm", local time, no timezone. */
export interface Session {
  start: string;
  end: string;
}

/** One planned activity. A long activity can be split over several sessions. */
export interface ScheduledItem {
  id: string; // PlanItem.item_id, e.g. "car-update-cv@balanced"
  proposal_id: string;
  title: string;
  explanation: string; // why the planner scheduled it, in plain words
  source_agents: AgentSource[];
  value: Partial<Record<GoalType, number>>;
  sessions: Session[];
  decision: Decision;
  change_tag: ChangeTag;
  fixed: boolean; // the proposal has a fixed time (an event), as opposed to a flexible study block
  resource_url?: string;
  location?: string;
}

/** Something already in the student's week (lecture, work shift). Comes from the profile, not the plan. */
export interface Commitment {
  id: string;
  title: string;
  start: string;
  end: string;
}

/** An activity the planner could not fit, with its reason ("Takes 3 h, more than your daily limit of 2 h."). */
export interface DroppedView {
  proposal_id: string;
  title: string;
  explanation: string;
  source_agents: AgentSource[];
}

export interface PlanVersion {
  id: string; // plan_id
  mode: string; // balanced | lean_study | lean_career | lean_social | nimbus
  label: string;
  status: PlanStatus;
  kept_percentages: Record<GoalType, number>; // scores.achieved x 100
  items: ScheduledItem[];
  dropped_items: DroppedView[];
  horizon_start: string; // "YYYY-MM-DD"
  horizon_end: string;
  summary?: string; // PlanChanges.summary after a re-plan
  notes: string[];
}

/* ---------- Career (still mock until the live Career card is merged) ---------- */
export interface InternshipMatch {
  id: string;
  title: string;
  org: string;
  deadline: string;
  match: number; // 0-100
  matchedSkills: string[];
  missingSkills: string[];
  coverLetter: string;
}
