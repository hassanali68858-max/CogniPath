"use client";

import { Ticket } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { CatalogCard } from "@/components/event/CatalogCard";
import { PosterCard } from "@/components/event/PosterCard";
import { PosterResultsCard } from "@/components/event/PosterResultsCard";
import { PreferencesCard } from "@/components/event/PreferencesCard";
import { RecommendationsCard } from "@/components/event/RecommendationsCard";
import { errorText, useToast } from "@/components/Toast";
import { useUser } from "@/components/UserProvider";
import { api } from "@/lib/api";
import { EventApiError, type PosterResult, eventApi } from "@/lib/event";

/** Event Agent page: what you want, the events it picked, and poster reading. */
export default function EventsPage() {
  const { userId } = useUser();
  const toast = useToast();
  const [running, setRunning] = useState(false);
  const [hasPrefs, setHasPrefs] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [catalog, setCatalog] = useState<number | null>(null);
  const [poster, setPoster] = useState<PosterResult | null>(null);
  const [prefPlaces, setPrefPlaces] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  // "Run Event Agent": score the catalog against the student's preferences, then reload the list below.
  async function runAgent() {
    setRunning(true);
    try {
      const r = await eventApi.refresh(userId);
      const sent = r.delivery?.published.length ?? 0;
      toast(
        "success",
        "Event Agent finished",
        `${r.recommendations.length} event${r.recommendations.length === 1 ? "" : "s"} fit you${sent ? `, ${sent} new one${sent === 1 ? "" : "s"} sent to your planner` : ""}.`,
      );
      refresh();
    } catch (e) {
      // 503 = the AI service is busy; trying again a little later works
      const busy = e instanceof EventApiError && e.status === 503;
      toast("error", busy ? "The AI is busy right now" : "The Event Agent failed", busy ? "Please try again in a minute." : errorText(e));
    } finally {
      setRunning(false);
    }
  }

  // Whether preferences exist decides if "Find events" and poster reading are allowed.
  useEffect(() => {
    eventApi.getPreferences(userId).then(
      (p) => { setHasPrefs(!!p); setPrefPlaces(p?.locations ?? []); },
      () => { setHasPrefs(false); setPrefPlaces([]); },
    );
  }, [userId, refreshKey]);

  // The student's own city, used for "Happening around you" when no Places are saved.
  useEffect(() => {
    api.getStudentProfile(userId).then((p) => setCity(p.city ?? ""), () => setCity(""));
  }, [userId]);
  const places = prefPlaces.length > 0 ? prefPlaces : city ? [city] : [];

  // How many events the agent has collected so far (the shared catalog).
  useEffect(() => {
    eventApi.catalogTotal().then((c) => setCatalog(c.total), () => setCatalog(null));
  }, []);

  return (
    <>
      <div className="page-head">
        <span className="agent-avatar event" style={{ width: 44, height: 44, alignSelf: "flex-start", marginTop: 6 }}>
          <Ticket size={22} />
        </span>
        <div>
          <span className="eyebrow">Event Agent</span>
          <h1>Events for you</h1>
          <p>
            Events from the Keski-Suomi listings and your own posters, ranked by your interests. Strong matches can go
            to your planner as social activities.
            {catalog !== null && <> The catalog holds {catalog} event{catalog === 1 ? "" : "s"} right now.</>}
          </p>
        </div>
      </div>

      <div className="grid two">
        <PreferencesCard onSaved={refresh} hasPrefs={hasPrefs} running={running} onRun={runAgent} />
        <PosterCard onDone={refresh} onResult={setPoster} hasPrefs={hasPrefs} />
      </div>
      {poster && (
        <div style={{ marginTop: 16 }}>
          <PosterResultsCard result={poster} onClear={() => setPoster(null)} />
        </div>
      )}
      <div style={{ marginTop: 16 }}>
        <RecommendationsCard refreshKey={refreshKey} hasPrefs={hasPrefs} finding={running} />
      </div>
      <div style={{ marginTop: 16 }}>
        <CatalogCard places={places} />
      </div>
    </>
  );
}
