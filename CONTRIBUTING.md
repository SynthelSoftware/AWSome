# Contributing

Read [AGENTS.md](AGENTS.md) for the rules, architecture and commands. They apply to everyone.

1. Open an issue before large changes, so we can agree on the approach.
2. Follow the quick start in the [README](README.md). If something fails, run `npm run doctor`.
3. Write tests alongside the change.
4. Before opening a pull request, run `npm run typecheck`, `npm run lint`, `npm test`,
   `npm run test:integration` (needs Floci), `npm run build`, `npm run test:smoke` and
   `npm run test:e2e` (needs Floci and Google Chrome).
5. Use [Conventional Commits](https://www.conventionalcommits.org).

Mark an operation as supported only when an integration test proves it. Never include AWS logos,
icons, console code, console screenshots or copied documentation.

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

Contributions are licensed under [Apache-2.0](LICENSE).
