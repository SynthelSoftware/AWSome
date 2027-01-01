# 2. Local security model

**Context.** A server on localhost can be reached by any website the user visits, and a wrong
endpoint could send requests to real AWS.

**Decision.**

- Listen on `127.0.0.1` only. Accept only loopback Host headers, which stops DNS rebinding.
- Writes need an Origin that matches Host. API calls marked cross-site are refused.
- Trust loopback endpoints by default. Others need `--allow-endpoint` and must resolve to a private
  or loopback address. AWS domains are always refused.
- Check the address when each connection opens, and never follow redirects.
- Never read `~/.aws`. The SDK's own config file lookup is pointed at the null device.
- Never retry automatically, because a repeated write could act twice.

**Alternatives.** Checking only the hostname misses DNS changes. CSRF tokens add state without
protecting more than the Origin check does in current browsers.

**Consequences.** Emulators on public addresses cannot be used. Running in a container will need a
deliberate way to listen on other interfaces. Scripts calling the API must send an Origin header.
