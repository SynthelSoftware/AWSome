# Usage data

AWSome can share anonymous usage data with its maintainers at Synthel. **This is off by default.** It starts
only when you turn on **Share anonymous usage data with Synthel** in the settings, and turning it off there
stops it at once. Without your choice, nothing is counted, stored or sent.

Versions without a PostHog project do not show the setting and cannot send anything. This is the case until
the maintainers set one up.

## What is sent

The local server sends a few small events over HTTPS to [PostHog](https://posthog.com) in the EU: shortly
after the start, and then every six hours while AWSome is used. Your browser never contacts PostHog.

Every event has these fields:

| Field                                                                              | Example                                                           |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Installation ID                                                                    | A random number, made when you turn this on                       |
| `os`, `os_version`, `arch`                                                         | `macOS`, `22.6`, `arm64`                                          |
| `cpu_cores`, `memory_gb`                                                           | `5-8`, `16-31`. Only ranges                                       |
| `time_zone`                                                                        | `Europe/Stockholm`. It gives a rough idea of where AWSome is used |
| `installed_with`                                                                   | `npm`, `homebrew`, `source`                                       |
| `awsome_version`, `node_version`, `npm_version`, `docker_version`, `floci_version` | `0.1.0`                                                           |

| Event              | When                         | Its own fields                                                   |
| ------------------ | ---------------------------- | ---------------------------------------------------------------- |
| `app_started`      | AWSome started               | Time it took                                                     |
| `app_updated`      | First start of a new version | Previous version                                                 |
| `app_active`       | With every sending           | Number of sessions, state of Docker and of the emulator          |
| `feature_used`     | An operation was used        | Service, operation, how often, how often it failed, time         |
| `operation_failed` | An operation failed          | Service, operation, error code such as `NoSuchBucket`, how often |
| `start_failed`     | AWSome could not start       | One of eight fixed reasons, such as `port-in-use`                |

A session ends after 30 minutes without use.

## What is never sent

Credentials, source code, environment variables, files, paths, host and user names, error messages, and the
names, settings or contents of your resources. Each field must match a strict rule in
[telemetry.ts](../apps/server/src/telemetry.ts), which has no place for free text.

PostHog is told not to create a person profile and not to look up a location. As with every internet
connection, it sees your IP address. The maintainers' project is set to discard it.

## Your control

- The choice, the ID and unsent numbers are in `.awsome/telemetry.json` in your home folder.
- Turning it off deletes the ID and all unsent numbers. Turning it on again makes a new ID.
- To have data deleted that was already sent, copy the installation ID from the settings **before** you
  turn it off, and send it to synthel@zohomail.in. Without the ID nobody can find your data.
- `DO_NOT_TRACK=1` removes the setting and stops everything, whatever was chosen before.

## For maintainers

1. Create a PostHog project in the **EU** region.
2. In its settings, turn on **Discard client IP data**. The text above promises this.
3. Put the project API key (`phc_…`) in `packages/shared/src/identity.ts`. It may be public: it can send
   events, but not read them. Never commit a personal API key (`phx_…`).
4. Create a personal API key with the scopes `dashboard:read`, `dashboard:write` and `insight:write`. Set
   `POSTHOG_PERSONAL_API_KEY` and `POSTHOG_PROJECT_ID` in your terminal, and run `npm run posthog`. It creates
   four dashboards: installations, systems and versions, features, and health. Existing ones are kept.

To try it without touching the real project, set `AWSOME_POSTHOG_KEY` and `AWSOME_POSTHOG_HOST`. Anyone
can send invented events with the public key, so treat the numbers as an estimate.
