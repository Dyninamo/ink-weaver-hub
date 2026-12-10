# src/components — project rules
- Map popups and any other imperative HTML are built from DOM nodes with `textContent` (`map/popupContent.ts`), never an HTML string with row values in it. Why: a shared report's locations ran the sharer's script (307).
