// Prompt 310 Task 1.7 — every day MET Norway gives for a venue. From the fourth day on the
// temperature is a range and a line says forecasts further ahead are less certain.
import { useState } from "react";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { getForecastDays, forecastTempText, type ForecastDays } from "@/services/weatherService";
import { windMph } from "@/services/adviceService";

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const compass = (deg: number | null) =>
  deg == null ? "" : COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default function VenueForecast({ venueId }: { venueId: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ForecastDays | null | undefined>(undefined);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && data === undefined) setData(await getForecastDays(venueId));
  };

  return (
    <div className="rounded-md bg-muted/50 text-xs">
      <button type="button" onClick={toggle} aria-expanded={open}
        className="flex w-full items-center justify-between px-3 py-2 font-medium">
        Forecast for the days ahead
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2">
          {data === undefined && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
          {data === null && <p className="text-muted-foreground">Forecast unavailable right now.</p>}
          {data && (
            <>
              <ul className="divide-y divide-border/60">
                {data.days.map((d, i) => {
                  const wind = windMph(d.wind_mean_ms);
                  return (
                    <li key={d.date}>
                      {i === 3 && (
                        <p className="py-1.5 text-muted-foreground">Further ahead, forecasts are less certain.</p>
                      )}
                      <div className="grid grid-cols-[5.5rem_1fr_1fr_3.5rem] items-center gap-2 py-1.5">
                        <span className="font-medium">{dayLabel(d.date)}</span>
                        <span>{forecastTempText(d, i)}</span>
                        <span>{wind != null ? `${wind} mph ${compass(d.wind_direction_deg)}` : ""}</span>
                        <span className="text-right">{d.precip_mm} mm</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[11px] text-muted-foreground">{data.credit}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
