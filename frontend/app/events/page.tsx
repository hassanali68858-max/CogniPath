"use client";

import { Ticket } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { CatalogCard } from "@/components/event/CatalogCard";
import { PosterCard } from "@/components/event/PosterCard";
import { PosterResultsCard } from "@/components/event/PosterResultsCard";
import { PreferencesCard } from "@/components/event/PreferencesCard";
import { RecommendationsCard } from "@/components/event/RecommendationsCard";
import { useEventImport } from "@/components/event/useEventImport";
import { errorText, useToast } from "@/components/Toast";
import { useUser } from "@/components/UserProvider";
import { api } from "@/lib/api";
import { EventApiError, type ImportState, type PosterResult, eventApi } from "@/lib/event";

/** Event Agent page: what you want, the events it picked, poster reading, and all collected events. */
export default function EventsPage() {
  const { userId } = useUser();
  const toast = useToast();
  const [finding, setFinding] = useState(false); // the agent is scoring events for you
  const findingNow = useRef(false);
  const [hasPrefs, setHasPrefs] = useState(false);
  const hasPrefsNow = useRef(false);
  const [refreshKey, setRefreshKey] = useState(0); // read "Events picked for you" again
  const [catalogKey, setCatalogKey] = useState(0); // read "All events" again (page 1)
  const [catalog, setCatalog] = useState<number | null>(null);
  const [poster, setPoster] = useState<PosterResult | null>(null);
  const [prefPlaces, setPrefPlaces] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  const refreshCatalog = useCallback(() => setCatalogKey((k) => k + 1), []);

  // The one way events get scored for the student. Used by the "Run Event Agent" button and, in the background,
  // right after "Get events" has finished. It can take 1-2 minutes.
  const findEvents = useCallback(async () => {
    if (findingNow.current) return;
    findingNow.current = true;
    setFinding(true);
    try {
      const r = await eventApi.refresh(userId);
      const sent = r.delivery?.published.length ?? 0;
      const fit = r.recommendations.length;
      toast(
        "success",
        sent ? `${sent} event${sent === 1 ? "" : "s"} added to your planner` : "Your event picks are updated",
        `${fit} event${fit === 1 ? "" : "s"} fit you.`,
      );
      refresh();
    } catch (e) {
      // 503 = the AI service is busy; trying again a little later works
      const busy = e instanceof EventApiError && e.status === 503;
      toast("error", busy ? "The AI is busy right now" : "The Event Agent failed", busy ? "Try again in a minute." : errorText(e));
    } finally {
      findingNow.current = false;
      setFinding(false);
    }
  }, [userId, toast, refresh]);

  // A "Get events" import has ended: show the counts, read the list again, then score the new events.
  const importFinished = useCallback(
    (s: ImportState) => {
      const c = s.lastCounts;
      if (s.lastStatus === "failed") {
        toast("error", "Could not get the events", c?.error ?? "The import failed. Please try again later.");
        return;
      }
      refreshCatalog();
      toast(
        "success",
        "Events updated",
        c
          ? `${c.inserted} new, ${c.updated} changed, ${c.unchanged} unchanged${c.failed ? `, ${c.failed} could not be read` : ""}.`
          : "The list now has the latest events.",
      );
      if (hasPrefsNow.current) void findEvents(); // in the background; the page stays usable
    },
    [toast, refreshCatalog, findEvents],
  );
  const imp = useEventImport(importFinished);

  // Whether preferences exist decides if "Run Event Agent" and poster reading are allowed.
  useEffect(() => {
    eventApi.getPreferences(userId).then(
      (p) => { setHasPrefs(!!p); hasPrefsNow.current = !!p; setPrefPlaces(p?.locations ?? []); },
      () => { setHasPrefs(false); hasPrefsNow.current = false; setPrefPlaces([]); },
    );
  }, [userId, refreshKey]);

  // The student's own city, used for "Only <city>" when no Places are saved.
  useEffect(() => {
    api.getStudentProfile(userId).then((p) => setCity(p.city ?? ""), () => setCity(""));
  }, [userId]);
  const places = prefPlaces.length > 0 ? prefPlaces : city ? [city] : [];

  // How many events the agent has collected so far (the shared catalog).
  useEffect(() => {
    eventApi.catalogTotal().then((c) => setCatalog(c.total), () => setCatalog(null));
  }, [catalogKey]);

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
            Events from the Keski-Suomi listings and your own posters, ranked by your interests. Recommended events can go
            to your planner as social activities.
            {catalog !== null && <> The list holds {catalog} event{catalog === 1 ? "" : "s"} right now.</>}
          </p>
        </div>
      </div>

      <div className="grid two">
        <PreferencesCard
          onSaved={refresh}
          hasPrefs={hasPrefs}
          running={finding || imp.importing}
          busyText={imp.importing ? "Getting events…" : "Finding events… (1–2 min)"}
          onRun={findEvents}
        />
        <PosterCard
          onDone={(shared) => {
            refresh(); // "Events picked for you"
            if (shared) refreshCatalog(); // shared poster events are saved in the catalog
          }}
          onResult={setPoster}
          hasPrefs={hasPrefs}
        />
      </div>
      {poster && (
        <div style={{ marginTop: 16 }}>
          <PosterResultsCard result={poster} onClear={() => setPoster(null)} />
        </div>
      )}
      <div style={{ marginTop: 16 }}>
        <RecommendationsCard refreshKey={refreshKey} hasPrefs={hasPrefs} finding={finding} />
      </div>
      <div style={{ marginTop: 16 }}>
        <CatalogCard places={places} reloadKey={catalogKey} imp={imp} finding={finding} />
      </div>
    </>
  );
}
