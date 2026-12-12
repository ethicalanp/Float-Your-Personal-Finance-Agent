"use client";

import { useEffect, useState } from "react";
import { UpgradeSheet } from "./UpgradeSheet";

export function GlobalUpgradeSheet() {
  const [open, setOpen] = useState(false);
  const [feature, setFeature] = useState<string | null>(null);

  useEffect(() => {
    function onOpen(e: Event) {
      const detail = (e as CustomEvent<{ feature?: string | null }>).detail;
      setFeature(detail?.feature ?? null);
      setOpen(true);
    }
    window.addEventListener("float_open_upgrade_sheet", onOpen);
    return () => window.removeEventListener("float_open_upgrade_sheet", onOpen);
  }, []);

  return <UpgradeSheet open={open} onClose={() => setOpen(false)} highlightedFeature={feature} />;
}
