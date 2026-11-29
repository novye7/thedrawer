# Collecting original images

Use this workflow when the human wants to save existing photos, downloaded artwork, screenshots or other images. It copies existing bytes into the local library; it does not generate or edit an image. Do not infer whether an internet image was originally AI-created: `mode: import` records how it entered The Drawer, not a claim about authorship.

## Choosing a source

- **Local file:** use the specified path, including files on the Desktop or in Downloads. Resolve a vague reference using the narrowest relevant folder and filenames; inspect candidate images when needed. Ask if several candidates remain plausible. Do not import unrelated files from the folder.
- **Image URL:** use an HTTP(S) link to the image itself. The helper follows up to five redirects without cookies or credentials. A web page URL is not an image URL.
- **Web page or authenticated source:** use the available browser or source-specific tool to obtain the requested image, then import the downloaded file. Keep the page link in `pageUrl`. Follow an explicitly named source's skill when applicable. The acquisition method can vary; the same import endpoint handles the result.
- **Several images:** list the user-designated sources in one draft. Folder enumeration, browser extraction and downloads are preparation; use the maintained importer for submission and resume.

Saving a clearly identified file does not require a creative brief or visual review. Inspect it when selection or a visual judgment requires that. A later AI edit does require viewing its reference.

## Helper

Save UTF-8 JSON, for example `data/drafts/collected-images.json`:

```json
{
  "items": [
    {"path":"~/Desktop/旅行照片.jpg","name":"海边午后"},
    {"url":"https://example.com/photos/street.jpg","name":"街角光影","pageUrl":"https://example.com/photos","note":"用户指定的配色参考"}
  ]
}
```

```sh
node .agents/skills/thedrawer/scripts/drawer.mjs import data/drafts/collected-images.json
```

A single `{ "path": "/absolute/photo.png" }` or `{ "url": "https://example.com/image.webp" }` object also works. Each item accepts exactly one `path` or `url`, plus optional `id`, `name`, `pageUrl` and `note`. Relative file paths resolve from the command's working directory; `~/` expands to the home directory. The helper persists absolute paths, normalized names and assigned UUIDs back into the draft before contacting the backend. Names default to the filename; choose a short title when a URL has an unhelpful filename.

Supported originals: JPEG, PNG and WebP, up to 30 MB and 40 million pixels per image. Other formats need a separately prepared compatible copy; keep the user's source intact and mention conversion when relevant. Imports preserve original bytes, including embedded metadata. Thumbnails follow EXIF orientation. Imported dimensions need not match the three generation ratios.

One draft holds 1–200 items. The helper processes them serially and prints one JSON object:

```json
{"status":"completed","draftPath":"/absolute/collected-images.json","albumId":"@library","items":[{"workId":"WORK_UUID","name":"海边午后","created":true,"trashedAt":null,"tuckedAt":null}]}
```

On failure, output includes `error`, `httpStatus` and `state` with completed `items` and the current `workId`; exit status is nonzero. Re-run the same draft to resume. Matching completed IDs are skipped without re-reading their sources, even after display renaming. A lost response is resolved by querying that work ID. Existing trashed/tucked images stay hidden. For a changed source or a deliberate new copy, remove that item's ID or use a fresh UUID. Different drafts with new IDs may intentionally create separate copies; there is no global content deduplication.

## Storage and organization

`POST /api/imports` accepts `{id,name,origin,b64_json}`. `origin` is `{kind:"file",path:"/absolute/file"}` or `{kind:"url",url:"https://..."}`, with optional `pageUrl` and `note`. The backend receives image bytes; it never reads the supplied path or fetches that URL. No API key or generation job is needed. Response: `{work,created}` with HTTP 201 for a new image or 200 for the same ID, bytes and import metadata; conflicting IDs return 409.

The backend stores originals, thumbnails and metadata in `data/works/<work-uuid>/`. Work metadata includes `mode: import`, `origin`, `importedAt`, `contentHash` and immutable `importRequest`. `createdAt` is the import time, not the photo's capture time. `prompt`, `model`, `usage`, `costUsd` and `elapsedSeconds` are null; do not invent them or create prompt/job archives. Source paths and notes are private library data. Back up all of `data/` together.

The built-in **图库** (`@library`) automatically shows visible imported originals, newest first. It is an application-derived album, so do not create a presentation group for it. Imports stay out of the automatic **未分类** fallback. `present-group` can additionally include their work IDs in ordinary albums, alongside generated work if requested; this does not remove them from 图库. Preserve favorites, tucked state and explicit album membership. 收藏到图库 does not automatically set the separate heart/favorite flag.

Use `image WORK_ID`, `review` for renaming, and the existing preferences/trash/restore APIs as usual. To edit a collected original with AI, inspect it, then use `edit` with a new job UUID and `sourceId` pointing to the import. The generated child retains its AI metadata and does not automatically enter 图库. `present-iterations` can show both in their real family. `batch-import` is for recovering historical AI request archives and rejects collected originals; use presentation helpers to organize them.
