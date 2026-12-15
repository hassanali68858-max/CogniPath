# One account, one profile, one token

How a student signs up once, and how every agent finds out who they are.

## The flow

```
sign up  ->  log in  ->  onboarding (5 short steps)  ->  shared profile saved once
                                                          |
   every agent reads it  <-  GET /shared/profiles/{user_id}
   filters, scores, sends a ProposalBatch to the Planner  ->  the student accepts or rejects
```

## The pieces

| Piece | Where | What it does |
|---|---|---|
| Login | `frontend/auth.ts` (Auth.js) | Cookie session. The session holds the student's id. Passwords are checked by the backend. |
| Accounts | `backend/accounts.py` | `POST /accounts` (sign up), `POST /accounts/login`. Table `shared.accounts`. Passwords use scrypt. |
| Shared profile | `shared/contracts/student_profile.py`, `backend/accounts.py` | `GET/PUT /shared/profiles/{user_id}`. Table `shared.student_profiles`. |
| Gateway | `frontend/app/api/[...path]/route.ts`, `frontend/lib/gateway.ts` | The browser only calls `/api/...`. The gateway checks the login, blocks other students' data, adds `X-Service-Token` and `X-User-Id`, and forwards to the backend. |
| Token check | `backend/security.py` | If `SERVICE_TOKEN` is set, every request needs `X-Service-Token` (except `/health`, `/docs`). |
| Page protection | `frontend/proxy.ts` | Logged out -> `/login`. Not onboarded -> `/onboarding`. |

The user id is made at sign-up (`u_` + 12 hex characters). `student001` stays the demo id.

## Settings

| Where | Name | Notes |
|---|---|---|
| `frontend/.env.local` | `AUTH_SECRET` | Signs sessions. `openssl rand -base64 32` |
| `frontend/.env.local` | `SERVICE_TOKEN` | Same value as the backend's. Empty = no check (local demo). |
| `frontend/.env.local` | `BACKEND_URL` | Default `http://127.0.0.1:8000` |
| `frontend/.env.local` | `NEXT_PUBLIC_DEMO_LOGIN=true` | Adds "Continue as the demo student" to the login page. Set before `npm run dev` / `npm run build`. |
| backend environment | `SERVICE_TOKEN` | Same value as the frontend's. |

## What the profile holds

| Field | Used by (suggested, agent owners please confirm) |
|---|---|
| `languages`, `city`, `country`, `max_travel_km`, `max_event_price_eur`, `interests` | Event Agent: eligibility (language, distance, price) and social scores |
| `studies.degree_level`, `programme`, `university`, `expected_graduation`, `current_courses` | Tutor Agent: no bachelor courses for a master's student; study scores |
| `career.target_roles`, `countries`, `skills` | Career Agent: eligibility (country) and career scores |
| `availability.*` | Planner: copied into the Planner's own profile on every save, so the student types it once |
| `consents.*` | Every agent: do not use email or calendar data without consent |

Need another field? Open a small contracts PR (see `shared/contracts/README.md`) and tell the frontend owner so the onboarding form can ask for it.

## Rules for every agent

1. **Eligibility first.** Drop what the student cannot use: wrong degree level, a language they do not speak, no consent. Keep a short reason for why something was dropped, so it can be shown to the student.
2. **Then preferences.** Score study, career and social on the shared 0 / 0.3 / 0.6 / 0.9 scale. The reason names the profile field it matched.

## Known gaps (not done yet)

- Routes that use a plan id, not a user id (`/planner/plans/{plan_id}/...`, `/planner/runs/{run_id}`) cannot be checked by the gateway. The Planner should compare `X-User-Id` with the plan's `user_id`.
- No email check, password reset or rate limit on sign-up and login.
- The Tutor Agent reads the shared profile, but a signed-up student still enters their programme and completed courses in the Tutor card's study setup, because Sisu's student data needs JYU integration access.
- No agent reads the shared profile yet.
