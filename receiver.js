// Custom Cast receiver for sonos-cast-bridge's Nest Hub mirror.
//
// The bridge loads a "track" whose metadata is what Sonos is playing; this page shows it
// with large art and prev / play-pause / next buttons. Playback here is silence, kept in
// step with Sonos by the bridge, so the Hub's own controls and voice commands
// ("Hey Google, pause") work. Pause/play/seek reach the bridge as ordinary media status;
// prev/next and art travel on a custom message namespace.
//
// The page is served over HTTPS, so it can't fetch from the bridge's plain-http server on
// the LAN: the bridge sends the art as a data URL, and the silence comes from this site.
const NS = 'urn:x-cast:hub-receiver';
const SILENT = new URL('silent.m4a', location.href).href; // 2 hours of silence

const context = cast.framework.CastReceiverContext.getInstance();
const pm = context.getPlayerManager();
const { MessageType, Command } = cast.framework.messages;
const $ = (id) => document.getElementById(id);

// Our own element, so there's no default player UI. It's muted: the Hub's browser won't
// start unmuted audio without a tap, and it's silence anyway.
const audio = $('audio');
audio.muted = true;
audio.addEventListener('volumechange', () => { if (!audio.muted) audio.muted = true; });
pm.setMediaElement(audio);

const art = new Map(); // track key -> data URL (a few recent ones)
let cur = null;        // { key, title, artist, album, duration }

const send = (msg) => { try { context.sendCustomMessage(NS, undefined, msg); } catch (e) { /* no sender */ } };
const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

function render() {
  document.body.classList.toggle('idle', !cur);
  if (!cur) return;
  $('title').textContent = cur.title;
  $('artist').textContent = cur.artist;
  $('album').textContent = cur.album;
  document.body.classList.toggle('live', !cur.duration);
  $('dur').textContent = fmt(cur.duration);
  const src = art.get(cur.key) || '';
  if ($('art').getAttribute('src') !== src) {
    $('art').setAttribute('src', src);
    $('backdrop').style.backgroundImage = src ? `url("${src}")` : '';
  }
}

function tick() {
  const state = pm.getPlayerState();
  document.body.classList.toggle('paused', state !== cast.framework.messages.PlayerState.PLAYING);
  if (!cur || !cur.duration) return;
  const t = Math.min(pm.getCurrentTimeSec() || 0, cur.duration);
  $('pos').textContent = fmt(t);
  $('fill').style.width = `${(100 * t) / cur.duration}%`;
}
setInterval(tick, 500);

function allowSkips() {
  pm.setSupportedMediaCommands(Command.ALL_BASIC_MEDIA | Command.QUEUE_NEXT | Command.QUEUE_PREV, true);
}

// The bridge's LOAD carries the track's metadata; swap its audio for our silence.
pm.setMessageInterceptor(MessageType.LOAD, (req) => {
  const md = req.media.metadata || {};
  const cd = req.media.customData || {};
  cur = { key: cd.key, title: md.title || '', artist: md.artist || '', album: md.albumName || '', duration: cd.duration || 0 };
  req.media.contentId = SILENT;
  req.media.contentUrl = SILENT;
  req.media.contentType = 'audio/mp4';
  req.media.streamType = cast.framework.messages.StreamType.BUFFERED;
  render();
  if (cur.key && !art.has(cur.key)) send({ type: 'needArt', key: cur.key });
  return req;
});
pm.addEventListener(cast.framework.events.EventType.PLAYER_LOAD_COMPLETE, allowSkips);

// Voice "Hey Google, next / previous": pass them to the bridge.
const skip = (dir) => send({ type: 'skip', dir });
pm.setMessageInterceptor(MessageType.QUEUE_UPDATE, (req) => {
  if (req.jump) { skip(req.jump > 0 ? 'next' : 'prev'); return null; }
  return req;
});

// Touch controls.
$('prev').addEventListener('click', () => skip('prev'));
$('next').addEventListener('click', () => skip('next'));
$('close').addEventListener('click', () => send({ type: 'close' })); // bridge pauses Sonos and closes us
$('playpause').addEventListener('click', () => {
  if (pm.getPlayerState() === cast.framework.messages.PlayerState.PLAYING) pm.pause(); else pm.play();
  setTimeout(tick, 50);
});
$('bar').addEventListener('click', (ev) => {
  if (!cur || !cur.duration) return;
  const r = $('bar').getBoundingClientRect();
  pm.seek(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * cur.duration);
});

// Art from the bridge.
context.addCustomMessageListener(NS, (ev) => {
  const d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
  if (d && d.type === 'art' && d.key) {
    art.set(d.key, d.data || '');
    while (art.size > 5) art.delete(art.keys().next().value);
    if (cur && cur.key === d.key) render();
  }
});

const options = new cast.framework.CastReceiverOptions();
options.touchScreenOptimizedApp = true;
options.customNamespaces = { [NS]: cast.framework.system.MessageType.JSON };
options.supportedCommands = Command.ALL_BASIC_MEDIA | Command.QUEUE_NEXT | Command.QUEUE_PREV;
context.start(options);
