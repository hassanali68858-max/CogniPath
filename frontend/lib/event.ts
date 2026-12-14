// Calls to the Event Agent (agents/event_agent/api.py), through the gateway: /api/event/... is
// forwarded to the agent (env EVENT_URL) after the login and student-id checks.

export const EVENT_URL = "/api/event";

export type EventPreferences = {
  topics: string[];
  locations: string[];
  languages: string[];
  attendance: "any" | "online" | "in_person";
  require_language: boolean;
  require_attendance: boolean;
  nightly_matching: boolean;
  auto_publish: boolean;
};

export type EventInfo = {
  title: string;
  organizer: string | null;
  venue: string | null;
  city: string | null;
  start: string | null;
  end: string | null;
  time_note: string | null;
  topics: string[];
  languages: string[];
  online: boolean | null;
  url: string | null;
};

export type Recommendation = {
  id: string;
  event_id: string | null;
  event: EventInfo;
  score: number; // 0-1
  reason: string;
  /** how well each part fits, 0-1: interest, language, attendance, travel */
  criteria?: Record<string, number> | null;
  decision: "recommend" | "consider" | string;
  scored_at: string;
  delivery_status: string | null; // "published" once the Planner has it
};

export type CatalogPage = { total: number; limit: number; offset: number; events: { id: string; event: EventInfo }[] };

export type PublishResult = { published: string[]; unchanged: string[]; skipped: string[]; failed: string[]; withdrawn: string[] };

export type PosterResult = {
  extracted_count: number;
  shared_count: number;
  events: (EventInfo & { decision: string; score?: number; reason: string; recommendation_id: string | null })[];
  recommendations: Recommendation[];
  delivery: PublishResult | null;
};

export class EventApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${EVENT_URL}${path}`, { cache: "no-store", ...init });
  } catch {
    throw new EventApiError(0, "Cannot reach the Event Agent. Is it running?");
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new EventApiError(res.status, typeof detail === "string" ? detail : `The Event Agent answered ${res.status}`);
  }
  return body as T;
}

const enc = encodeURIComponent;
const jsonInit = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const eventApi = {
  /** null when the student has not saved event preferences yet (404). */
  getPreferences: (u: string) =>
    call<EventPreferences>(`/preferences/${enc(u)}`).catch((e: EventApiError) => {
      if (e.status === 404) return null;
      throw e;
    }),
  savePreferences: (u: string, p: EventPreferences) =>
    call<EventPreferences>(`/preferences/${enc(u)}`, jsonInit("PUT", p)),
  recommendations: (u: string) => call<Recommendation[]>(`/recommendations/${enc(u)}`),
  /** Scores the catalog again. Can take up to about 45 s (it asks a language model). */
  refresh: (u: string) =>
    call<{ recommendations: Recommendation[]; delivery: PublishResult | null }>(
      `/recommendations/${enc(u)}/refresh`,
      jsonInit("POST"),
    ),
  /** Sends recommendations to the Planner. No ids = all current ones. */
  publish: (u: string, ids?: string[]) =>
    call<PublishResult>(`/recommendations/${enc(u)}/publish`, jsonInit("POST", ids ? { recommendation_ids: ids } : {})),
  analysePoster: (u: string, image: File, shareEvents: boolean, mode: "quick" | "slow") => {
    const form = new FormData();
    form.append("image", image);
    form.append("share_events", String(shareEvents));
    form.append("mode", mode);
    return call<PosterResult>(`/poster-analysis/${enc(u)}`, { method: "POST", body: form });
  },
  /** Size of the shared event catalog (for the dashboard card). */
  /** One page of the shared event catalog (GET /events?limit=&offset=). */
  catalog: (limit = 50, offset = 0) => call<CatalogPage>(`/events?limit=${limit}&offset=${offset}`),
  catalogTotal: () => call<{ total: number }>(`/events?limit=1`),
};
