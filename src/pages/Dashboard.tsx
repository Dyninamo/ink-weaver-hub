import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Fish, LogOut, AlertCircle, ArrowRight, Clock, Share2, CheckSquare, Square, BookOpen, Users } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { format, formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import DebugPanel from "@/components/DebugPanel";

import VenueSearch from "@/components/VenueSearch";
import { getFishingAdvice, getVenueAdviceV5, VENUE_ADVICE_V5, AdviceServiceError, ServiceMisconfiguredError, VenueNotFoundError, type FishingAdviceResponse } from "@/services/adviceService";
import { displayVenue } from "@/lib/venueLabel";
import { supabase } from "@/integrations/supabase/client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getRecentQueries, getQueryById, QueryServiceError } from "@/services/queryService";
import type { QuerySummary } from "@/services/queryService";
import { ShareDialog } from "@/components/ShareDialog";


const Dashboard = () => {
  const navigate = useNavigate();
  const { user, signOut: authSignOut } = useAuth();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [weatherWarning, setWeatherWarning] = useState(false);
  const [recentQueries, setRecentQueries] = useState<QuerySummary[]>([]);
  const [isLoadingQueries, setIsLoadingQueries] = useState(true);
  const [isLoadingQuery, setIsLoadingQuery] = useState(false);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedQueryIds, setSelectedQueryIds] = useState<Set<string>>(new Set());
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  // Prompt 237 — unknown-venue state (suggestions returned by edge fn 422)
  const [venueNotFound, setVenueNotFound] = useState<{
    submitted: string;
    suggestions: { venue_id: string; name: string }[];
    dateString: string;
    waterTypeOverride?: "stillwater" | "river";
  } | null>(null);

  // Fetch recent queries on mount
  useEffect(() => {
    const fetchRecentQueries = async () => {
      try {
        setIsLoadingQueries(true);
        const queries = await getRecentQueries(5);
        setRecentQueries(queries);
      } catch (err) {
        console.error('Error loading recent queries:', err);
      } finally {
        setIsLoadingQueries(false);
      }
    };

    if (user) {
      fetchRecentQueries();
    }
  }, [user]);

  const getUserInitials = () => {
    if (!user?.email) return "U";
    return user.email.charAt(0).toUpperCase();
  };

  const handleAdviceRequest = async (
    venueId: string,
    venueName: string,
    dateString: string,
    waterTypeOverride?: "stillwater" | "river"
  ) => {
    setError(null);
    setWeatherWarning(false);
    setVenueNotFound(null);
    setIsLoading(true);

    const isHomeSentinel = venueId === "__home__";

    try {
      // Log venue selection to history (fire-and-forget) — skip for Home sentinel
      // since the FK references venues_new and the sentinel won't resolve.
      if (user && !isHomeSentinel) {
        supabase
          .from("user_venue_history")
          .insert({ user_id: user.id, venue_id: venueId, action: "advice" })
          .then(({ error }) => {
            if (error) console.error("History log failed:", error);
            // Prune old history
            supabase
              .from("user_venue_history")
              .select("id")
              .eq("user_id", user.id)
              .order("created_at", { ascending: false })
              .range(50, 999)
              .then(({ data: oldRows }) => {
                if (oldRows && oldRows.length > 0) {
                  supabase
                    .from("user_venue_history")
                    .delete()
                    .in("id", oldRows.map((r) => r.id))
                    .then();
                }
              });
          });
      }

      setLoadingMessage("Analysing conditions and fetching weather...");

      // 264: a real venue's advice comes from get-venue-advice, with the v2 sections alongside.
      // Home stays on the full v2 path below.
      if (VENUE_ADVICE_V5 && !isHomeSentinel) {
        const { venueAdvice, sections } = await getVenueAdviceV5(venueId, venueName, dateString);
        navigate("/results", {
          state: {
            venueAdvice,
            sections,
            venue: venueAdvice?.venue?.name ?? venueName,
            venueId,
            date: format(new Date(dateString), "PPP"),
            queryId: venueAdvice?.query_id,
          },
        });
        return;
      }

      const result = await getFishingAdvice(venueName, dateString, undefined, false, waterTypeOverride);

      if ('weather' in result && result.weather) {
        navigate("/results", {
          state: { adviceV2: result, venue: venueName, venueId, date: format(new Date(dateString), "PPP") },
        });
      } else {
        const adviceData = result as FishingAdviceResponse;
        navigate("/results", {
          state: {
            venue: venueName,
            venueId,
            date: format(new Date(dateString), "PPP"),
            advice: adviceData.advice,
            prediction: adviceData.prediction,
            locations: adviceData.locations,
            weatherData: adviceData.weatherData,
            queryId: adviceData.queryId,
            tier: adviceData.tier,
            season: adviceData.season,
            weatherCategory: adviceData.weatherCategory,
            model_info: adviceData.model_info,
          },
        });
      }
    } catch (err) {
      console.error("Error getting fishing advice:", err);

      if (err instanceof VenueNotFoundError) {
        // Prompt 237 — surface the not-found state instead of an authoritative card.
        setVenueNotFound({
          submitted: err.submitted,
          suggestions: err.suggestions,
          dateString,
          waterTypeOverride,
        });
      } else if (err instanceof ServiceMisconfiguredError) {
        setError(err.message);
        toast({
          variant: "destructive",
          title: "Service Unavailable",
          description: "Backend is temporarily misconfigured. Please contact support.",
        });
      } else if (err instanceof AdviceServiceError) {
        if (err.code === "NOT_AUTHENTICATED") {
          setError("You need to be logged in to get fishing advice.");
          toast({
            variant: "destructive",
            title: "Authentication Required",
            description: "Please log in to continue.",
          });
        } else {
          setError(err.message);
          toast({
            variant: "destructive",
            title: "Failed to Get Advice",
            description: err.message,
          });
        }
      } else {
        setError("An unexpected error occurred. Please try again.");
        toast({
          variant: "destructive",
          title: "Error",
          description: "Failed to get fishing advice. Please try again.",
        });
      }
    } finally {
      setIsLoading(false);
      setLoadingMessage("");
    }
  };

  const handleViewQuery = async (queryId: string) => {
    try {
      setIsLoadingQuery(true);
      const query = await getQueryById(queryId);
      // 264: a row saved with the whole answer reopens as the full card (the v2 sections are
      // not stored, so they are left out). Older rows fall through to the text-only view.
      const adviceJson = (query as any).advice_json;
      if (VENUE_ADVICE_V5 && adviceJson && typeof adviceJson === "object") {
        navigate("/results", {
          state: {
            venueAdvice: adviceJson,
            sections: null,
            venue: query.venue,
            date: format(new Date(query.query_date), "PPP"),
            queryId: query.id,
          },
        });
        return;
      }
      // Prompt 233 Fix C — Results reads `state.advice_text` (string) and
      // `state.adviceV2` (structured). The queries table only persists
      // `advice_text`, `recommended_locations`, `weather_data` — no structured
      // v2 payload — so pass what we have on the keys Results expects.
      navigate("/results", {
        state: {
          venue: query.venue,
          date: format(new Date(query.query_date), "PPP"),
          advice_text: query.advice_text,
          locations: query.recommended_locations,
          weatherData: query.weather_data,
          queryId: query.id,
        },
      });
    } catch (err) {
      console.error("Error loading query:", err);
      if (err instanceof QueryServiceError) {
        toast({ variant: "destructive", title: "Failed to Load Query", description: err.message });
      } else {
        toast({ variant: "destructive", title: "Error", description: "Failed to load query details. Please try again." });
      }
    } finally {
      setIsLoadingQuery(false);
    }
  };

  const handleSignOut = async () => {
    setIsLoading(true);
    await authSignOut();
    navigate("/");
  };

  const handleToggleSelectionMode = () => {
    setIsSelectionMode(!isSelectionMode);
    setSelectedQueryIds(new Set());
  };

  const handleSelectQuery = (queryId: string, checked: boolean) => {
    const newSelected = new Set(selectedQueryIds);
    if (checked) newSelected.add(queryId);
    else newSelected.delete(queryId);
    setSelectedQueryIds(newSelected);
  };

  const handleSelectAll = () => {
    if (selectedQueryIds.size === recentQueries.length) {
      setSelectedQueryIds(new Set());
    } else {
      setSelectedQueryIds(new Set(recentQueries.map(q => q.id)));
    }
  };

  const handleShareSelected = () => setIsShareDialogOpen(true);

  const handleShareComplete = () => {
    setIsShareDialogOpen(false);
    setIsSelectionMode(false);
    setSelectedQueryIds(new Set());
    toast({ title: "Success!", description: "Reports shared successfully" });
  };

  const handleCancelSelection = () => {
    setIsSelectionMode(false);
    setSelectedQueryIds(new Set());
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-primary text-primary-foreground py-4 md:py-6 px-4 shadow-medium">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 backdrop-blur-sm rounded-full flex items-center justify-center">
              <Fish className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold">Fishing Advice</h1>
              <p className="text-sm text-white/80">Get AI-powered insights</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {user && (
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-white/20 backdrop-blur-sm rounded-full flex items-center justify-center font-semibold">
                  {getUserInitials()}
                </div>
                <div className="hidden sm:block text-right">
                  <p className="text-sm font-medium">{user.email}</p>
                  <p className="text-xs text-white/70">My Profile</p>
                </div>
              </div>
            )}
            <Button
              variant="outline"
              className="bg-white/10 text-white border-white/30 hover:bg-white/20 backdrop-blur-sm"
              onClick={handleSignOut}
              disabled={isLoading}
            >
              <LogOut className="w-4 h-4 sm:mr-2" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Navigation */}
      <nav className="bg-card border-b border-border">
        <div className="max-w-4xl mx-auto px-4 flex gap-1 overflow-x-auto">
          <Button variant="ghost" className="text-foreground font-semibold border-b-2 border-primary rounded-none">
            <Fish className="w-4 h-4 mr-2" />
            Dashboard
          </Button>
          <Button variant="ghost" className="text-muted-foreground hover:text-foreground" onClick={() => navigate("/diary")}>
            <BookOpen className="w-4 h-4 mr-2" />
            My Diary
          </Button>
          {/* Social tab removed — social features not yet finalised (prompt 186). */}
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto p-4 md:p-8">
        <Card className="shadow-medium">
          <CardHeader>
            <CardTitle className="text-xl md:text-2xl">Plan Your Fishing Trip</CardTitle>
            <CardDescription>
              Search for a venue and date to receive personalized AI-powered fishing advice
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 md:space-y-6">
            {/* Weather Warning */}
            {weatherWarning && (
              <Alert className="bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-900">
                <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <AlertDescription className="text-amber-800 dark:text-amber-300">
                  Using estimated weather conditions. Real-time data unavailable.
                </AlertDescription>
              </Alert>
            )}

            {/* Error Alert */}
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Prompt 237 — Unknown venue state */}
            {venueNotFound && (
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <div className="space-y-3">
                    <div>
                      We couldn't find <strong>{venueNotFound.submitted}</strong>.
                      {venueNotFound.suggestions.length > 0
                        ? " Did you mean:"
                        : " Try picking a venue from the search below, or use a Home archetype."}
                    </div>
                    {venueNotFound.suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {venueNotFound.suggestions.map((s) => (
                          <Button
                            key={s.venue_id}
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              handleAdviceRequest(
                                s.venue_id,
                                s.name,
                                venueNotFound.dateString,
                                venueNotFound.waterTypeOverride,
                              )
                            }
                          >
                            {s.name}
                          </Button>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          handleAdviceRequest("__home__", "__home__", venueNotFound.dateString, "river")
                        }
                      >
                        Use Home (River)
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          handleAdviceRequest("__home__", "__home__", venueNotFound.dateString, "stillwater")
                        }
                      >
                        Use Home (Stillwater)
                      </Button>
                    </div>
                  </div>
                </AlertDescription>
              </Alert>
            )}

            {/* Venue Search */}
            <VenueSearch onAdviceRequest={handleAdviceRequest} isLoading={isLoading} loadingMessage={loadingMessage} />
          </CardContent>
        </Card>

        {/* Recent Queries */}
        <div className="mt-6 md:mt-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-foreground">Recent Queries</h2>
            {recentQueries.length > 0 && (
              <Button
                variant={isSelectionMode ? "default" : "outline"}
                size="sm"
                onClick={handleToggleSelectionMode}
                className="gap-2"
              >
                <Share2 className="w-4 h-4" />
                {isSelectionMode ? "Selecting..." : "Select to Share"}
              </Button>
            )}
          </div>

          {isLoadingQueries ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <Card key={i} className="p-4 md:p-6">
                  <div className="animate-pulse">
                    <div className="h-4 bg-muted rounded w-3/4 mb-3"></div>
                    <div className="h-3 bg-muted rounded w-1/2 mb-2"></div>
                    <div className="h-3 bg-muted rounded w-1/3"></div>
                  </div>
                </Card>
              ))}
            </div>
          ) : recentQueries.length === 0 ? (
            <Card className="p-6 md:p-12">
              <div className="text-center text-muted-foreground">
                <Fish className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p className="text-lg mb-2">No queries yet</p>
                <p className="text-sm">Search for a venue above to get started!</p>
              </div>
            </Card>
          ) : (
            <>
              {isSelectionMode && (
                <div className="mb-4 flex items-center justify-between gap-4 p-4 bg-muted/50 rounded-lg">
                  <div className="flex items-center gap-4">
                    <Button variant="outline" size="sm" onClick={handleSelectAll} className="gap-2">
                      {selectedQueryIds.size === recentQueries.length ? (
                        <CheckSquare className="w-4 h-4" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                      {selectedQueryIds.size === recentQueries.length ? "Deselect All" : "Select All"}
                    </Button>
                    <span className="text-sm font-medium">
                      {selectedQueryIds.size} {selectedQueryIds.size === 1 ? "report" : "reports"} selected
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="default" size="sm" onClick={handleShareSelected} disabled={selectedQueryIds.size === 0} className="gap-2">
                      <Share2 className="w-4 h-4" />
                      Share Selected
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleCancelSelection}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {recentQueries.map((query) => {
                  const isSelected = selectedQueryIds.has(query.id);
                  return (
                    <Card
                      key={query.id}
                      className={cn(
                        "p-4 md:p-6 transition-all",
                        !isSelectionMode && "hover:shadow-medium cursor-pointer group",
                        isSelectionMode && "cursor-default",
                        isSelected && "ring-2 ring-primary"
                      )}
                      onClick={() => { if (!isSelectionMode) handleViewQuery(query.id); }}
                    >
                      <div className="flex items-start gap-3 mb-3">
                        {isSelectionMode && (
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(checked) => handleSelectQuery(query.id, checked as boolean)}
                            className="mt-1"
                          />
                        )}
                        <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                          <Fish className="w-5 h-5 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-foreground truncate">{displayVenue(query.venue)}</h3>
                          <p className="text-sm text-muted-foreground">
                            {format(new Date(query.query_date), "MMM d, yyyy")}
                          </p>
                        </div>
                      </div>
                      {!isSelectionMode && (
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Clock className="w-3 h-3" />
                            <span>{formatDistanceToNow(new Date(query.created_at), { addSuffix: true })}</span>
                          </div>
                          <Button variant="ghost" size="sm" className="text-primary group-hover:translate-x-1 transition-transform" disabled={isLoadingQuery}>
                            View
                            <ArrowRight className="w-4 h-4 ml-1" />
                          </Button>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </main>

      {/* Debug Panel */}
      {import.meta.env.DEV && <DebugPanel />}

      {/* Share Dialog */}
      <ShareDialog
        open={isShareDialogOpen}
        selectedQueryIds={Array.from(selectedQueryIds)}
        onClose={() => setIsShareDialogOpen(false)}
        onShareComplete={handleShareComplete}
      />
    </div>
  );
};

export default Dashboard;
