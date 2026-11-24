# Contributing

## Working rules

1. Keep product boundaries intact. Do not copy an independent product or database implementation into this repository.
2. Work in focused branches for feature work; use descriptive commit messages.
3. Update relevant contracts and documentation with interface changes.
4. Add tests for executable behavior and security-sensitive paths.
5. Never commit secrets, production data, credentials or private keys.
6. Mark service registry entries as available only after the destination has been verified.
7. Do not deploy, change DNS, provision paid resources or modify existing production services without explicit approval.

## Definition of done

A change is ready for review when:
- its purpose and affected product boundaries are clear;
- implementation and tests are included where applicable;
- configuration examples contain placeholders only;
- docs and contracts are current;
- failure behavior and security implications are considered;
- the commit is pushed and its SHA is recorded.

## Commit messages

Use concise imperative messages, optionally scoped (for example, `feat(services): add registry validation` or `docs(auth): specify account-linking contract`).
