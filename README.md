# vBook V4 — Next.js + TypeScript

vBook ជំនាន់ថ្មីនេះជា **Next.js App Router Project ពិតប្រាកដ** ប្រើ React និង TypeScript មិនមែន HTML file ដែល wrap ក្នុង Next.js ទេ។ UI ដើមត្រូវបានបម្លែងទៅជា React Components ដែលអាច Maintain និង Reuse បាន។ CSS ដើមនៅក្នុង `styles/globals.css` ត្រូវបានរក្សាទុកដូចគ្នា byte-for-byte។

## 1. Run Project

ត្រូវការ Node.js 20.9+ (ណែនាំ Node.js LTS)។

```bash
npm install
npm run dev
```

បើក http://localhost:3000។ URL ចាស់ `/devreview.html` ក៏នៅតែដំណើរការតាម Next.js rewrite។

Production:

```bash
npm run build
npm start
```

## 2. Project Structure

```text
vBook/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   └── api/github-sync/route.ts
├── components/
│   ├── WorkspaceApp.tsx
│   ├── sidebar/
│   │   ├── Sidebar.tsx
│   │   ├── NotespacePicker.tsx
│   │   └── TreeView.tsx
│   ├── workspace/
│   │   ├── Topbar.tsx
│   │   ├── Breadcrumbs.tsx
│   │   ├── WorkspaceCanvas.tsx
│   │   ├── FolderView.tsx
│   │   └── FolderGrid.tsx
│   ├── editor/
│   │   ├── LessonPage.tsx
│   │   ├── FormattingToolbar.tsx
│   │   ├── TextBlock.tsx
│   │   ├── CodeBlock.tsx
│   │   ├── ImageBlock.tsx
│   │   ├── BlockActions.tsx
│   │   └── InsertButtons.tsx
│   ├── modals/WorkspaceModals.tsx
│   ├── sync/GitHubSyncPage.tsx
│   └── ui/ (reusable icons and toast)
├── hooks/useWorkspace.tsx
├── lib/
│   ├── workspace/
│   │   ├── controller.ts      # application state and actions
│   │   ├── tree.ts            # folder/page operations
│   │   ├── storage.ts         # IndexedDB, autosave, lazy loading
│   │   ├── sync.ts            # incremental GitHub sync client
│   │   ├── images.ts          # image compression and hashing
│   │   ├── rich-text.ts       # formatted-text sanitizer
│   │   ├── highlight.ts       # VS Code syntax highlighter
│   │   └── seed.ts            # original demo curriculum
│   └── server/
│       └── github-sync.cjs    # tested GitHub Git Data API engine
├── styles/globals.css         # original CSS; no redesign
├── types/workspace.ts
├── public/data/               # managed JSON + images after sync
├── tests/
├── .env.example
├── next.config.ts
├── package.json
└── package-lock.json
```

React Components គ្រប់គ្រង UI ដោយ props និង shared controller; មិនមាន giant HTML file ឬ inline global onclick handlers ទៀតទេ។ Backend GitHub engine ដែលបានតេស្តពី V3 ត្រូវបានរក្សាជា CommonJS module មាន TypeScript declaration ហើយ Next.js Route Handler ប្រើវា។

## 3. GitHub Sync Setup

Copy `.env.example` → `.env.local` បន្ទាប់មកកំណត់:

```env
GITHUB_TOKEN=your_fine_grained_token
ADMIN_PASSWORD=your_strong_sync_password
GITHUB_OWNER=LorVengroth
GITHUB_REPO=vBook
GITHUB_BRANCH=main
```

- Fine-grained token ត្រូវមាន **Contents: Read and write** សម្រាប់ repo គោលដៅតែប៉ុណ្ណោះ និងសិទ្ធិសរសេរ branch។
- `ADMIN_PASSWORD` យ៉ាងតិច 12 characters គឺ password សម្រាប់ Sync API របស់ vBook មិនមែន GitHub login password ទេ។
- កុំដាក់ token/password ក្នុង React, `NEXT_PUBLIC_*`, GitHub ឬ ZIP។ `.env.local` ត្រូវ gitignore។
- Restart server បន្ទាប់ពី setting variables; Sync ក្នុង UI ដើមដោយ Admin Password។
- Vercel: deploy ជា **Next.js**, configure environment variables ក្នុង Settings, ប្រើ HTTPS។ មិនត្រូវប្រើ V3 static-output config ទៀតទេ។
- GitHub Pages static hosting មិនអាចដំណើរការ API Route នេះដោយគ្មាន server ទេ។

GitHub Sync សរសេរ data ទៅ selected branch ក្នុង commit មួយ។ ប្រសិនបើ hosting ភ្ជាប់ branch នោះ Browser ថ្មីត្រូវរង់ចាំ deploy។ Local Next.js server មិន pull remote changes ដោយស្វ័យប្រវត្តិទេ; pull branch ដើម្បី serve published files។ Admin password ការពារ write API ប៉ុណ្ណោះ; static Notespace JSON និង Images អាចអានបានដោយអ្នកដែលចូលដល់ website/repository។ ប្រើ access-controlled hosting ប្រសិនបើ notes សម្ងាត់។

## 4. Storage និង Delete

- IndexedDB local index + separate Page records + Image Blobs; auto-save និង lazy-load។
- GitHub: `public/data/index.json`, `public/data/pages/<key>-<sha>.json`, `public/data/images/<sha>.<ext>`។
- Folder, Sub Folder និង Sub Sub Folder: Cascade Delete តែលុប descendants របស់ folder ដែលជ្រើសរើស; sibling និង parent នៅដដែល។
- Page/Image: delete references ទាំង local និង JSON exported; managed files ដែលលែងប្រើ ត្រូវលុបពី GitHub current branch នៅពេល Sync ជោគជ័យ។
- Shared Image Files ត្រូវរក្សាប្រសិនបើ Page ផ្សេងនៅប្រើ។ Replace Image ក៏ cleanup old file ដែលលែងប្រើដែរ។
- Sync តែ changed blobs + index + deletions ក្នុង one atomic, non-force commit; stale remote revision ឬ conflicting branch update ត្រូវ reject ដើម្បីការពារ data។
- Git history និង backups ចាស់នៅតែអាចមាន។ មិន purge unrelated/legacy files ឬ rewrite history។

## 5. Migration (សំខាន់)

1. Export JSON សម្រាប់ Notespace នីមួយៗ និង backup repository មុន upgrade។
2. Extract ZIP នេះក្នុង Folder ថ្មី; run `npm install` និង `npm run dev`។ មិនចាំបាច់ copy `node_modules`/package-lock ចាស់។
3. V4 ប្រើ IndexedDB database និង GitHub index format ដូច V3 (`vbook-workspace-v3`)។ បើ browser origin ដូចគ្នា (ឧ. http://localhost:3000), V3 data អាច restore ដោយ schema ដូចគ្នា។ បិទ tab ចាស់ជាមុន; browser lock ការពារ conflicting writers។
4. បើ upgrade repo, **រក្សា existing `public/data/` និង backup data**; replace source files ហើយលុប V3 `public/devreview.html`, `public/workspace.js`, `server.js`, root `api/` និង old static hosting config។ កុំលុប `public/data`។ ប្រើ `vercel.json` ថ្មី។
5. បើ index ចាស់មិនមែន v3 format, V4 នឹង refuse overwrite។ Export backup ពី version ចាស់ជាមុន; migrate លើ test branch/repo រួច Import JSON ចូល Notespace ថ្មី។ Data ខុស format មិនត្រូវបានលុបស្វ័យប្រវត្តិទេ។
6. បើ Sync conflict: Export local notes, open latest deployed index ក្នុង browser profile ថ្មី ហើយ reconcile/import edits។ មិន auto-overwrite local data ទេ។

Browser data អាចត្រូវបានលុបដោយ clear-site-data, private browsing, quota ឬ eviction។ Backup/Sync ជាប្រចាំ។

## 6. Planning Capacity

| Type | Estimated target total |
| --- | ---: |
| Notespace | 100 |
| Folder | 1,000 |
| Sub Folder | 5,000 |
| Sub Sub Folder | 10,000 |
| Page | 20,000 |
| Image | 50,000 |

នេះជា planning targets មិនមែន maximum ដែលបាន benchmark ឬ guarantee ទេ។ ទំហំ 50,000 Images × 100 KB ≈ 5 GB មិនទាន់រាប់ Git history ឬ Page data។ GitHub API/storage, browser quota, RAM និង hosting request/time limits អាចកំណត់ចំនួនជាក់ស្តែង។ Sync ជាក្រុមតូចៗជាប្រចាំ; production scale ធំអាចត្រូវការ object storage/database និង virtualized tree។ Node API មាន single decoded blob limit 24 MiB (hosting អាចមាន limit តូចជាងនេះ)។ Full-text search មិន index page ទាំងអស់ទេ; search title/subtitle និង content ដែល load រួច។ Dedicated Image Blocks ចូល managed cleanup; arbitrary embedded/external image URLs មិន supported។

## 7. Tests / Maintenance

```bash
npm run typecheck
npm test
npm run build
npm run format
```

Optional browser smoke test (downloads a Playwright Chromium binary once):

```bash
npx playwright install chromium
npm run test:e2e
```

E2E test បើក production build (port 3010; override `VBOOK_TEST_PORT`), ប្រើ test data ក្នុង isolated browser context និង mocked GitHub API មិន touch repo ពិតទេ។ Screenshots និង JSON export រក្សាទុកក្នុង temp directory ដែល test បង្ហាញ path។

Verification: TypeScript check, production Next.js build, backend tests, browser smoke test (including actual IndexedDB reload, nested cascade delete, shared-image protection, image cleanup, JSON export and fresh-browser lazy load)។ Original UI CSS compared byte-for-byte; desktop root compared visually to V3, and lesson/mobile views inspected. Live GitHub credentials, repository និង actual deployment មិនបាន test; storage targets មិនបាន stress test។

Official Next.js setup: https://nextjs.org/docs/app/getting-started/installation
GitHub Git Data API: https://docs.github.com/en/rest/git
