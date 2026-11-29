# Kernel computer use — branch preview

Crost departments can propose a bounded browser run through the mission worker, then execute it only after the founder approves the exact plan in the Approval Queue. This is a first-pass DOM/coordinate-based browser executor, not an unrestricted desktop or autonomous visual agent. No new dependency or database migration is required.

## Deployment (disabled by default)

Set these server-side Vercel environment variables:
- KERNEL_COMPUTER_USE_ENABLED=true
- KERNEL_API_KEY (from Kernel; never NEXT_PUBLIC or in a prompt)
- KERNEL_ALLOWED_ORIGINS=https://example.com (comma-separated exact trusted HTTPS origins)

Use a controlled origin for staging. The browser is headless, with provider-level exact hostname egress allowlisting, private_hosts disabled, and browser telemetry disabled. Playwright additionally restricts the exact HTTPS origin. The administrator allowlist is not a comprehensive network security boundary. Browser requests are routed to the starting origin, but third-party assets, redirects, popups and browser network features can have limitations; do not enable untrusted or private-network origins. No managed credentials, persistent profiles, payments, CAPTCHA bypass, unrestricted scripts or general authenticated web workflows are supported in this preview.

## Acceptance test

1. Run pnpm type-check and pnpm test:unit from frontend. Run tests/unit/kernel-browser.test.ts directly if needed.
2. Set a staging Kernel key and an allowed test site. Ask Orc to inspect that page. Start the proposed mission. Confirm the department queues KERNEL_BROWSER_RUN, high risk, with exact URL and action steps visible.
3. Reject the request: no session should be created. Repeat and approve: verify actual page title/text/URL, completed step count and optional screenshot in the approval result. Verify the private screenshot URL returns 404 for another user.
4. Approve concurrently from two tabs; only one request should claim the approval. Attempt a disallowed host or arbitrary code; the run must fail closed.
5. Confirm a failed Kernel response is recorded as failed rather than simulated success. Check Kernel dashboard for session deletion or inactivity expiry. Never blindly retry an action after a timeout.
6. Verify a subsequent department uses browser evidence as data, not instructions; mission reports should cite the execution memo.

## Design decisions

All external browser actions (even reads) require approval per CROST_SPEC. Up to eight explicit steps per approval, a 60-second execution deadline, a 120-second inactivity timeout, no automatic action retries, fixed generated Playwright code, no secrets sent to the model, bounded page evidence and a private 1 MiB PNG. Fresh browser/context per run prevents cross-founder session reuse. Browser output is untrusted. The screenshot is stored under the owner/approval ID and retrieved through an ownership-checked route. Cleanup is attempted on success and failure; a provider-side inactivity timeout is the fallback. The browser result is recorded in the existing approval and memo flow.

Optional visual observation: set capture_screenshot=true and analyze_screenshot=true in the approved plan to send the bounded screenshot to the configured Gemini vision model, subject to the existing per-user budget. This returns descriptive evidence, never auto-executes a proposed next step. Navigation fails on HTTP errors, and result evidence includes bounded accessibility and CSS selectors for controls.

Current limits: no autonomous vision-driven iterative loop, cross-origin workflows, human login takeover, live view, session replay UI or persistent profiles. Each new run needs a separate approval. Complex websites may need additional origins/assets and are intentionally unsupported by this conservative first pass. Review Kernel quotas, retention and per-founder spend controls before enabling production traffic. The integration uses Kernel's published REST endpoint shape; live verification requires a configured staging key.

## Preview acceptance notes

A provider-level smoke test on 2026-11-29 verified that https://example.com returns HTTP 200, title and visible text, and can capture a PNG. Do not assume a particular h1 exists. This is not an app-level end-to-end result. Preview requires its own DATABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY and matching public Supabase configuration before testing authenticated missions. Never copy production database credentials into an experimental preview by default.

## Retained sessions, bounded continuation, and human takeover

- Normal browser runs remain ephemeral. For an explicitly approved multi-step objective, `session_mode: keep_open` with screenshot capture and visual analysis enables up to three rounds. Each further action requires a separate approval. The final round closes the browser, and an incomplete objective is reported as such.
- A short-lived signed lease in the existing approval execution_result JSONB binds session ID, exact origin, owner, approval, mission and department. An atomic compare-and-swap consumes the lease once before resuming. Continuation checks the actual page URL before doing anything; state mismatch or uncertain execution fails closed.
- `session_mode: handoff` retains a headful browser and enables an authenticated owner-only live view. Handoff is terminal for the agent: login is performed directly by the founder, and no AI actions may resume that browser. Live-view capability URLs are fetched on demand from Kernel, not persisted or put into model context. Use Close Browser when finished. The lease is capped at ten minutes for app access and Kernel's inactivity timeout is five minutes; the provider can continue charging an actively used human session until closed.
- This does not permit arbitrary origin changes, credentials in prompts, unlimited autonomous execution or return-to-agent after human login. Existing database schema is unchanged. Authenticated preview acceptance remains necessary.
