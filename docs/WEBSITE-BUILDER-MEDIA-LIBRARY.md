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

The cloud asset API and private storage adapters are separate foundations. Cloud uploads become available only after account sign-in, cloud project persistence, API mounting, private bucket configuration and production scanning are connected. The local media panel does not claim that these cloud services are live.
