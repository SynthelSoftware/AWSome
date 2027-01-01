# Security policy

AWSome is in early development. Only the latest version receives fixes.

**Report a vulnerability privately** with
[GitHub's private reporting form](https://github.com/SynthelSoftware/awsome/security/advisories/new).
Please do not open a public issue.

Most useful to us: ways for a website to reach the local server, for AWSome to contact real AWS or
an endpoint the user did not allow, or for credentials to leave the server. The design is described
in [the security decision record](docs/decisions/0002-local-security-model.md).

`compose.yaml` gives the Floci container access to your Docker engine. This is a documented
trade-off, not a vulnerability.
