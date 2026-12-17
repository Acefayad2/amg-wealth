"use client";
import { useEffect } from "react";
import { embeddedInAmg } from "@/lib/app-embed";

export default function EmbedMode() {
  useEffect(() => {
    if (!embeddedInAmg()) return;
    document.body.setAttribute("data-amg-app-embed", "");
    return () => document.body.removeAttribute("data-amg-app-embed");
  }, []);
  return null;
}
