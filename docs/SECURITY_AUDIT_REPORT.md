# Security audit report

**Current release decision: CONDITIONAL** (see section 15).

**Update, 2027-01-01:** F-01 to F-06 were fixed after the audit, except signed releases (F-06). See
section 15. Sections 1 to 14 describe the state before the fixes, with the corrections marked.

## 1. Executive summary

**Release decision at the time of the audit: BLOCKED.** One High finding is confirmed, and two release invariants fail.

| ID   | Severity | Finding                                                                | Status        | Blocks release |
| ---- | -------- | ---------------------------------------------------------------------- | ------------- | -------------- |
| F-01 | High     | A website can control the emulator directly, going around AWSome       | Confirmed     | Yes            |
| F-02 | Medium   | The link to a function's code can lead AWSome to another local program | Confirmed     | Yes            |
| F-03 | Low      | A function's code is read without a size limit                         | Confirmed     | No             |
| F-04 | Low      | Hidden CloudFormation values appear in the CLI preview                 | Confirmed     | No             |
| F-05 | Low      | The IPv6 metadata address can be allowed by name                       | Confirmed     | No             |
| F-06 | Low      | Updates and build tools are trusted by name, not by signature or hash  | Confirmed     | No             |
| F-07 | Info     | Changes and refusals are not logged                                    | Confirmed     | No             |
| R-01 | Risk     | Floci controls Docker, and workloads can reach Floci                   | Accepted risk | Needs consent  |
| R-02 | Risk     | No login: every program and user of the computer can use AWSome        | Accepted risk | Needs consent  |

AWSome's own API refused every attack from another website. No path to real AWS was found.

## 2. Scope

- Date: 2027-01-01. Commit: `b6e525f`. The newer `167c0f5` only removes a README line.
- Server, web app, shared package, scripts, `compose.yaml`, CI, dependencies and Git history.
- Done on one Mac (macOS 13, arm64, Colima, Node.js 24.18.0, Floci 2.8.0, Chrome 159). Windows and
  Linux were covered only by the automated checks in GitHub Actions.
- No source code was changed during the audit.
- This was a self-audit by the author of most of the code. An independent review is still advised.

## 3. Architecture and trust boundaries

```
website ──X── AWSome server 127.0.0.1:3000 ── guarded agent ──> Floci 127.0.0.1:4566 ──> Docker socket
   │                                                                ▲                         │
   └──────────────── F-01: nothing stops this ──────────────────────┘ <── workload containers ┘
```

Listeners: AWSome 3000, the development page `[::1]:5173`, and Floci 4566, 7001-7099 and 8080-8089, all
on loopback. There are no WebSocket routes in production. Subprocesses: `git`, `npm`, `docker` and
Node.js itself, for updates, with fixed arguments.

## 4. Threat model

Attackers considered: a website the user visits, a dishonest emulator, hostile names and files, code in
emulated workloads, and a compromised dependency. Programs already running as the user are out of scope.

## 5. Tests executed

| Check                                                       | Result                                                                                                                                                    |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`, `npm run test:smoke`, `npm run doctor` | Passed                                                                                                                                                    |
| `npm test`                                                  | 173 passed, 5 skipped (no PowerShell on this Mac)                                                                                                         |
| `npm run lint`                                              | Code clean. Prettier fails only on an untracked local file                                                                                                |
| `npm run test:integration`, `npm run test:e2e`              | Not rerun in the audit. Passed in GitHub's disposable machine at `f868a9c`. Runs of later commits were pending or failed on one IAM test, since corrected |
| `npm audit`                                                 | 0 known vulnerabilities in 344 dependencies                                                                                                               |
| `npm audit signatures`                                      | 107 packages with verified attestations. The full output was not kept                                                                                     |
| Lockfile                                                    | All from the npm registry, all with hashes. One install script: `fsevents`                                                                                |
| Secret patterns in all Git history and the built web app    | None. One test uses a fake key header                                                                                                                     |
| 9 Host headers, 5 Origins, cross-site reads, preflight      | Every foreign name and origin was refused                                                                                                                 |
| 6 path traversal addresses, oversized body, unknown fields  | No leak, all refused or answered with the app page                                                                                                        |
| Connection from the LAN address                             | Refused                                                                                                                                                   |
| 25 reads with hostile proxy, profile and endpoint variables | All went to the configured endpoint only. No session token was sent                                                                                       |
| Redirects from the emulator                                 | Not followed                                                                                                                                              |
| 14 endpoint spellings, with and without `--allow-endpoint`  | AWS, public, IPv4 metadata and `0.0.0.0` refused. See F-05                                                                                                |
| Requests from a foreign web page to a throwaway Floci       | **Succeeded.** See F-01                                                                                                                                   |
| Code links that name another host                           | **Followed** to an IP address. See F-02                                                                                                                   |
| Harmless function in a container                            | Only test credentials, no Docker socket, no host folders, 128 MB memory limit, timeout enforced                                                           |

The attack scripts are not part of the repository. The fixes should bring their own regression tests.

## 6. Confirmed findings

### F-01 High: a website can control the emulator directly

- **Where:** `compose.yaml` published Floci's port on `127.0.0.1`, and Floci accepts requests that a
  website sends through the browser. Its own console was a second way in.
- **Evidence:** reproduced in Chrome against a throwaway Floci without Docker access. The steps are left out
  here, because other Floci users may not be protected. Floci's maintainers were told privately on
  2027-01-01.
- **Impact:** loss and disclosure of emulated data, and probably attacker code in containers. That last step
  was not tested.
- **Limits:** the test page was itself served from loopback. Recent browsers may ask before a public site
  reaches the local network; that was not tested.
- **Fix:** refuse requests from foreign origins and names in front of Floci, and turn its console off.
- **Regression test:** see section 15.

### F-02 Medium: the code link can lead to another local program

- **Where:** `apps/server/src/services/lambda/operations.ts:64-67`.
- **Evidence:** a fake emulator answered with the link `http://x//127.0.0.1:4702/x`. AWSome fetched it and
  returned the other program's text to the browser. `http://x/\127.0.0.1:4702/x` worked too. A path that
  begins with two slashes is read as a new host, and the address check runs only for host names, not for
  IP addresses. A link to `example.com` was refused.
- **Precondition:** an emulator that is dishonest or has been taken over.
- **Impact:** one GET request to any IP address, the metadata address included, with the answer shown in
  the browser. This breaks the endpoint restriction.
- **Fix:** set path and query on a copy of the trusted URL, and make the agent check IP addresses too, so
  that no later mistake can repeat this.
- **Regression test:** both links above must reach only the trusted endpoint.

### F-03 Low: a function's code is read without a size limit

- **Where:** `apps/server/src/services/lambda/operations.ts:73` trusts the stated size.
- **Evidence:** an answer of 30 MB without a stated size was read whole and passed on. The limit is 10 MB.
- **Fix:** count the bytes while reading, as `floci.ts` does. **Test:** the same answer must be refused.

### F-04 Low: hidden CloudFormation values appear in the CLI preview

- **Where:** `packages/shared/src/cli.ts:21` hides only the RDS password.
- **Evidence:** a parameter value appeared in the generated command. The command does not know which
  parameters the template marks `NoEcho`, although the form itself hides them.
- **Impact:** a secret on the screen or the clipboard. **Fix:** hide the values of `NoEcho` parameters.

### F-05 Low: the IPv6 metadata address can be allowed by name

- **Where:** `apps/server/src/endpoint.ts:32`. `fd00:ec2::254`, the IPv6 address of the EC2 metadata
  service, lies in the allowed private range.
- **Precondition:** the user names it with `--allow-endpoint`, or an allowed name resolves to it.
- **Fix:** refuse it explicitly. The README already promises that the metadata address is refused.

### F-06 Low: updates and build tools are trusted by name

- **Where:** `apps/server/src/update.ts`, `compose.yaml`, `.github/workflows/ci.yml`.
- **Evidence:** updates pull `main` over HTTPS without checking a signature. The Floci image and the
  GitHub Actions are named by version, not by hash. GitHub's secret scanning, push protection and
  Dependabot security updates are off.
- **Mitigation in place:** the CI token can only read, hashes protect npm packages, an update needs a
  click, and a failed build is undone.
- **Fix:** pin the image and actions by hash, turn the GitHub features on, and sign releases later.

### F-07 Info: changes and refusals are not logged

Destructive operations and refused requests leave no trace. No log files, telemetry or support bundles
exist, so nothing leaks through them either. Consider one line per write, without its input.

## 7. Not tested

- Escaping from a container, and isolation between two functions. This needs a disposable machine.
- Whether Floci accepts host folders in container definitions.
- Known vulnerabilities in container images: no scanner is installed.
- Attack tests on Windows and Linux, including Windows paths, and Docker Desktop.
- Load and denial of service, and two people changing the same resource at once.
- Real enforcement of IAM policies. Floci allows everything by default.
- Updating a running installation from start to finish. Its steps have unit tests only.

## 8. AWS isolation

Enforced by the application, not by the network. AWS domains are refused by name, addresses are checked
at connection time, redirects and proxies are ignored, `~/.aws` is never read, and a real-looking key
causes a warning. In the test, all connections of the 25 reads went to the endpoint. F-02 is the one gap
found: it can reach an IP address, but it sends no credentials.

Not covered: Floci itself and the workloads have normal internet access.

## 9. Local API and browser

Loopback only. Host and Origin checks, a strict content policy, no CORS headers, no cookies, and input
checked on the server with unknown fields refused. The browser receives no credentials, except a new
emulated access key, once, when the user creates it. Deletions list their steps and ask for the name;
the list is made when the dialog opens, and is not checked again at the moment of deletion.

## 10. Docker and workloads

- **R-01:** Floci has the Docker socket, which is full control of the Docker engine. It also runs a
  privileged helper container for volumes. Functions run as root, without a process limit, and can reach
  Floci on port 4566, so their code can use everything Floci offers. The README states the socket risk,
  but not that emulated code can reach Floci. Run only code you trust.
- **Correction after the audit:** the first version said that Docker on the tested Mac shares no folders.
  That was wrong. Colima shares the home folder, writable, so control of Docker means access to it. Docker
  Engine on Linux has no barrier at all.
- **R-02:** AWSome has no login. Other users of the same computer can reach both it and Floci. This is not
  stated in the README.

## 11. Filesystem and endpoints

The server writes no files from requests and extracts no archives; .zip files are opened in the browser.
Uploads and downloads are streamed, limited and always sent as attachments. Endpoint findings: F-02, F-05.

## 12. Dependencies

See section 5. CI runs pull requests with a read-only token and uses no secrets.

## 13. Remediation roadmap

1. F-01 and F-02, with regression tests. These block the release.
2. F-03, F-04 and F-05, all small.
3. F-06: GitHub settings and hashes. State R-01 and R-02 fully in the README.
4. F-07, and the untested areas on a disposable machine.

## 14. Release recommendation

**BLOCKED** until F-01 and F-02 are fixed and retested. After that the expected decision is
**CONDITIONAL**, because section 7 and the two accepted risks need the owner's consent.

## 15. Fixes after the audit

| ID   | Fix                                                                                                                             | Evidence                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| F-01 | A guard in front of port 4566, Floci's console off ([ADR 0004](decisions/0004-emulator-guard.md))                               | Both browser attacks repeated: refused, no user created. `scripts/guard.test.ts`, `scripts/guard.integration.test.ts` |
| F-02 | The link's path is set on the trusted address, and the agent also checks IP addresses                                           | `app.test.ts` and `endpoint.test.ts`, with the links from the audit                                                   |
| F-03 | Bytes are counted while reading                                                                                                 | `app.test.ts`, 11 MB without a stated size                                                                            |
| F-04 | `NoEcho` values show as `<hidden>`                                                                                              | `cli.test.ts` and `e2e/platform.spec.ts`                                                                              |
| F-05 | `fd00:ec2::/32` is refused                                                                                                      | `endpoint.test.ts`                                                                                                    |
| F-06 | Images and actions pinned by hash. Secret scanning, push protection and Dependabot security updates on. Releases are not signed | GitHub's settings read back                                                                                           |
| F-07 | The guard logs what it refuses. Changes are still not logged                                                                    | `docker compose logs guard`                                                                                           |

**New decision: CONDITIONAL.** The release blockers are fixed. The untested areas of section 7, unsigned
releases and the risks R-01 and R-02, now stated in the README, need the owner's consent.

**Floci's own advisories**, checked after the audit: 38 are published. By their version ranges, all were
fixed in 2.8.0 or earlier. None describes F-01.
