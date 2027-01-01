# 6. Usage data

## Decision

AWSome shares anonymous usage data with its maintainers. It is on by default, announced at the first start,
and can be turned off in the settings or with `DO_NOT_TRACK=1`.

- Only the local server sends it. The browser stays limited to the local server, and no analytics script
  is loaded.
- A strict schema decides what can leave the computer. There is no field for free text.
- Automated runs are not counted.

## Consequences

Some laws ask for consent before such data is collected. The maintainers have to check this for the
countries in which they offer AWSome.
