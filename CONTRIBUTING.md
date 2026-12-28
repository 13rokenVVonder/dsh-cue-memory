# Contributing

Thanks for taking a look at `dsh-cue-memory`.

## Ground rules

- This is a **community** project, not an official DeepSeek project.
- By submitting a pull request or patch, you agree that your contribution is licensed under the repository's **MITNC (MIT + NoClaude)** license.
- Keep the plugin dependency-free: Node built-ins only, no npm runtime dependencies. Optional integrations should be behind an explicit flag and must not run by default.
- Memory is sensitive. Do not add code that sends memory content to an external service by default. Do not add telemetry.
- Do not weaken the deletion/audit/ACL behavior without a test that documents the change.

## Development

```bash
node --test
node examples/demo.js
node src/cli.js --dir ./memory-data write --text "..." --type episode
node src/cli.js --dir ./memory-data search "上次那个 bug"
```

## Pull request checklist

- [ ] `node --test` passes (currently 11 tests)
- [ ] `node examples/demo.js` runs
- [ ] New tool behavior has a test; new failure mode has a readable error
- [ ] No secrets, personal data, local paths, or machine-specific output committed
- [ ] README / docs/DESIGN.md updated if behavior changes
- [ ] License and "not official DeepSeek" disclaimer remain intact

## Good next contributions

- live validation of `autoCapture` against a running DSH 0.3.x profile
- a more realistic cue-retrieval eval set (temporal order, source attribution, contradictions, "should forget")
- optional embedding/rerank behind a flag (no default network calls)
- SQLite backend / multi-process locking
- DSH settings panel

Please open an issue before a large refactor so we can agree on scope.
