# 6. Opt-in usage data in PostHog

## Decision

Usage data goes to one place, a PostHog project in the EU, and only after a user turned it on.

- The local Node.js server counts operations of the registry and sends the totals. The browser stays
  limited to the local server, and no analytics script is loaded.
- One strict schema per event decides what can leave the computer. There is no field for free text.
- PostHog's HTTP API is called with `fetch`. Its SDK would add a dependency for one request.
- Totals are sent every six hours instead of one event per click. This says less about a person and keeps
  the number of events small.
- The time zone stands in for the location, so that no IP address has to be looked up.
- Each event keeps its ID until PostHog has accepted it, so that a repeated event is not counted twice.

## Consequences

Few users turn on such a setting, so the numbers show trends, not totals. Data that was sent can be deleted
only with the installation ID.
