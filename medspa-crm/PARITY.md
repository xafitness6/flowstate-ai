# Feature comparison with all-in-one CRMs (GoHighLevel style)

Original code and design. No GoHighLevel code, assets or branding is used.
"Works" means usable today in this app. "Needs provider" means the screens and rules exist but nothing leaves the system until an outside account is connected.

| Area | Status | Notes |
|---|---|---|
| Multi-location (sub-accounts) with roles | Works | Owner, manager, front desk, provider |
| Pipelines / opportunities | Works | Drag and drop, stage menu |
| Calendars and booking | Works | Provider calendar, drag to move, no double booking |
| Public online booking | Works | `/book`, with cancellation policy acceptance |
| Client self-service confirm, move, cancel | Works | Signed link per visit |
| Shifts, time off, rooms, clean-up time | Works | `/setup` |
| Waitlist | Works | Front desk sees the first opening and books it. No automatic offer to the client |
| Import from another system | Works | CSV for clients, appointments, packages |
| Sync with a system they keep | Partly | `/api/connector` takes records and checks them. Each vendor still needs its own fetcher |
| Contacts, tags, notes, segments | Works | Includes consent tracking |
| Conversations inbox | Needs your keys | Twilio send and receive are built, with STOP handling and an allow list. Without keys, replies queue |
| Workflow automations | Partly | Six fixed triggers including a day-before reminder, editable text, on/off. No visual builder, delays or branching |
| Email and SMS campaigns | Needs provider | Audiences, consent filtering and saved drafts work; sending does not. No email editor |
| Voice AI | Needs provider | Webhooks and tools for Vapi, Retell or plain HTTP; you bring the agent |
| Reputation / reviews | Partly | Ratings and saved replies on demo reviews. No Google or Yelp sync |
| Reporting | Works | Location revenue, commissions, lead sources, CSV |
| Inventory and provider licences | Works | Not part of typical all-in-one CRMs |
| Payments and invoicing | Partly | Stripe test-mode deposit at online booking. In-spa checkout records the method only. No invoices |
| Memberships | Partly | Shown and reported; no recurring billing |
| Funnels, website builder, forms and surveys | Not built | |
| Courses, communities, social planner, mobile app | Not built | The web app has a phone layout |
