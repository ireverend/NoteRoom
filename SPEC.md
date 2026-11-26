# NoteRoom: Version 1 Spec

Planning doc for building NoteRoom with Antigravity. Save it in the project as SPEC.md so the agent always has it.

## What NoteRoom is

A site where students keep each course's notes, photos, PDFs, and "what the doctor said" in one place instead of burying them in WhatsApp groups. One room per course. First launch: one course or friend group. Signup is allowed only for @stu.aydin.edu.tr emails plus a database allowlist table of exact emails edited by hand.

## Stack

- Next.js (React) with Tailwind CSS, mobile-first and responsive
- Supabase: Postgres database, Auth, Storage
- Vercel for hosting (live at noteroom.dev), GitHub for code
- Resend for sending signup emails from our own domain
- A standard i18n library for the Turkish and English interface

## Version 1 features

1. Sign up and log in with email. Only @stu.aydin.edu.tr addresses (plus exact addresses in a hand-edited allowlist table), confirmed with a 6-digit code sent from our own domain through Resend and typed into the site.
2. The admin (the owner) creates courses. Each course has a join code, and members join by entering it.
3. Each course has a room with a feed of posts.
4. A post has a title, text, optional photos and PDFs, a required category from a fixed list (lecture\_notes, quiz, midterm, final, homework, lab, question, review, other), and an optional week number (1 to 20). Posts can be filtered by category and week.
5. Optional anonymous posting.
6. Comments on posts.
7. Pinned "Doctor said" section per course. Any member can add an item (text plus the date it applies to). Members upvote, items sort by upvotes, and each shows who posted it and when. The admin can remove items or mark them confirmed.
8. Report button on posts, comments, and doctor-said items. The admin sees reports and can delete content or remove users.
9. Turkish and English with a language switch, plus a theme choice (dark, light, or follow the device) saved to the user's profile. Works on phone and laptop.

## Not in version 1

Deadlines and exam calendar, auto-translate of notes, past exam collection, global search, study groups, the marketplace, AI features.

## Safety rules (build these in from the start)

1. The email restriction is enforced in the database (allow only @stu.aydin.edu.tr addresses or exact emails in the SQL-only `allowed_signup_emails` allowlist table), not only in the form.
2. Row Level Security is on for every table, with tests proving a user cannot read other courses' content or edit other people's data.
3. Anonymous posts: the real author ID is never sent to normal users' browsers. Only the admin can read it. Verify by checking the network response.
4. Files go in a private storage bucket. Only members of that course can open them. Limit 10 MB per file. Allow only JPG, PNG, WebP, and PDF.
5. One upvote per user per item, enforced by a unique database constraint.
6. No secret keys in code or on GitHub. Keys live in .env.local and in Vercel settings. .env files are git-ignored. Only the public Supabase anon key appears in browser code. The service role key is server-only.
7. A terms page (no copyright-infringing uploads, how reporting works) and a privacy page (what data is stored, why, how to delete it). Users can delete their own account and data.
8. Automatic database backups are turned on before real users join.
9. The admin role is stored in the database and checked server-side.

## Data (simple version)

- profiles: id, display name, preferred language, theme, role (member or admin)
- courses: id, name, code (unique join code)
- memberships: user id, course id
- posts: id, course id, author id (private when anonymous), is\_anonymous, title, body, category (fixed list), week (optional), created at
- post\_files: id, post id, storage path, file type
- comments: id, post id, author id, is\_anonymous, body, created at
- doctor\_said\_items: id, course id, author id, body, applies\_on date, confirmed flag, created at
- doctor\_said\_votes: item id, user id (unique together)
- reports: id, reporter id, target type, target id, reason, status

## Working rules for the agent

- Work in small steps, one feature at a time, and explain what you are doing in plain language.
- Commit to a git branch after each working step. Never push straight to production.
- Ask before anything destructive, like deleting files or resetting the database.
- Tell me exactly what I must do by hand (creating accounts, copying keys) and wait.
- After each step, give me a short checklist to test it on my phone and laptop.

## Build order

1. Setup, login, language switch
2. Courses, codes, rooms
3. Posts with photos and PDFs, fixed categories and optional week
4. Comments
5. Doctor said with upvotes
6. Anonymous option, reports, admin tools
7. Friend test, privacy and terms pages, backups, deploy

## Prompt for step 1

Paste this into Antigravity with SPEC.md in the project:

> Read SPEC.md first. We are doing build step 1 only: project setup, login, and the language switch. Do not build anything from later steps.
>
> 1. Create a Next.js project with Tailwind CSS, mobile-first and responsive.
> 2. Set up Supabase Auth with email signup confirmed by a 6-digit code that the user types into the site (no confirm link), and change the Supabase email template so it sends the code. Tell me exactly what I need to create in Supabase and which keys to copy, then wait for me.
> 3. Enforce in the database that only emails ending in @stu.aydin.edu.tr can sign up (a database-level check, not only the form), and show a clear error on the form too.
> 4. Create the profiles table with a role column (member or admin, default member) and turn on Row Level Security so each user can only read and edit their own profile.
> 5. Build sign up with a code-entry screen, log in, log out, and a simple logged-in home page.
> 6. Add Turkish and English with a language switch, using a standard i18n library. All interface text goes in translation files, nothing hard-coded. Also add a dark, light, or follow-device theme toggle in the header, saved in the profile (a theme column) and defaulting to the device setting.
> 7. Put keys in .env.local, make sure .env files are in .gitignore, and give me a .env.example.
> 8. Initialize git, commit on a branch, and explain how to push to GitHub.
>
> Explain each step in plain language as you go, ask before anything destructive, and finish with a checklist I can use to test sign up, the wrong-email rejection, the code email arriving, and the language switch and theme toggle on my phone and laptop.

## Still open

- Text for the terms and privacy pages (to be drafted)
- Prompts for steps 5 to 7, written when you get there
