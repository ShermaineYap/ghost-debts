---
inclusion: always
---

# Tech

- **Framework**: Next.js (App Router) + TypeScript, strict mode. Deployed on Vercel.
- **Styling**: Tailwind CSS. Mobile-first; design for a 390 px wide phone screen first.
- **Vision model**: Google Gemini (`@google/genai`, a Flash model) called only from a server route (`app/api/read-page/route.ts`). The key is `GEMINI_API_KEY` in `.env.local` and in Vercel env vars. Never expose it to the client; never commit it.
- **Structured output**: ask the model for JSON matching a schema; validate the response with **zod** before using it. If validation fails, show a friendly error and let the user retry.
- **Storage**: browser `localStorage` only, wrapped in try/catch, behind one small storage module. No database.
- **Money**: store amounts as integer **sen** (RM 12.50 = 1250). Never use floating point for money.
- **Testing**: Vitest for unit tests; **fast-check** for property-based tests of the ledger maths and amount parsing.
- **Limits**: images resized on the client to max 1600 px long side before upload; reject files over 5 MB; simple per-device daily limit on live reads (demo mode is unlimited).
- **Accessibility**: tap targets at least 44 px, sufficient contrast in the dark theme, all images have alt text.
- Keep dependencies few. Prefer small pure functions in `lib/` that are easy to test.
