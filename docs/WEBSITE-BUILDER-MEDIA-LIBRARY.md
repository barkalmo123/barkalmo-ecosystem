# Website builder media library

The builder now includes a browser-session media panel for adding local image assets to a website draft.

## Supported formats

JPEG, PNG, WebP, GIF and AVIF are accepted up to 8 MiB per file. SVG, HTML, JavaScript and other active content are rejected by the initial local media picker.

## Current behaviour

- Add multiple images from the local device.
- Preview images in the media panel.
- Remove images from the current session.
- Insert an image into the website HTML as an embedded data URL.
- Preview the resulting page in the builder's sandboxed iframe and export the HTML file.

The media picker uses the browser's object URLs for temporary thumbnails. Inserted images are embedded as data URLs in the HTML draft, so the exported HTML carries the image with it.

## Important limitations

This is a local-session media library, not cloud storage. The selected file list is not uploaded or retained as independent media assets, and the panel clears when the page is reloaded. The embedded image remains in the HTML if the draft is saved successfully or exported. Large embedded images can exceed browser localStorage limits; export the HTML to preserve a large draft.

The media-library module also supports an optional cloud mode when an authenticated asset client and saved project ID are injected. In that mode it lists account-owned assets, uploads with real browser progress events, displays scan state, previews ready assets and deletes cloud assets. Cloud insertion fetches the short-lived approved preview and embeds the image into the draft.

The current application entry point still starts in local mode. Cloud mode must not be enabled until account sign-in supplies a trusted access-token provider, a cloud project ID is available, API handlers are mounted, and private bucket/scanner services are configured. The optional cloud UI is an integration-ready path, not evidence that those production services are live.
