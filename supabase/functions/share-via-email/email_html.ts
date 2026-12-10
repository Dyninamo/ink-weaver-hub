// Prompt 304 Task A — the share email's HTML. Every value is escaped here, and the link is built
// from the app address and the share token only. No Deno or network use: the tests import this file.
import { escapeHtml } from "../_shared/html.ts";

export interface ReportData {
  venue: unknown;
  date: unknown;
  weather: { temperature: unknown; windDirection: unknown; windSpeed: unknown };
  advice: unknown;
  token: string;
}

export function shareUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, "")}/share/${encodeURIComponent(token)}`;
}

/** customMessage is raw text; it is escaped here like everything else. */
export function buildEmailHtml(reports: ReportData[], appUrl: string, customMessage?: string): string {
  const e = escapeHtml;
  const baseUrl = appUrl.replace(/\/+$/, "");

  const reportCards = reports.map((report) => {
    const advice = String(report.advice ?? "");
    const short = advice.substring(0, 150) + (advice.length > 150 ? "..." : "");
    return `
    <div style="border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 15px 0; background: white;">
      <h3 style="margin: 0 0 10px 0; color: #0f172a; font-size: 18px;">
        🎣 ${e(report.venue)}
      </h3>
      <p style="margin: 5px 0; color: #64748b; font-size: 14px;">
        📅 ${e(report.date)}
      </p>
      <p style="margin: 10px 0; color: #64748b; font-size: 14px;">
        🌤️ ${e(report.weather.temperature)}°C, ${e(report.weather.windDirection)} ${e(report.weather.windSpeed)}mph
      </p>
      <p style="margin: 15px 0; color: #475569; font-size: 14px; line-height: 1.6;">
        ${e(short)}
      </p>
      <a href="${e(shareUrl(baseUrl, report.token))}"
         style="display: inline-block; background: linear-gradient(135deg, #0EA5E9 0%, #0284C7 100%);
                color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;
                font-weight: 500; margin-top: 10px;">
        View Full Report →
      </a>
    </div>
  `;
  }).join("");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Fishing Advice Shared With You</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f8fafc;">
  <div style="max-width: 600px; margin: 0 auto; background-color: white;">
    <!-- Header -->
    <div style="background: linear-gradient(135deg, #0EA5E9 0%, #0284C7 100%); color: white; padding: 40px 30px; text-align: center;">
      <h1 style="margin: 0; font-size: 28px; font-weight: 700;">
        🎣 Fishing Advice Shared With You
      </h1>
      <p style="margin: 10px 0 0 0; font-size: 16px; opacity: 0.95;">
        AI-Powered Fishing Intelligence
      </p>
    </div>

    <!-- Content -->
    <div style="padding: 30px;">
      ${customMessage ? `
        <div style="background: #f1f5f9; border-left: 4px solid #0EA5E9; padding: 15px; margin-bottom: 25px; border-radius: 4px;">
          <p style="margin: 0; color: #334155; font-style: italic; font-size: 15px;">
            "${e(customMessage)}"
          </p>
        </div>
      ` : ""}

      <p style="color: #334155; font-size: 16px; line-height: 1.6; margin: 0 0 20px 0;">
        Someone thought you'd find these fishing reports helpful:
      </p>

      ${reportCards}

      <div style="margin-top: 30px; padding: 20px; background: #f8fafc; border-radius: 8px; text-align: center;">
        <p style="margin: 0 0 15px 0; color: #475569; font-size: 14px;">
          Want your own AI-powered fishing insights?
        </p>
        <a href="${e(baseUrl)}/auth"
           style="display: inline-block; background: #10b981; color: white; padding: 12px 30px;
                  text-decoration: none; border-radius: 6px; font-weight: 500; font-size: 14px;">
          Sign Up For Free
        </a>
      </div>
    </div>

    <!-- Footer -->
    <div style="background: #f8fafc; padding: 30px; text-align: center; border-top: 1px solid #e5e7eb;">
      <p style="margin: 0 0 5px 0; color: #0f172a; font-weight: 600; font-size: 14px;">
        Powered by Fishing Intelligence Advisor
      </p>
      <p style="margin: 0; color: #64748b; font-size: 12px;">
        Get AI-powered fishing insights for better catches
      </p>
      <p style="margin: 15px 0 0 0; color: #94a3b8; font-size: 11px;">
        This email was sent because someone shared fishing advice with you.
      </p>
    </div>
  </div>
</body>
</html>`;
}
