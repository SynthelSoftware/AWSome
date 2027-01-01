# 5. One package, started with one command

## Decision

Users install one npm package, `@synthelsoftware/awsome`. Its `awsome` command starts the emulator with Docker
Compose, starts the console and opens the browser. `awsome stop` stops the emulator and keeps its data.

- `npm run package` bundles the server and the web app into plain JavaScript without dependencies. npm,
  pnpm, Yarn and Bun can all install it, and nothing runs or compiles during installation.
- The Homebrew formula installs the same file, so there is only one thing to build and test.
- The Compose file and the guard are copied to `~/.awsome`, because Docker engines in a virtual machine
  often share only the home folder.
- The Compose project is named `awsome`, as in a source checkout, so both use the same data.
- An emulator that AWSome did not start is used as it is. With another `--endpoint`, Docker is not needed.
- The update button runs the package manager that installed AWSome. Where that is not possible, as with
  `npx`, it shows the command instead.

## Consequences

Docker is still required, and the command explains how to get it when it is missing. The package contains
the license texts of everything that is bundled.
