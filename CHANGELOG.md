# Changelog

All notable changes to NoteRoom are documented in this file.

## [v1.1] - 2026-11-27

### Added
- **Three-tier role system (`owner`, `admin`, `member`):**
  - Safe migration promoting the existing admin account to `owner`.
  - Owner-only role management on `/admin` to promote members to admin or demote admins to member by email via `owner_set_user_role()` (self-role-change blocked at database level).
  - Creator-scoped minimal authority for admins: admins can create courses (auto-joining themselves), view the read-only join code and rename courses they created, delete posts/comments, and view/handle reports **only** in courses they created — without seeing anonymous authors, member emails, or feedback, and without deleting courses, resetting codes, or removing members.
- **Change requests & Owner approvals (`/admin/requests`):**
  - Admins can submit requests to delete a course they created or reset its join code via `public.change_requests`.
  - Owner-only review page (`/admin/requests`, 404 for admins and members) with pending count badge, Approve (requiring typed course name for deletions, cleaning up Storage files and reports), and Reject.
  - Requesting admins receive bell notifications when their request is approved or rejected.
- **Professor name on courses:**
  - Required when creating a new course, editable in rename dialogs, and displayed under the course name on My rooms (`/`) and inside each room (`/rooms/[id]`).
- **Upgraded My rooms (`/`):**
  - Role-specific three-dots menu (`⋮`) on every room card (Leave, Show join code, Rename, Reset code, Delete course with typed confirmation, Request code reset, Request deletion).
  - Compact `+` icon button next to **Join with code** for admins and the owner to create courses directly from My rooms.
  - Per-user room ordering (`memberships.sort_order`) with desktop drag-and-drop handle and mobile **Move up / Move down** actions.
- **Like & Dislike controls:**
  - Replaced upvote/downvote arrows and terminology with thumbs-up / thumbs-down Like & Dislike across posts, comments, and **Your activity**.
- **"How to use NoteRoom" walkthrough (`/how-to-use`):**
  - Swipeable, skippable one-time walkthrough shown after first-login preferences (`profiles.walkthrough_done`, skipped automatically for existing users), with extra Admin & Owner cards for staff.
  - Reopenable anytime from **Settings → How to use**.
- **Production resilience & release polish:**
  - Added bilingual `src/app/error.tsx` and resilient `src/app/global-error.tsx` error boundaries.
  - Hardened 6-digit recovery code password reset (zero reset links, email-agnostic rate limiting, neutral responses that never reveal account existence).
  - Added `NoteRoom v1.1` label at the bottom of the Settings menu, `secure` production cookies, `poweredByHeader: false`, and live database sync verification SQL (`supabase/verify_v1_1_sync.sql`).

## [v1.0] - 2026-11-27

### Added
- **Step 1:** University email (`@stu.aydin.edu.tr` + SQL allowlist) signup with 6-digit email OTP verification, login, bilingual TR/EN support, light/dark/system themes, and 5 reading fonts.
- **Step 2:** Private course rooms with 8-character join codes, rate-limited joining (`join_course`), and admin course management.
- **Step 3:** Room posts with fixed categories, optional week (1–20), private photo & PDF uploads (`course-files` bucket with signed URLs and client-side image resizing), editing, and deletion.
- **Step 4:** Flat post comments with edit/delete and database-enforced rate limits.
- **Step 5:** Private content reporting and moderation queue (`/admin/reports`).
- **Step 6:** Database-enforced optional anonymous posting and commenting (`author_id` SELECT revoked from `authenticated`).
- **Step 7:** Privacy Policy (`/privacy`), Terms of Use (`/terms`), signup consent recording, and self-service permanent account & storage deletion.
- **Polish Round 1, Phase 1 & Phase 2:** First-login onboarding (`/onboarding`), password change & 6-digit forgot-password flow, private votes & bookmarks with feed sorting, Resend feedback modal, in-app notifications bell & preferences (`/notifications`), **Your activity** (`/activity`), top-left back navigation across pages, and `smallint` RPC bugfix (`42804`).
