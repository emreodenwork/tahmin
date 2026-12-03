"use client";

import { useEffect, useState } from "react";
import { localDay } from "./dates";

export const tz =
  typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "Europe/Istanbul";

export function today() {
  return localDay(new Date(), tz);
}

/** Seçili gün; bugünün tarihi tarayıcı saat dilimine bağlı olduğu için hidrasyondan sonra ayarlanır */
export function useDay() {
  const [date, setDate] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setDate(today()), []);
  return [date, setDate] as const;
}
