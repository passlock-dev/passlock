<!-- 
The pnpm script build:readme replaces tokens 
in README.template.md and outputs to README.md 
-->
<div align="center">
  <a href="https://github.com/passlock-dev/passlock">
    <img src="https://passlock-assets.b-cdn.net/images/passlock-logo.svg" alt="Passlock logo" width="80" height="80">
  </a>
</div>

<div align="center">
  <picture align="center">
    <source srcset="https://passlock-assets.b-cdn.net/images/client-repo-banner.dark.svg" media="(prefers-color-scheme: dark)" />
    <img align="center" width=550 height=50 src="https://passlock-assets.b-cdn.net/images/client-repo-banner.svg" />
  </picture>
  <p align="center">
    CLI wrapper around the Passlock API
    <br />
    <a href="https://passlock.dev"><strong>Project website »</strong></a>
    <br />
    <a href="https://github.com/passlock-dev/passlock">GitHub</a>
    ·
    <a href="https://passlock.dev">Documentation</a>
    ·
    <a href="https://passlock.dev/getting-started/">Quick start</a>
    ·
    <a href="https://passlock.dev/#demo">Demo</a>   
  </p>
</div>

<br />

## Requirements

Node 22.19 or later

## Usage

Install the CLI globally:

`npm install -g @passlock/cli`

or

`pnpm add -g @passlock/cli`

### Create a cloud instance

`passlock init`

Enter your name and email, then enter the six-digit code sent to that mailbox. Type `resend` at the code prompt to request another code. The CLI prints your development tenancy ID and API key only after verification. If signup already completed, sign in to the [Console](https://console.passlock.dev) to view or regenerate your API keys. Older CLI versions that call the one-step signup endpoint must be upgraded.

### Help

`passlock --help`
