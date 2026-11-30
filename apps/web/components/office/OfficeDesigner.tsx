"use client";

// "Arrange your sidebars" on the office's own host: Weered's Design mode
// (components/shell/ShellDesigner.tsx), opened from the bar's Customize
// button, for a member's own two sidebars. What it changes and where it is
// kept is lib/officeShell.ts. Mounted once by RootFrame; the designer's own
// code is only fetched the first time someone opens it, and nothing here
// draws off the office's host.

import React, { useEffect } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { stopDesign, useShellDesign } from "@/lib/shellDesign";
import { useProHost } from "./useOffice";

const ShellDesigner = dynamic(() => import("../shell/ShellDesigner"), { ssr: false });

export default function OfficeDesigner() {
  const pro = useProHost();
  const pathname = usePathname() || "";
  const s = useShellDesign();
  // Walking to another floor or into a room leaves Design mode; what was
  // changed and not saved waits as a draft in this browser.
  useEffect(() => {
    if (!pro) return;
    return () => stopDesign();
  }, [pro, pathname]);
  if (!pro || !s.designing) return null;
  return <ShellDesigner />;
}
