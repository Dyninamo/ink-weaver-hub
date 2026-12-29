import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/manrope/800.css";
import "./index.css";
import { installGlobalEventHooks, installLifecycleLogger } from "./services/eventLogger";
import { installGlobalClickLogger } from "./services/clickLogger";
import { installInvokeLogger } from "./services/invokeLogger";
import { installAuthRefreshGuard } from "./lib/authRefreshGuard";

installGlobalEventHooks();
installLifecycleLogger();
installGlobalClickLogger();
installInvokeLogger();
installAuthRefreshGuard();

createRoot(document.getElementById("root")!).render(<App />);

// build: republish 2026-06-07T11:38:02Z
