
- Users never write `reference_data` directly: the client calls the `record_reference_value` RPC (add or +1 only). Why: direct insert/update policies let any signed-in user rewrite shared suggestions.
- Share tokens (`share_links`, `shared_reports`) are resolved only via `get_share_link` or service-role edge functions, never by a public SELECT policy. Why: a public read exposes every token.
