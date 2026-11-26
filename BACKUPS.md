# NoteRoom Backups & Export Guide

This guide explains what Supabase backs up automatically, what it does **not** back up, and how to take manual backups of both your **database** and your **uploaded files** by hand.

Never put database passwords, connection strings, or API keys into git or into any file inside this repository.

---

## 1. What Supabase's Free Plan Does and Does Not Back Up

- **Free plan:**
  - **No automatic database backups.** If data is accidentally deleted or corrupted, Supabase cannot restore it for you.
  - **No automatic Storage backups.** Photos and PDFs in the `course-files` bucket are not backed up automatically.
- **Pro plan (paid):**
  - Includes **daily automatic database backups** (7 days of retention) and optional Point-in-Time Recovery (PITR).
  - **Important:** Even on the Pro plan, Supabase database backups do **not** include files stored in **Storage** (`course-files`). Storage files always need their own separate backup.

Before real students rely on NoteRoom, consider either upgrading to Supabase Pro for daily Postgres backups or following the manual backup routine below every week (and always right before running any new SQL script).

---

## 2. How to Take a Manual Database Backup (Postgres)

A database backup saves all tables (`profiles`, `courses`, `memberships`, `posts`, `post_files`, `comments`, `reports`, `allowed_signup_emails`), your schema, RLS policies, and functions.

### Step A: Install PostgreSQL client tools once on your Mac
If you don't already have `pg_dump` installed:
```bash
brew install libpq
echo 'export PATH="/opt/homebrew/opt/libpq/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

### Step B: Copy your database connection string from Supabase
1. Open **Supabase Dashboard → Project Settings → Database** (or click **Connect** at the top of the dashboard).
2. Under **Connection string**, choose **URI** and use the **Session pooler** URI (works on both IPv4 and IPv6 home Wi-Fi networks).
3. Replace `[YOUR-PASSWORD]` with the database password you chose when creating the project. Keep this string only in your terminal — never save it in the repo.

### Step C: Run `pg_dump` into a folder outside the git repo
Create a private backup folder on your Mac (outside `NoteRoom/` so it can never be committed to git):
```bash
mkdir -p ~/NoteRoom-Backups
```

Run `pg_dump` with today's date (paste your URI inside single quotes):
```bash
pg_dump --format=custom --no-owner --no-privileges \
  --file="$HOME/NoteRoom-Backups/noteroom-db-$(date +%Y-%m-%d).dump" \
  'postgresql://postgres.YOUR_PROJECT_REF:YOUR_DB_PASSWORD@aws-0-eu-central-1.pooler.supabase.com:5432/postgres'
```

*(Optional plain-SQL readable copy if you prefer opening it in a text editor:)*
```bash
pg_dump --no-owner --no-privileges \
  --file="$HOME/NoteRoom-Backups/noteroom-db-$(date +%Y-%m-%d).sql" \
  'postgresql://postgres.YOUR_PROJECT_REF:YOUR_DB_PASSWORD@aws-0-eu-central-1.pooler.supabase.com:5432/postgres'
```

### Quick check that the backup file is not empty
```bash
ls -lh ~/NoteRoom-Backups/
```
You should see a `.dump` (or `.sql`) file with a non-zero size (typically tens or hundreds of KB at early launch).

### How to restore a `.dump` backup (if ever needed)
Only do this into a fresh or test database — restoring overwrites data:
```bash
pg_restore --clean --if-exists --no-owner --no-privileges \
  --dbname='YOUR_TARGET_DB_URI' \
  "$HOME/NoteRoom-Backups/noteroom-db-YYYY-MM-DD.dump"
```

---

## 3. How to Download / Back Up Storage Files (`course-files`)

Your students' photos and PDFs live in the private **`course-files`** bucket, organized as `<course_id>/<post_id>/<file>`.

### Option A: Small number of files (via Supabase Dashboard)
1. Open **Supabase Dashboard → Storage → `course-files`**.
2. Browse each course folder and download files to `~/NoteRoom-Backups/storage-YYYY-MM-DD/`.

### Option B: Bulk download with the Supabase CLI (recommended once you have many files)
1. Install the Supabase CLI once:
   ```bash
   brew install supabase/tap/supabase
   ```
2. Sign in interactively in your terminal (opens your browser, no keys stored in the repo):
   ```bash
   supabase login
   ```
3. Download the entire `course-files` bucket to your private backup folder (replace `YOUR_PROJECT_REF` with the 20-letter project reference from your Supabase dashboard URL):
   ```bash
   mkdir -p "$HOME/NoteRoom-Backups/storage-$(date +%Y-%m-%d)"
   supabase storage cp -r ss:///course-files "$HOME/NoteRoom-Backups/storage-$(date +%Y-%m-%d)" --experimental --linked
   ```
   *(If you haven't linked the directory, run `supabase link --project-ref YOUR_PROJECT_REF` in a temporary directory outside git, or check `supabase storage cp --help` for the latest flags.)*

---

## 4. Recommended Routine

- **Before every SQL migration:** take a quick `pg_dump` first.
- **Weekly during the semester:** take a database dump + Storage backup and keep at least the last 3–4 copies in an encrypted local folder (Mac FileVault enabled) or private cloud drive (never inside the NoteRoom git repository).
- **Before launching to a full class:** upgrade Supabase to Pro so daily automatic Postgres backups are active, and continue backing up Storage files periodically.
