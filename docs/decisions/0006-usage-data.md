# 6. Usage data

## Decision

AWSome shares anonymous usage data with its maintainers, but only after the user agreed in the welcome window.
The box there is not ticked beforehand. `DO_NOT_TRACK=1` turns everything off, including the question.

- Only the local server sends it. The browser stays limited to the local server, and no analytics script
  is loaded.
- A strict schema decides what can leave the computer. There is no field for free text.
- Automated runs are not counted.

## Consequences

The numbers cover only users who agreed, so they show trends and not the number of all users. Version 0.2.0
collected by default and only told its users. Those are asked too.
