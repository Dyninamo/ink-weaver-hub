import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Fish, Cloud, MapPin, Mail } from "lucide-react";
import { useNavigate } from "react-router-dom";
import heroImage from "@/assets/landing-dawn-cast.jpg.asset.json";
import flyBoxImage from "@/assets/landing-fly-box.jpg.asset.json";
import troutImage from "@/assets/landing-trout-release.jpg.asset.json";
import boatImage from "@/assets/landing-reservoir-boat.jpg.asset.json";

const photoTiles = [
  { src: flyBoxImage.url, label: "The right fly", alt: "An open wooden fly box full of trout flies beside a rod and reel" },
  { src: troutImage.url, label: "More fish to hand", alt: "A brown trout being released in clear water" },
  { src: boatImage.url, label: "Any water, any day", alt: "Two anglers in a boat on a reservoir under breaking clouds" },
];

const Landing = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Section */}
      <section className="relative min-h-[100svh] flex items-end md:items-center overflow-hidden bg-photo-ink">
        <img
          src={heroImage.url}
          alt="A fly fisher casting a long loop of line across a reservoir at dawn"
          className="landing-drift absolute inset-0 h-full w-full object-cover object-[80%_center]"
        />
        {/* Ink for legibility: from the left on wide screens, from the bottom on phones */}
        <div className="absolute inset-0 bg-gradient-to-t from-photo-ink via-photo-ink/55 to-photo-ink/10 md:bg-gradient-to-r md:from-photo-ink/85 md:via-photo-ink/45 md:to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-photo-ink to-transparent" />

        <div className="relative z-10 w-full max-w-6xl mx-auto px-5 md:px-8 pb-16 pt-24 md:py-24 text-center md:text-left">
          <h1 className="text-4xl md:text-7xl font-bold tracking-tight text-primary-foreground mb-5 md:mb-6 drop-shadow-lg">
            Your Pocket Guide
          </h1>
          <p className="text-base md:text-xl text-primary-foreground/90 mb-6 md:mb-8 drop-shadow-md max-w-xl mx-auto md:mx-0">
            Get personalized fishing recommendations powered by AI. Real-time weather, interactive
            maps, and expert advice for UK's premier fishing venues.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 md:gap-4 justify-center md:justify-start">
            <Button
              size="lg"
              onClick={() => navigate("/auth")}
              className="shadow-medium text-base md:text-lg px-6 md:px-8"
            >
              Get Started
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => navigate("/auth")}
              className="bg-primary-foreground/10 text-primary-foreground border-primary-foreground/40 hover:bg-primary-foreground/20 hover:text-primary-foreground backdrop-blur-sm text-base md:text-lg px-6 md:px-8"
            >
              Sign In
            </Button>
          </div>
        </div>
      </section>

      {/* Photo strip */}
      <section className="bg-photo-ink px-4 pb-12 md:pb-20">
        <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-5">
          {photoTiles.map((tile) => (
            <figure key={tile.label} className="group relative aspect-[4/3] overflow-hidden rounded-xl">
              <img
                src={tile.src}
                alt={tile.alt}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-photo-ink/85 via-transparent to-transparent" />
              <figcaption className="absolute bottom-0 left-0 p-4 text-lg font-semibold text-primary-foreground">
                {tile.label}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* Features Section */}
      <section className="py-12 md:py-20 px-4">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-2xl md:text-4xl font-bold text-center mb-8 md:mb-12 text-foreground">
            Everything You Need for a Successful Catch
          </h2>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            <Card className="p-4 md:p-6 hover:shadow-medium transition-shadow">
              <div className="w-10 h-10 md:w-12 md:h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-3 md:mb-4">
                <Fish className="w-5 h-5 md:w-6 md:h-6 text-primary" />
              </div>
              <h3 className="text-lg md:text-xl font-semibold mb-2 text-card-foreground">AI Insights</h3>
              <p className="text-sm md:text-base text-muted-foreground">
                Claude AI analyzes fishing reports and conditions to give you personalized advice.
              </p>
            </Card>

            <Card className="p-4 md:p-6 hover:shadow-medium transition-shadow">
              <div className="w-10 h-10 md:w-12 md:h-12 bg-secondary/10 rounded-lg flex items-center justify-center mb-3 md:mb-4">
                <Cloud className="w-5 h-5 md:w-6 md:h-6 text-secondary" />
              </div>
              <h3 className="text-lg md:text-xl font-semibold mb-2 text-card-foreground">Weather Forecast</h3>
              <p className="text-sm md:text-base text-muted-foreground">
                Real-time weather data including wind, temperature, and precipitation forecasts.
              </p>
            </Card>

            <Card className="p-4 md:p-6 hover:shadow-medium transition-shadow">
              <div className="w-10 h-10 md:w-12 md:h-12 bg-accent/10 rounded-lg flex items-center justify-center mb-3 md:mb-4">
                <MapPin className="w-5 h-5 md:w-6 md:h-6 text-accent" />
              </div>
              <h3 className="text-lg md:text-xl font-semibold mb-2 text-card-foreground">Interactive Maps</h3>
              <p className="text-sm md:text-base text-muted-foreground">
                Find the best fishing spots with pins showing hot zones and entry points.
              </p>
            </Card>

            <Card className="p-4 md:p-6 hover:shadow-medium transition-shadow">
              <div className="w-10 h-10 md:w-12 md:h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-3 md:mb-4">
                <Mail className="w-5 h-5 md:w-6 md:h-6 text-primary" />
              </div>
              <h3 className="text-lg md:text-xl font-semibold mb-2 text-card-foreground">Email Delivery</h3>
              <p className="text-sm md:text-base text-muted-foreground">
                Get your complete fishing advice emailed with weather and map included.
              </p>
            </Card>
          </div>
        </div>
      </section>

      {/* Venues Section */}
      <section className="py-12 md:py-20 px-4 bg-muted/30">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-2xl md:text-4xl font-bold mb-4 md:mb-6 text-foreground">Featured Venues</h2>
          <p className="text-base md:text-lg text-muted-foreground mb-5 md:mb-8">
            Get expert advice for these premier UK fishing destinations
          </p>
          <div className="grid sm:grid-cols-2 gap-4 text-left">
            {["Grafham Water", "Rutland Water", "Pitsford Water", "Ravensthorpe Reservoir"].map(
              (venue) => (
                <Card key={venue} className="p-4 hover:shadow-soft transition-shadow">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center">
                      <Fish className="w-5 h-5 text-primary-foreground" />
                    </div>
                    <span className="font-medium text-card-foreground">{venue}</span>
                  </div>
                </Card>
              )
            )}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="relative overflow-hidden bg-photo-ink py-20 md:py-32 px-4">
        <img
          src={boatImage.url}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-photo-ink/65" />
        <div className="relative max-w-3xl mx-auto text-center">
          <h2 className="text-2xl md:text-4xl font-bold mb-4 md:mb-6 text-primary-foreground drop-shadow-lg">
            Ready to Improve Your Catch?
          </h2>
          <p className="text-base md:text-lg text-primary-foreground/90 mb-5 md:mb-8 drop-shadow-md">
            Join now and get AI-powered fishing advice tailored to your chosen venue and date.
          </p>
          <Button
            size="lg"
            onClick={() => navigate("/auth")}
            className="shadow-medium text-base md:text-lg px-6 md:px-8"
          >
            Create Free Account
          </Button>
        </div>
      </section>
    </div>
  );
};

export default Landing;
