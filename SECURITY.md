# Security policy

AWSome is in early development. Only the latest version receives fixes.

**Report a vulnerability privately** with
[GitHub's private reporting form](https://github.com/SynthelSoftware/AWSome/security/advisories/new).
Please do not open a public issue, and keep the report
confidential until a fix is published.

Helpful details: the version or commit, your system, the steps to repeat the problem, what an attacker
gains, and whether it is already public. Reports are handled on a best-effort basis. You will hear
whether yours was accepted, and when it is fixed.

Most useful to us: ways for a website to reach the local server, for AWSome to contact real AWS or
an endpoint the user did not allow, or for credentials to leave the server. The design is described
in [the security decision record](docs/decisions/0002-local-security-model.md).

`compose.yaml` gives the Floci container access to your Docker engine. This is a documented
trade-off, not a vulnerability. Websites are kept away from the emulator by
[a guard](docs/decisions/0004-emulator-guard.md); a way around it is a vulnerability.

The latest self-audit, with what was and was not tested, is in
[the security audit report](docs/SECURITY_AUDIT_REPORT.md).
