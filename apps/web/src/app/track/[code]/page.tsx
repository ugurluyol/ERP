"use client";

import React from "react";
import { useParams } from "next/navigation";
import { PublicCargoTracker } from "@/tracking/PublicCargoTracker";

export default function PublicTrackByCodePage() {
  const params = useParams<{ code: string }>();
  const code = params?.code ? decodeURIComponent(String(params.code)) : "";
  return <PublicCargoTracker initialCode={code} />;
}
