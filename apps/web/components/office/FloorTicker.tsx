"use client";

// The wire's ticker in a floor's tab row: on the office's own host only, so
// a lobby page can place it without asking where it is.

import React, { useEffect, useState } from "react";
import { isProHost } from "@/lib/officeFloors";
import WireTicker from "./WireTicker";

export default function FloorTicker() {
  const [pro, setPro] = useState(false);
  useEffect(() => setPro(isProHost()), []);
  return pro ? <WireTicker /> : null;
}
