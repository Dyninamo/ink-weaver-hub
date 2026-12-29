import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { moreGroups } from "@/lib/features";

export default function More() {
  return (
    <div className="min-h-full bg-background">
      <div className="max-w-[420px] mx-auto p-4 pb-12">
        <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground pt-1">Everything else</p>
        <h1 className="text-xl font-semibold tracking-tight mb-2">More</h1>
        {moreGroups().map(({ group, title, features }) => (
          <section key={group} aria-labelledby={`more-${group}`}>
            <h2 id={`more-${group}`} className="settings-section-label">{title}</h2>
            {features.map((feature) => (
              <Link key={feature.id} to={feature.route!} className="w-full flex items-center gap-3 rounded-lg border border-border bg-card hover:bg-muted/40 px-3 py-2.5 text-left transition-colors mb-2">
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium">{feature.title}</span>
                  {feature.subtitle && <span className="block text-[11px] text-muted-foreground">{feature.subtitle}</span>}
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
