# NoteRoom: Version 1 Spec

Planning doc for building NoteRoom with Antigravity. Save it in the project as SPEC.md so the agent always has it.

## What NoteRoom is

A site where students keep each course's notes, photos, and PDFs in one place instead of burying them in WhatsApp groups. One room per course. First launch: one course or friend group. Signup is allowed only for @stu.aydin.edu.tr emails plus a database allowlist table of exact emails edited by hand.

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
7. Report button on posts and comments. The admin sees reports and can delete content or remove users.
8. Turkish and English with a language switch, plus a theme choice (dark, light, or follow the device) saved to the user's profile. Works on phone and laptop.


## Safety rules (build these in from the start)

1. The email restriction is enforced in the database (allow only @stu.aydin.edu.tr addresses or exact emails in the SQL-only `allowed_signup_emails` allowlist table), not only in the form.
2. Row-level security is on for every table, with tests proving a user cannot read other courses' content or edit other people's data.
3. Anonymous posts: the real author ID is never sent to normal users' browsers. Only the admin can read it. Verify by checking the network response.
4. Files go in a private storage bucket. Only members of that course can open them. Limit 10 MB per file. Allow only JPG, PNG, WebP, and PDF.
5. No secret keys in code or on GitHub. Keys live in .env.local and in Vercel settings. .env files are git-ignored. Only the public Supabase anon key appears in browser code. The service role key is server-only.
6. A terms page (no copyright-infringing uploads, how reporting works) and a privacy page (what data is stored, why, how to delete it). Users can delete their own account and data.
7. Automatic database backups are turned on before real users join.
8. The admin role is stored in the database and checked server-side.

## Data (simple version)

- profiles: id, display name, preferred language, theme, role (member or admin)
- courses: id, name, code (unique join code)
- memberships: user id, course id
- posts: id, course id, author id (private when anonymous), is\_anonymous, title, body, category (fixed list), week (optional), created at
- post\_files: id, post id, storage path, file type
- comments: id, post id, author id, is\_anonymous, body, created at
- reports: id, reporter id, target type, target id, reason, note, status
