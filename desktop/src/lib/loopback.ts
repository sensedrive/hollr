// Which addresses belong to the server (opened through the SSH tunnel) and which to this computer.

/** A Recto link (`hollr recto link`): Hollr on *this* computer opens it in Recto, so it never goes through a tunnel. */
export function isRectoLink(url: URL): boolean {
  const h = url.hostname.toLowerCase();
  return (h === "127.0.0.1" || h === "localhost") && url.port === "47811" && url.pathname.startsWith("/recto/");
}

/** Addresses only the server can reach (opened through the SSH tunnel). */
export function isLoopback(url: URL): boolean {
  const h = url.hostname.toLowerCase();
  if (isRectoLink(url)) return false;
  return ["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"].includes(h) || h.endsWith(".localhost");
}
