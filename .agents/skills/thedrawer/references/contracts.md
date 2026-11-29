# Workbench file contracts

All files are UTF-8 JSON except optional Markdown notes. The examples below use symbolic UUIDs: replace them with `crypto.randomUUID()` output, or omit IDs in a draft and let the helper assign/persist them. A generated work uses its job UUID. Imported originals use their own work UUID and have no job; see [import contracts](imports.md). Batch UUIDs identify an exploration group, not an image API task.

## Request

Canonical path: `data/prompts/<job-uuid>/request.json`.

```json
{
  "id": "JOB_UUID",
  "mode": "generate",
  "actor": "agent",
  "name": "橘猫咖啡师",
  "intent": "画一只正在做咖啡的橘猫，扁平卡通风格",
  "prompt": "一只圆脸橘猫在咖啡机旁制作拿铁。扁平卡通插画，清晰的几何块面，暖橙与奶油白配色，简洁背景，横向构图，无文字。",
  "ratio": "4:3"
}
```

Required for Agent submissions: nonempty `prompt` ≤1200 characters, `ratio`, and a simple `name` (1–100 characters; prefer a short title). The Agent chooses the name without requiring human input. The helper accepts missing names for legacy compatibility, but new generations and edits must supply one. Helper fills UUID, actor and mode. For an edit, set `mode: edit` and `sourceId: REFERENCE_WORK_UUID`; prompt describes both what to preserve and what to change. `intent` (≤4000 characters) is recommended. Legacy `briefId` is optional and must match that brief's reference.

The submitted prompt is trimmed to match backend behavior. Preserve exact wording beyond that normalization. The helper archives before submission, rejects differing existing archives, and persists an assigned ID back to the source draft. Use the returned UUID, not a separate numbered-ID scheme. Once a file has been submitted, don't edit it in place; create a new UUID for a changed prompt.

`prepare` never generates. Single submission output:

```json
{"jobId":"JOB_UUID","requestPath":"/absolute/path/request.json","job":{"id":"JOB_UUID","status":"running"}}
```

`job UUID` returns the backend job itself. `image UUID` returns `{path, workId, prompt}`. Failure output is one JSON object with `error`, optional job context and HTTP status; exit code is nonzero. For temporary test backends, `DRAWER_BACKEND_URL=http://127.0.0.1:PORT` is supported; remote hosts are rejected.

## Batch preparation

Input draft (save it under the project, for example `data/drafts/cartoon-exploration.json`):

```json
{
  "title": "卡通风格探索",
  "intent": "尝试不同卡通风格，找找喜欢的方向",
  "requests": [
    {"name":"橘猫咖啡师","intent":"探索扁平风格","prompt":"一只橘猫制作咖啡，扁平几何插画，干净块面，暖橙色。","ratio":"4:3"},
    {"name":"狐狸夜读","intent":"探索水彩风格","prompt":"小狐狸在树下读书，柔软的水彩晕染，纸张质感，暖色灯光。","ratio":"4:3"}
  ]
}
```

`batch-create` adds stable IDs to this draft and archives all requests. It creates:

```json
{
  "id": "BATCH_UUID",
  "title": "卡通风格探索",
  "intent": "尝试不同卡通风格，找找喜欢的方向",
  "items": [
    {"jobId":"FIRST_JOB_UUID","label":"橘猫 · 扁平插画"},
    {"jobId":"SECOND_JOB_UUID","label":"狐狸 · 水彩绘本"}
  ]
}
```

Manifest order controls serial execution. Items may mix generate/edit requests. Keep the manifest stable when execution starts. Use a new manifest for a changed experiment; it can reference old completed job IDs alongside new ones. A runner `run.json` is a snapshot, not the authoritative state: resume always queries the backend. No automatic paid retries of failed jobs.

Batch status lists each job, its work, reported cost and error. `knownCostUsd` is a subtotal; `unknownCostCount` includes absent usage, pending or unsubmitted items, so don't describe the subtotal as a complete total unless all items finished and all costs are known. Intermediate errors may leave later items absent from the execution snapshot; `batch-status` queries the full manifest.

## Historical import

```json
{
  "title": "此前的十种卡通探索",
  "intent": "从先前会话恢复已有图片的分组与提示词",
  "providerSession": "51207ba6-9c5f-42e0-9a03-d31c616d12a4",
  "workIds": ["EXISTING_WORK_UUID"]
}
```

`batch-import` reads existing work metadata, reconstructs missing request files, marks recovered provenance, and creates a manifest. It makes no image API requests. Repeated imports of the same draft preserve the batch UUID and existing archives. Already archived richer requests remain intact; conflicts in prompt, ratio or reference stop the import for inspection.

Recovered request JSON is a usable reconstruction; it cannot reproduce unknown original fields. `provenance.json` records recovery source, provider session when supplied, original actor when known, and missing metadata fields. `actor: agent` in the helper-normalized reconstruction describes its workbench handling, not proof of the original submitting actor. Backend job/work usage remains authoritative.

Optional `notes.md` can contain human likes/dislikes, compared job UUIDs, known limitations and proposed next directions. Do not invent preferences, backdate records, or claim visual inspection that did not happen.

## Presentation

`GET /api/presentation` reads the current layout; `POST /api/presentation` validates and replaces it. `GET /api/board` includes the same `presentation`. Use `present-group GROUP.json`, `present-batch MANIFEST`, or `present-iterations WORK_UUID` to merge a group while preserving other collections. Stable IDs update in place; iteration families also match their first work ID. Helpers absorb matching standalone objects and retain shared album membership. Concurrent Agents must coordinate read/merge/write updates.

Example multi-album configuration:

```json
{
  "mode": "albums",
  "groups": [
    {"id":"cartoon-styles","title":"卡通探索","workIds":["FIRST_WORK_UUID","SECOND_WORK_UUID"]},
    {"id":"favorites","title":"喜欢的方向","workIds":["SECOND_WORK_UUID"]}
  ]
}
```

Group IDs are stable lowercase letters/digits/hyphens (1–64 characters), unique within the configuration; if omitted, backend assigns UUIDs. Titles are text ≤100 characters, including empty titles when appropriate. `workIds` must be distinct within each group, existing, and not trashed; generated and imported images may belong to multiple ordinary albums. Limits: 100 groups, 200 images per group, and the default 32 KiB JSON request limit. `/api/batches` separately allows 1 MiB and up to 50 requests; `/api/imports` allows 30 MiB of image bytes plus base64/metadata overhead. First image is the album cover. Configurations replace all prior groups, so merge deliberately when preserving previous albums. Built-in `@library`, `@favorites` and `@tucked` are derived views, not saved groups.

For iterations, use `"mode":"iterations"`; list the source before its edits. Every image after the first must have `sourceId` pointing to an earlier listed image. The first can be a partial-history starting point whose source isn't in the visible collection. A shared source with several edits is a branch, not a sequential chain; the board displays actual parent-version references.

Opening an iteration cover shows a scrollable image relationship diagram. Edges come exclusively from visible `sourceId` relationships, laid out left to right automatically. Parallel branches remain parallel and edits of a branch extend into another column. No layout coordinates or graph-specific Agent schema are required; the existing group contract stays unchanged. Nodes retain fullscreen viewing and hover previews.

`{"mode":"gallery","groups":[]}` deliberately clears saved grouping. Ungrouped visible generated images automatically appear in 未分类; imports appear in 图库. The saved unclassified album uses `id: unclassified`; the frontend preserves its visible generated membership/order and adds unassigned generated images. Its cover and the built-in albums follow curated objects in the same masonry, without forced rows. Explicit single cards remain supported. Trashing hides an image and restoring reveals it. Fullscreen and expanded-image selection update `selectedWorkId`; merely opening a compact collection does not. Display changes do not change batches or request archives.

In `mode: mixed`, every group carries `kind`: `single` (exactly one image), `album`, or `iterations` (real source relationships). All three are compact objects in the same centered masonry board. Collection covers use the first work and show a count; iteration covers show a branch icon. Clicking enters the collection; actual version relationships are shown inside iterations. Prefer mixed for new configurations; legacy albums/iterations modes remain readable and use the same main-board cover cards. `present JSON` replaces the saved organization and should only be used for intentional complete rearrangements.
