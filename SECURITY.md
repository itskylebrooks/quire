# Security

## Reporting a problem

Please report security problems privately, not in a public issue or pull request:

- on GitHub: the repository's **Security** tab, then **Report a vulnerability**
  ([open a report](https://github.com/itskylebrooks/quire/security/advisories/new));
- or by email to abuse@quire.blog, the address in
  [quire.blog/.well-known/security.txt](https://quire.blog/.well-known/security.txt).

Say what you found, how to reproduce it and what it lets someone do. Quire is one
person's project: reports are read by the person who runs it and answered as soon as possible.
There is no bounty, but a fix is credited to you if you'd like.

Please don't test against other people's accounts or data on quire.blog: `pnpm bootstrap` gives
you a full local copy with sample accounts to try things on.

## What's covered

The code in this repository and the service at quire.blog. Only the latest version on `main` is
supported; that is what quire.blog runs.
