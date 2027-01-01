# 1. Explicit operation registry behind one generic route

**Context.** The browser needs many AWS operations, but must not be able to run arbitrary SDK commands.

**Decision.** `POST /api/:service/:operation` runs only operations listed in
`apps/server/src/operations.ts`. Each entry carries its Zod input schema, read/write kind, support
status, pagination, timeout and SDK command. Inputs and outputs keep AWS field names. Capability
reports come from the same registry. Streaming uploads and downloads will get their own routes.

**Alternatives.** A hand-written route per operation repeats validation and error handling.
Forwarding raw AWS requests would expose every operation and need signing in the browser.

**Consequences.** Adding an operation is one entry plus a schema. A service needs one registration
in the server and one in the web app, because a shared one would pull the AWS SDK into the browser.
