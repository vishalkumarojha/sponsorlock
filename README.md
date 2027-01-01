# SponsorLock

A sponsorship operations dashboard for event organizers. Create a draft in Claude, review the terms, resolve exclusive placement conflicts and share live fulfillment evidence with a sponsor.

## Quick start

Open the deployed app. Each browser starts with an isolated illustrative BuildCon event. All sponsorships are fictional and sample proof links are placeholders. Click New event for a clean event. Save your private edit link separately. Anyone with that link can edit the event. Never share it in a recording or public submission.

1. Select Connect Claude and copy the remote MCP URL ending in /connector.
2. In Claude Settings → Connectors, add a custom connector named SponsorLock using that address. Enable the connector in a new conversation.
3. Try “Use SponsorLock to create an event called Summit 2027. Add Nexus Cloud as Title sponsor with Opening stage and two LinkedIn posts. Give me the full review link.”
4. Open the private review link, edit an owner and confirm. In the same chat ask “Reuse that exact workspace code. Add Orbit Systems with Opening stage. Report conflicts and return the review link.”
5. Change Orbit to Closing stage. Add an HTTPS evidence URL, confirm and reopen to create a revocable read-only link. Opening stage, Closing stage, Keynote and Premium booth each have one slot. Other items are free text.
6. Press / for the event console. Use inventory, tasks, log, find NAME, add or claude. The active dashboard checks for changes every 15 seconds and on focus. Open editors preserve unsaved changes. Refresh after stale revision warnings.

## Architecture

The Vercel build generates public/index.html from worker/index.js. api/gateway.js forwards only event and stateless MCP calls to the existing Cloudflare Worker and its D1 store and returns review links on the Vercel origin. A Git push updates the Vercel frontend and gateway. Worker backend changes need a separate deployment with the DB binding and drizzle/0000_events.sql migration. No AI provider SDK or model credential is required.

Use Node 24, npm test and npm run build. The tests exercise the worker with a local SQLite adapter. In Connect Claude, Run isolated demo test checks the hosted MCP protocol and API against a fresh synthetic event. This does not sign in to Claude or prove client authorization.

Demo constraints: bearer edit links, public creation, no identity verification or billing. Use synthetic data. A proof URL records submission, not independent verification of its content. Plan authentication, quotas, retention and monitoring before commercial use.
