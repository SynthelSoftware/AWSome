# 4. A guard in front of the emulator

**Context.** Floci answers any request that reaches it. A website the user visits could create, change
and read emulated resources, and its console on port 4500 had no protection either. Floci's own settings
do not solve this: the signature check lets unsigned requests pass, and the list of allowed hosts takes
no patterns, which functions, buckets and APIs need.

**Decision.** `scripts/guard.ts`, a small Node.js program in its own container, is the only way to
Floci's port. It refuses a foreign Host header, which stops DNS rebinding, and a foreign Origin header,
which browsers add to every request that can change something. All else passes unchanged. Floci's
console is off. Images and GitHub Actions are pinned by hash.

**Alternatives.** nginx would do the same with another image and language. Guarding inside the AWSome
server would leave Floci open, and would stop the AWS CLI from working without AWSome.

**Consequences.** Web pages must be served from localhost to call the emulator. Requests with another
name in the Host header, such as a custom API domain, are refused. Only HTTP/1.1 and WebSocket pass.
Containers that Floci starts reach it directly. Load balancers and databases on ports 8080 to 8089 and
7001 to 7099 are not guarded. An image that gets a security fix needs a new hash here.
