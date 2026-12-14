"use client";

import { Ticket } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { CatalogCard } from "@/components/event/CatalogCard";
import { PosterCard } from "@/components/event/PosterCard";
import { PreferencesCard } from "@/components/event/PreferencesCard";
import { RecommendationsCard } from "@/components/event/RecommendationsCard";
import { useUser } from "@/components/UserProvider";
import { eventApi } from "@/lib/event";

/** Event Agent page: what you want, the events it picked, and poster reading. */
export default function EventsPage() {
  const { userId } = useUser();
  const [hasPrefs, setHasPrefs] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [catalog, setCatalog] = useState<number | null>(null);
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  // Whether preferences exist decides if "Find events" and poster reading are allowed.
  useEffect(() => {
    eventApi.getPreferences(userId).then((p) => setHasPrefs(!!p), () => setHasPrefs(false));
  }, [userId, refreshKey]);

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
        <PreferencesCard onSaved={refresh} />
        <PosterCard onDone={refresh} hasPrefs={hasPrefs} />
      </div>
      <div style={{ marginTop: 16 }}>
        <RecommendationsCard refreshKey={refreshKey} hasPrefs={hasPrefs} />
      </div>
      <div style={{ marginTop: 16 }}>
        <CatalogCard />
      </div>
    </>
  );
}
