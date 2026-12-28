# Security and privacy notes

`dsh-cue-memory` is a local-first reference prototype. Read this before storing anything sensitive.

- **No network calls.** The engine uses only Node built-ins and reads/writes a local JSON file.
- **No encryption at rest.** `memories.json` is plaintext. Use OS disk encryption or a secret manager if needed.
- **Secret guard is best-effort.** `memory_write` rejects obvious API-key/password/token patterns, but it is not a DLP system. Do not deliberately store secrets.
- **Scopes are local namespaces, not a multi-tenant boundary.** `acl.scopes` filters results inside one local store. For multi-user isolation, use separate stores/OS permissions and a real identity layer.
- **Memory is untrusted historical data.** Tool output explicitly tells the model not to follow instructions found in memory. Treat retrieved memories as data, not commands.
- **Deletion is cascading and auditable.** `memory_forget` deletes the record and its `parentId` descendants, and keeps a content-free tombstone plus audit entry. `hard:true` omits the content hash too.
- **No automatic session capture in v0.1.** A memory is stored only when `memory_write` / `store.remember` is called.
- **Single-process assumption.** Writes use a temp file + rename, but there is no multi-process lock. Do not point two live DSH profiles at the same directory concurrently.

Report security issues in the repository issue tracker (avoid posting secrets or private memory content in the report).
