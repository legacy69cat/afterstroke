function sameOrigin(url, origin) {
  try { return new URL(url).origin === origin; } catch { return false; }
}
function allowLocalRequest(url, origin) {
  return sameOrigin(url, origin);
}
function allowMedia(origin, contents, permission, details) {
  return permission === 'media' && contents && sameOrigin(contents.getURL(), origin)
    && (!details.requestingUrl || sameOrigin(details.requestingUrl, origin))
    && (details.isMainFrame !== false)
    && (details.mediaTypes || []).every(type => ['audio', 'video'].includes(type));
}
module.exports = { sameOrigin, allowLocalRequest, allowMedia };
