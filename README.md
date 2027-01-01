# SponsorLock

A sponsorship operations dashboard for event organizers. Create a draft in Claude, review the terms, resolve exclusive placement conflicts and share live fulfillment evidence with a sponsor.

## Quick start

Open [SponsorLock](https://sponsorlock.vercel.app/). Each browser starts with an isolated illustrative BuildCon event. All sponsorships are fictional and sample proof links are placeholders. Click New event for a clean event. Save your private edit link separately. Anyone with that link can edit the event. Never share it in a recording or public submission.

1. Select Connect Claude and copy the remote MCP URL [ending in /connector](https://sponsorlock.vercel.app/connector).
2. In Claude, open Explore → Plugins → Your plugins → Add → Add custom connector. In older layouts, use Settings → Connectors. Add a custom connector named SponsorLock using that address. Enable the connector in a new conversation.
3. Try “Use SponsorLock to create an event called Vertex Summit 2027. Generate a private random UUID v4 as request_id and reuse it on retries. Add Nexus Cloud as Title sponsor with Opening stage and two LinkedIn posts. Give me the full review link.”
4. Open the private review link, edit an owner and confirm. In the same chat ask “Reuse that exact workspace code. Add Orbit Systems with Opening stage. Report conflicts and return the review link.”
5. Change both Benefit and Placement for Orbit to Closing stage. Add an HTTPS evidence URL, confirm and reopen to create a revocable read-only link. Opening stage, Closing stage, Keynote and Premium booth each have one slot. Other items are free text.
6. Press / for the event console. Use inventory, tasks, log, find NAME, add or claude. The active dashboard checks for changes every 15 seconds and on focus. Open editors preserve unsaved changes. On stale edits, select Compare latest changes before saving again.

## Architecture

The Vercel build generates public/index.html from worker/index.js. api/gateway.js forwards only event and stateless MCP calls to the existing Cloudflare Worker and its D1 store and returns review links on the Vercel origin. A Git push updates the Vercel frontend and gateway. Worker backend changes need a separate deployment with the DB binding and drizzle/0000_events.sql migration. No AI provider SDK or model credential is required.

Use Node 24, npm test and npm run build. The tests exercise the worker with a local SQLite adapter. In Connect Claude, Run isolated demo test checks the hosted MCP protocol and API against a fresh synthetic event. This does not sign in to Claude or prove client authorization.

Demo constraints: bearer edit links, public creation, no identity verification or billing. Use synthetic data. A proof URL records submission, not independent verification of its content. Plan authentication, quotas, retention and monitoring before commercial use.

## Assessment links

- [Live application](https://sponsorlock.vercel.app/) · [MCP server](https://sponsorlock.vercel.app/connector) (POST endpoint for a remote MCP client)
- [Founder pitch, demo and cost assumptions](PITCH.md)
- [Test suite](test.mjs) · run `npm test` on Node 24. Browser script parsing only verifies syntax. For real workflows follow the manual checks below.

## Reservation and retry rules

One row represents one item. Benefit text is retained, including case and internal whitespace. New descriptions suggest a placement. The saved placement_id controls availability. Choose opening_stage, closing_stage, keynote, premium_booth or none for supporting materials. Editing saved text preserves the selection. Resolve contradictions before saving. Recaps and recordings without placement rights do not take a slot. Separate combined placements before saving. Check the displayed match before confirming. The matcher cannot interpret arbitrary synonyms or reconstruct descriptions truncated by an earlier release. Review legacy records against original agreements.

Only human confirmation reserves a slot. Moving back to draft releases it and revokes the share link. A submitted HTTPS link is not verified evidence. Confirmed items count toward obligations. Proposed items are reported separately.

For first creation without a workspace supply a **new private random UUID v4** as `request_id`. Generate it with a trusted UUID generator, keep it secret like the edit URL and reuse it only on retries of the same payload. A replay after confirmation returns the current record. Changed terms with the same key are rejected. A missing key produces a retry instruction without creating an event. Use the returned private UUID for that request. Separate keys isolate identical event names. For subsequent sponsors reuse the exact workspace code and event name.

## Manual acceptance checks

1. Start an empty event. Confirm there are no sample records. Follow PITCH.md in a new Claude chat. Use the returned link and change an owner. Reload to verify persistence.
2. Try requesting Opening  stage after another sponsor confirms Opening stage. The warning should identify the holder. Confirming should fail until a free slot is selected.
3. Open the same private event in two tabs. Edit the same sponsor differently, save the first, then save the second. Compare the latest version and explicitly choose which to keep. When search has focus, an incoming update should display Changes available until applied.
4. Open the portal separately. Confirm no internal owner or other sponsor is visible. Revoke and refresh. The integrated smoke test requires the expected HTTP 404 and revocation message.
5. At a narrow viewport inspect the sponsor editor, dates, evidence and footer. Navigate with Tab, Enter and Escape. Use / to open the console outside text fields. Check the live app separately from automated requests.

This is a demonstration with fictional data. Never publish the edit token or a private Claude transcript.
