"use client";

import React, { useCallback, useState } from "react";
import { apiFetch } from "@/lib/api";
import { RoadUndoFab } from "./RoadShared";
import { RoadHomeView, RoadTripDetailView, RoadTripsView } from "./RoadHomeAndTrips";
import { RoadNewTripWizardView } from "./RoadNewTripWizard";
import {
  RoadFleetView,
  RoadMessagesView,
  RoadReferencesView,
  RoadTirCarnetView,
} from "./RoadFleetTirMessagesRefs";

interface Props {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  userName: string;
  readOnly?: boolean;
  onNotify: (msg: string) => void;
}

export function RoadWorkspace({ activeTab, onSelectTab, userName, readOnly = false, onNotify }: Props) {
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [selectedStage, setSelectedStage] = useState<number | null>(null);
  const [returnSourceTrip, setReturnSourceTrip] = useState<any | null>(null);
  const [lastUndo, setLastUndo] = useState<{ id: string; action_label: string } | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const openTrip = useCallback(
    (tripId: string, stageIdx?: number) => {
      setSelectedTripId(tripId);
      setSelectedStage(stageIdx ?? null);
      if (activeTab !== "reysler") {
        onSelectTab("reysler");
      }
    },
    [activeTab, onSelectTab]
  );

  const startReturnTrip = useCallback(
    (trip: any) => {
      setReturnSourceTrip(trip);
      setSelectedTripId(null);
      onSelectTab("yeni");
    },
    [onSelectTab]
  );

  const handleUndo = useCallback(async () => {
    try {
      const res = await apiFetch<any>("/api/v1/road/undo", { method: "POST" });
      setLastUndo(res.next_undo || null);
      setRefreshNonce((n) => n + 1);
      onNotify(`Geri alındı: ${res.undone}`);
    } catch (e: any) {
      onNotify(e.message || "Geri almaq olmadı");
    }
  }, [onNotify]);

  // If user switches away from reysler, clear selectedTripId so tab change is crisp
  const showingTripDetail = activeTab === "reysler" && Boolean(selectedTripId);

  return (
    <div key={refreshNonce}>
      {activeTab === "home" && (
        <RoadHomeView
          userName={userName}
          onNavigateTab={(tb) => {
            setSelectedTripId(null);
            setReturnSourceTrip(null);
            onSelectTab(tb);
          }}
          onOpenTrip={openTrip}
          onNotify={onNotify}
          onUndoChanged={setLastUndo}
        />
      )}

      {activeTab === "yeni" && (
        <RoadNewTripWizardView
          onNotify={onNotify}
          initialBackOfTrip={returnSourceTrip}
          onCreated={(trips) => {
            setReturnSourceTrip(null);
            if (trips.length === 1) {
              openTrip(trips[0].id);
            } else {
              setSelectedTripId(null);
              onSelectTab("reysler");
            }
          }}
        />
      )}

      {activeTab === "reysler" &&
        (showingTripDetail && selectedTripId ? (
          <RoadTripDetailView
            tripId={selectedTripId}
            initialStage={selectedStage}
            readOnly={readOnly}
            onBack={() => {
              setSelectedTripId(null);
              setSelectedStage(null);
            }}
            onOpenTrip={(id) => openTrip(id)}
            onStartReturnTrip={startReturnTrip}
            onNotify={onNotify}
            onUndoChanged={setLastUndo}
          />
        ) : (
          <RoadTripsView
            onOpenTrip={openTrip}
            onStartReturnTrip={startReturnTrip}
            onNewTrip={() => {
              setReturnSourceTrip(null);
              onSelectTab("yeni");
            }}
            onNotify={onNotify}
          />
        ))}

      {activeTab === "tir" && <RoadTirCarnetView onNotify={onNotify} onUndoChanged={setLastUndo} />}
      {activeTab === "avtopark" && <RoadFleetView onNotify={onNotify} />}
      {activeTab === "mesajlar" && <RoadMessagesView onNotify={onNotify} />}
      {activeTab === "soraqca" && <RoadReferencesView onNotify={onNotify} />}

      {!readOnly && <RoadUndoFab lastUndo={lastUndo} onUndo={handleUndo} />}
    </div>
  );
}
