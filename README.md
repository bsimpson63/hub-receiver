# hub-receiver

A custom Google Cast receiver page for a Nest Hub that mirrors what a Sonos system is
playing: large album art, title/artist/album, a progress bar, and prev / play-pause / next.

It's driven by a private bridge service on the local network. The page plays silence (kept
in step with Sonos by the bridge) so the Hub's voice and media controls work; pause, play and
seek reach the bridge as normal Cast media status, while prev/next and album art go over the
custom namespace `urn:x-cast:hub-receiver`:

- receiver -> bridge: `{ "type": "skip", "dir": "next" | "prev" }`, `{ "type": "close" }`, `{ "type": "needArt", "key": "..." }`
- bridge -> receiver: `{ "type": "art", "key": "...", "data": "data:image/jpeg;base64,..." }`

The LOAD request's `customData` carries `{ key, duration }`.

Served with GitHub Pages; static files only.

When changing receiver.js or style.css, bump their `?v=` in index.html: the Hub caches files.
