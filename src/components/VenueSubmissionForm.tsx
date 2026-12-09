import { useState, useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  buildRequestVenueBody, formatDistance, isReservedName, newRequestId,
  type RequestVenueResult, type VenueCandidate,
} from "@/lib/venueRequest";
import { Loader2, MapPin, ArrowLeft } from "lucide-react";

interface VenueSubmissionFormProps {
  initialName: string;
  userLocation: { lat: number; lng: number; source: string } | null;
  /** Prompt 296: the request resolved to a venue the angler can use now. */
  onResolved: (venueId: string, status: "provisional" | "aliased") => void;
  onCancel: () => void;
}

interface County {
  county_id: number;
  county_name: string;
  region_id: number;
  country: string;
}

interface Region {
  region_id: number;
  region_name: string;
  country: string | null;
}

const UK_POSTCODE_REGEX = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

export default function VenueSubmissionForm({
  initialName,
  userLocation,
  onResolved,
  onCancel,
}: VenueSubmissionFormProps) {
  const { user } = useAuth();

  const [name, setName] = useState(initialName);
  const [waterType, setWaterType] = useState<"stillwater" | "river" | null>(null);
  const [postcode, setPostcode] = useState("");
  const [postcodeError, setPostcodeError] = useState<string | null>(null);
  const [resolvingPostcode, setResolvingPostcode] = useState(false);
  const [locating, setLocating] = useState(false);
  const [resolvedLat, setResolvedLat] = useState<number | null>(null);
  const [resolvedLng, setResolvedLng] = useState<number | null>(null);
  const [resolvedCounty, setResolvedCounty] = useState<string | null>(null);
  const [resolvedRegionId, setResolvedRegionId] = useState<number | null>(null);
  const [resolvedRegionName, setResolvedRegionName] = useState<string | null>(null);
  const [resolvedCountry, setResolvedCountry] = useState<string | null>(null);
  const [locationSource, setLocationSource] = useState<"postcode" | "gps" | null>(null);

  // Manual county/region selection (when not inferred)
  const [counties, setCounties] = useState<County[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedCountyId, setSelectedCountyId] = useState<number | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<number | null>(null);

  // 296: the service's "Is it one of these?" step. One request id covers the question and the answer.
  const [candidates, setCandidates] = useState<VenueCandidate[] | null>(null);
  const requestIdRef = useRef<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from("counties").select("county_id, county_name, region_id, country").order("county_name").then(({ data, error }) => {
      if (error) {
        console.error("Failed to load counties:", error.message);
        setFormError("Unable to load form data. Please refresh the page.");
      } else if (data) {
        setCounties(data);
      }
    });
    supabase.from("regions").select("region_id, region_name, country").order("sort_order").then(({ data, error }) => {
      if (error) {
        console.error("Failed to load regions:", error.message);
        setFormError("Unable to load form data. Please refresh the page.");
      } else if (data) {
        setRegions(data);
      }
    });
  }, []);

  // A changed name, water type or pin is a new question.
  useEffect(() => {
    setCandidates(null);
    requestIdRef.current = null;
  }, [name, waterType, resolvedLat, resolvedLng]);

  // County selection → infer region
  useEffect(() => {
    if (selectedCountyId != null) {
      const c = counties.find((c) => c.county_id === selectedCountyId);
      if (c) {
        setSelectedRegionId(c.region_id);
        setResolvedCountry(c.country);
      }
    }
  }, [selectedCountyId, counties]);

  const inferredRegionId = resolvedRegionId ?? selectedRegionId;
  const inferredCounty = resolvedCounty ?? counties.find((c) => c.county_id === selectedCountyId)?.county_name ?? null;
  const inferredLat = resolvedLat;
  const inferredLng = resolvedLng;

  const showCountyDropdown = !resolvedCounty;
  const showRegionDropdown = !resolvedRegionId && !selectedCountyId;
  const filteredCounties = selectedRegionId
    ? counties.filter((c) => c.region_id === selectedRegionId)
    : counties;

  const hasPin = inferredLat != null && inferredLng != null;
  const canSubmit = name.trim().length > 0 && waterType != null && hasPin && !submitting;

  const handlePostcodeResolve = async () => {
    const pc = postcode.trim();
    if (!pc) return;
    if (!UK_POSTCODE_REGEX.test(pc)) {
      setPostcodeError("Invalid postcode — try again");
      return;
    }
    setPostcodeError(null);
    setResolvingPostcode(true);
    try {
      const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`);
      const json = await res.json();
      if (json.status === 200 && json.result) {
        setResolvedLat(json.result.latitude);
        setResolvedLng(json.result.longitude);
        setLocationSource("postcode");

        // Match admin_district to counties
        const district = json.result.admin_district;
        if (district) {
          const match = counties.find((c) => c.county_name.toLowerCase() === district.toLowerCase());
          if (match) {
            setResolvedCounty(match.county_name);
            setResolvedRegionId(match.region_id);
            setResolvedCountry(match.country);
            const region = regions.find((r) => r.region_id === match.region_id);
            if (region) setResolvedRegionName(region.region_name);
          }
        }
      } else {
        setPostcodeError("Invalid postcode — try again");
      }
    } catch {
      setPostcodeError("Failed to look up postcode");
    } finally {
      setResolvingPostcode(false);
    }
  };

  const handleUseGps = () => {
    const use = (lat: number, lng: number) => {
      setResolvedLat(lat);
      setResolvedLng(lng);
      setLocationSource("gps");
      setPostcodeError(null);
    };
    if (userLocation) return use(userLocation.lat, userLocation.lng);
    if (!navigator.geolocation) {
      setPostcodeError("Your location isn't available — enter a postcode instead");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => { use(position.coords.latitude, position.coords.longitude); setLocating(false); },
      () => { setPostcodeError("Your location isn't available — enter a postcode instead"); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 },
    );
  };

  const clearPin = () => {
    setResolvedLat(null);
    setResolvedLng(null);
    setLocationSource(null);
    setResolvedCounty(null);
    setResolvedRegionId(null);
    setResolvedRegionName(null);
  };

  const submit = async (choice: { confirmVenueId?: string; forceNew?: boolean } = {}) => {
    if (!user || !canSubmit || !waterType || inferredLat == null || inferredLng == null) return;
    if (isReservedName(name)) {
      toast.error(
        "That name is reserved. Use the Dashboard's built-in Home option for practice " +
        "sessions, or pick a more specific venue name."
      );
      return;
    }
    setSubmitting(true);

    try {
      requestIdRef.current ??= newRequestId();
      const body = buildRequestVenueBody({
        name,
        waterType,
        county: inferredCounty,
        regionId: inferredRegionId,
        latitude: inferredLat,
        longitude: inferredLng,
        postcode,
      }, requestIdRef.current, choice);
      const { data, error } = await supabase.functions.invoke("request-venue", { body });
      if (error) {
        const response = (error as { context?: Response }).context;
        const detail = response ? await response.json().catch(() => null) : null;
        if (response?.status === 429) {
          toast.error("You have several waters waiting for a check already — we'll get to them first.");
        } else {
          toast.error(detail?.error || error.message || "Failed to request venue");
        }
        return;
      }
      const result = data as RequestVenueResult;
      if (result.status === "candidates") {
        setCandidates(result.candidates);
        return;
      }
      onResolved(result.venue_id, result.status);
    } catch (err: any) {
      console.error("Venue request failed:", err);
      toast.error(err.message || "Failed to request venue");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <button type="button" onClick={onCancel} aria-label="Back" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h3 className="font-semibold text-foreground">Add a water</h3>
      </div>

      {formError && (
        <p className="text-sm text-destructive">{formError}</p>
      )}

      {/* Name */}
      <div>
        <Label htmlFor="venue-request-name">Venue name *</Label>
        <Input
          id="venue-request-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Pitsford Water"
          className="mt-1.5"
        />
      </div>

      {/* Water type */}
      <div>
        <Label>Water type *</Label>
        <div className="flex gap-2 mt-1.5">
          {(["stillwater", "river"] as const).map((wt) => (
            <Button
              key={wt}
              variant={waterType === wt ? "default" : "outline"}
              size="sm"
              className="flex-1 min-h-[44px] capitalize"
              onClick={() => setWaterType(waterType === wt ? null : wt)}
            >
              {wt}
            </Button>
          ))}
        </div>
      </div>

      {/* Location: needed so we can tell whether we already know this water */}
      <div>
        <Label htmlFor="venue-request-postcode">Where is it? *</Label>
        <p className="text-xs text-muted-foreground mt-0.5">
          A postcode or your current location, so we can check whether we already know this water.
        </p>
        <div className="mt-2 space-y-2">
          {hasPin ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                📍 {locationSource === "gps" ? "Using your current location" : `Postcode ${postcode.trim().toUpperCase()}`}
                {resolvedCounty && resolvedRegionName ? ` — ${resolvedCounty}, ${resolvedRegionName}` : ""}
              </span>
              <button type="button" className="text-xs text-primary hover:underline" onClick={clearPin}>Change</button>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <Input
                  id="venue-request-postcode"
                  value={postcode}
                  onChange={(e) => { setPostcode(e.target.value); setPostcodeError(null); }}
                  placeholder="e.g. NN11 3DL"
                  className="flex-1 h-10 text-sm"
                  onKeyDown={(e) => e.key === "Enter" && handlePostcodeResolve()}
                />
                <Button size="sm" onClick={handlePostcodeResolve} disabled={resolvingPostcode || !postcode.trim()} className="h-10">
                  {resolvingPostcode ? <Loader2 className="w-4 h-4 animate-spin" /> : "Look up"}
                </Button>
              </div>
              <button
                type="button"
                className="text-sm text-primary hover:underline flex items-center gap-1 min-h-[32px]"
                onClick={handleUseGps}
                disabled={locating}
              >
                {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
                Use my current location
              </button>
            </>
          )}
          {postcodeError && <p className="text-xs text-destructive">{postcodeError}</p>}
        </div>
      </div>

      {/* County dropdown (if not inferred) */}
      {showCountyDropdown && (
        <div>
          <Label className="text-sm">County (optional)</Label>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1.5"
            value={selectedCountyId ?? ""}
            onChange={(e) => setSelectedCountyId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Select county...</option>
            {filteredCounties.map((c) => (
              <option key={c.county_id} value={c.county_id}>{c.county_name}</option>
            ))}
          </select>
        </div>
      )}

      {/* Region dropdown (if no county known) */}
      {showRegionDropdown && (
        <div>
          <Label className="text-sm">Region (optional)</Label>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1.5"
            value={selectedRegionId ?? ""}
            onChange={(e) => setSelectedRegionId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Select region...</option>
            {regions.map((r) => (
              <option key={r.region_id} value={r.region_id}>{r.region_name}</option>
            ))}
          </select>
        </div>
      )}

      {/* 296: the service knows waters like this one */}
      {candidates && candidates.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/20">
          <CardContent className="p-3 space-y-2">
            <p className="text-sm font-medium text-foreground">Is it one of these?</p>
            {candidates.map((c) => (
              <Button
                key={c.venue_id}
                variant="outline"
                className="w-full h-auto min-h-[44px] justify-start text-left whitespace-normal py-2"
                disabled={submitting}
                onClick={() => submit({ confirmVenueId: c.venue_id })}
              >
                <span>
                  <span className="font-medium">{c.name}</span>
                  {formatDistance(c.distance_m) && (
                    <span className="text-muted-foreground"> — {formatDistance(c.distance_m)}</span>
                  )}
                  {c.provisional && <span className="text-muted-foreground"> (requested, not yet added)</span>}
                </span>
              </Button>
            ))}
            <Button
              variant="ghost"
              className="w-full min-h-[44px]"
              disabled={submitting}
              onClick={() => submit({ forceNew: true })}
            >
              No — it's a different water
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Submit */}
      {!candidates && (
        <Button
          onClick={() => submit()}
          disabled={!canSubmit}
          className="w-full min-h-[48px] text-base"
        >
          {submitting ? (
            <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Checking...</>
          ) : (
            `Add ${name.trim() || "venue"}`
          )}
        </Button>
      )}
    </div>
  );
}
