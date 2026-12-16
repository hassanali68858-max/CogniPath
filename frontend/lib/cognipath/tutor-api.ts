// Tutor Agent backend calls and response types (mirror backend/tutor.py and agents/tutor_agent).
// The browser calls /api/..., which next.config.ts forwards to the FastAPI backend.

export type MasteryLevel = 'strong' | 'weak' | 'untested';

export interface ModuleProgress {
  module_id: string;
  name: string;
  completed_credits: number;
  required_credits: number;
}

export interface ProgressReport {
  programme_name: string;
  completed_credits: number;
  required_credits: number;
  required_pace: number;
  status: 'on_track' | 'at_risk';
  modules: ModuleProgress[];
  current_courses: { code: string; name: string; credits: number; exam_date?: string | null }[];
  warnings: { kind: 'missing_mandatory' | 'missing_prerequisite' | 'behind_pace'; message: string }[];
}

export interface TopicStatus {
  topic_id: string;
  name: string;
  course_code: string;
  mastery: number | null; // 0-1
  level: MasteryLevel;
  next_review?: string | null; // strong topics only: when a refresh quiz is due
}

export interface OpportunityLink {
  kind: 'summer_school' | 'winter_school' | 'erasmus';
  title: string;
  url: string | null;
  application_deadline: string | null;
  location: string | null;
  source: 'demo' | 'sisu' | 'mobility_online';
  reason: string;
}

export interface ForumLink {
  title: string;
  url: string | null;
  reason: string;
}

/** A suggestion the Tutor hands to the Planner (shared/contracts/activity_proposal.py). */
export interface TutorProposal {
  proposal_id: string;
  title: string;
  reason: string;
  duration_min: number;
  window: { earliest?: string | null; deadline?: string | null };
  resource_url?: string | null;
}

export interface TutorReport {
  proposals: TutorProposal[];
  progress: ProgressReport;
  opportunities: OpportunityLink[];
  forums: ForumLink[];
  topics: TopicStatus[];
}

export interface QuizView {
  quiz_id: string;
  topic_id: string;
  topic_name: string;
  questions: { prompt: string; options: string[] }[];
}

export interface QuizResult {
  correct: number;
  total: number;
  answer_indexes: number[];
  mastery_before: number | null;
  mastery_after: number;
}

/** Where the course data comes from: the seed files, or live from JYU Sisu (agents/tutor_agent/sisu.py). */
export interface CatalogSource {
  source: 'seed' | 'sisu';
  url: string | null;
  linked: Record<string, string>; // seed code -> Sisu code
  unavailable: string[];
}

export interface UpcomingCourse {
  code: string;
  name: string;
  credits: number;
  language: string;
  start: string;
  end: string;
  registration_deadline: string;
  from_sisu: boolean;
}

/** What a signed-up student enters in place of their Sisu study plan (agents/tutor_agent/studies.py). */
export interface StudySetup {
  programme_id: string;
  study_start: string;
  completed: { code: string; grade?: number | null }[];
  planned: string[];
  credits_so_far?: number | null; // all completed credits, as Sisu shows them
}

export type DegreeLevel = 'bachelor' | 'master';

export interface ProgrammeOption {
  id: string;
  name: string;
  level: DegreeLevel | null;
  total_credits: number;
}

export interface CatalogOptions {
  programmes: ProgrammeOption[];
  courses: { code: string; label: string; credits: number }[];
}

/** The demo student and the Planner horizon length; `today` is the real date, so nothing proposed is already past. */
export interface TutorContext {
  userId: string;
  today: string;
  days: number;
}

export const tutorApi = {
  /** The student is the logged-in one (the demo student if none is given). */
  context: async (userId?: string): Promise<TutorContext> => {
    const info = await call<{ user_id: string; days: number }>('/demo/info');
    return { userId: userId || info.user_id, today: localToday(), days: info.days };
  },
  report: (c: TutorContext) => call<TutorReport>(`/tutor/${enc(c.userId)}/report?${window_(c)}`),
  catalogSource: () => call<CatalogSource>('/tutor/catalog/source'),
  /** Programmes of `level` (all without it) and the courses of `programmeId` (the seed courses without it). */
  catalogOptions: (choice: { programmeId?: string; level?: DegreeLevel | null } = {}) => {
    const query = new URLSearchParams();
    if (choice.programmeId) query.set('programme_id', choice.programmeId);
    if (choice.level) query.set('level', choice.level);
    return call<CatalogOptions>(`/tutor/catalog/options?${query}`);
  },
  /** null when the student has not set up their studies yet. */
  studies: (userId: string) =>
    call<StudySetup>(`/tutor/${enc(userId)}/studies`).catch((e: Error) =>
      e.message.startsWith('no study setup') ? null : Promise.reject(e),
    ),
  saveStudies: (userId: string, setup: StudySetup) =>
    call<StudySetup>(`/tutor/${enc(userId)}/studies`, { method: 'PUT', body: JSON.stringify(setup) }),
  upcomingCourses: (c: TutorContext) => call<UpcomingCourse[]>(`/tutor/${enc(c.userId)}/courses?today=${c.today}`),
  sendToPlanner: (c: TutorContext) =>
    call<{ stored: number; withdrawn: string[] }>(`/tutor/${enc(c.userId)}/proposals?${window_(c)}`, { method: 'POST' }),
  newQuiz: (c: TutorContext, topicId: string, questions = 5) =>
    call<QuizView>(`/tutor/${enc(c.userId)}/quizzes`, { method: 'POST', body: JSON.stringify({ topic_id: topicId, questions }) }),
  submitAnswers: (c: TutorContext, quizId: string, answers: number[]) =>
    call<QuizResult>(`/tutor/${enc(c.userId)}/quizzes/${enc(quizId)}/answers?today=${c.today}`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
};

const enc = encodeURIComponent;

function localToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}
const window_ = (c: TutorContext) => `today=${c.today}&days=${c.days}`;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, headers: { 'Content-Type': 'application/json' } });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === 'string' ? body.detail : `The backend answered ${res.status}`);
  }
  return res.json();
}
