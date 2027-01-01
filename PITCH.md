# SponsorLock · founder recording guide

[Open the app](https://sponsorlock.vercel.app/). Use a disposable event. Hide the address bar, private review links and tool arguments. Record a real chat, shorten waiting time and keep the total under five minutes. No customer traction or independently verified evidence is claimed.

### 0:00–0:40 · Camera

I'm Vishal Kumar Ojha, founder of SponsorLock. I study Computer Science with a specialization in Health Informatics at VIT Bhopal. Leading the Notion Community at VIT Bhopal and coordinating Health Hack taught me that selling a sponsorship and delivering it involve different people. The person negotiating a deal may never stand backstage or schedule a post. I wanted a way for both teams to see exactly what they promised.

### 0:40–1:10 · Show the source and test results

My favorite engineering problem on this project was protecting an exclusive booking when two people try to confirm it at once. I wrote a test that sends both requests against the same event revision. One succeeds. The other gets a conflict and can review the newer version. I also tested all four exclusive placements against capitalization, repeated spaces and separators.

Show the race assertion and final loop in test.mjs and the terminal output of npm test. Use these reproducible results in place of any achievement metrics lacking primary evidence.

### 1:10–2:05 · Show inventory and a sponsor record

Imagine a sponsor asking for proof of a stage placement after a conference. The terms are in a PDF, the owner is in a spreadsheet and the photograph is in someone's messages. My first customers would be independent conference organizers and small event agencies. They can already ask Claude to read an agreement. SponsorLock gives everyone a shared record of the commitment. It checks whether that slot is available, lets an organizer approve the terms and provides a separate evidence page for the sponsor. The reason to pay is avoiding a conflicting promise and the work of piecing together a sponsor report.

### 2:05–4:05 · Live demonstration

Type these prompts into the same Claude chat. Approve only the requested SponsorLock tools. If Claude supplies a private request ID, keep it out of the recording.

1. “Use SponsorLock to create a fresh Vertex Summit 2027 event. Generate a private random UUID v4 for request_id and reuse it for retries. Add Nexus Cloud as Title sponsor with Opening stage sponsorship with recording (placement_id opening_stage), two separate LinkedIn posts owned by Vishal and a newsletter. Return the full clickable review link. Leave it in draft.”
2. Open the result. Say “Claude has created four proposed items. I'll change the stage owner and deadline, then confirm the sponsor. Only confirmation reserves inventory.” Set the owner to Stage Operations and a future date, confirm and show Inventory.
3. “Reuse the same workspace and exact event name. Add Orbit Systems as Gold sponsor requesting Opening stage sponsor + highlights (placement_id opening_stage) and a separate workshop. Identify any collision, show available alternatives and return its review link.”
4. Say “Nexus already holds this slot. I'll select Closing stage for Orbit, then attach a sample link. The link shows evidence has been submitted. Nobody has verified its contents.” Change both Benefit and Placement to Closing stage. Use https://example.org/ as a placeholder. Confirm, reopen, create a read-only link, preview it and refresh.
5. “Use check_availability and get_sponsor_status in this same workspace. Report confirmed slots, proposed items and submitted evidence. Omit private links and codes.”

Expect two confirmed sponsors, six confirmed items, one evidence link, and no drafts. Check the actual result before narrating it.

### 4:05–4:50 · Economics

I'd test ₹999 per event. Customers use their own Claude account so we pay zero for AI inference. For a commercial launch I'd budget $25 a month in base hosting, or $3 per event at a hundred annual passes, before acquisition, support, processing fees, taxes and overages. I'd start with campus networks, conferences and agency referrals. Ten qualified demos a week for fifty weeks, with one in five buying, would bring a hundred organizers and about one lakh rupees in year one. In year three, fifty agencies buying a pass every month would produce about six lakh rupees. Those are targets to validate.

## Evidence and assumptions

- [SponsorPact](https://www.sponsorpact.com/) lists a $149 one-time event pass covering ten sponsors. This shows an adjacent offer. Indian demand remains untested. Test ₹999 with paid pilots. At a hypothetical ₹250 per staff hour the break-even time saving is 999 / 250 = 3.996 hours. Measure actual preparation time and repeat purchase before claiming value.
- [Vercel Pro](https://vercel.com/pricing) $20/month for one paid seat plus [Cloudflare Workers Paid](https://developers.cloudflare.com/workers/platform/pricing/) $5/month is a planning scenario. Hobby is for noncommercial use. No paid plan is needed to try this demonstration. $25 × 12 / 100 = $3 allocated base infrastructure per annual customer at one event each. Excludes labor, acquisition, taxes, payment fees and overages.
- Year one assumes two qualified demos per selling day, five days a week for fifty weeks. At 10%, 20% and 25% conversion, 500 demos produce 50, 100 and 125 initial customers. Base gross revenue is 100 × ₹999 = ₹99,900. Measure actual acquisition cost as channel spend plus sales labor divided by first-time paying customers.
- Year three assumes 50 active recurring agencies, 12 paid events per agency, no discounts. 600 × ₹999 = ₹599,400 annual gross revenue. At six events per agency it falls to ₹299,700. Neither scenario is a forecast or profit estimate.
