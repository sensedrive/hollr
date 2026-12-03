// The rendered preview of an HTML file from the server (FilePreview › Vorschau): the file is untrusted, so it goes into
// an `<iframe sandbox srcdoc>` without scripts and without the app's origin. On top of that the document gets a CSP as
// its very first element – nothing loads from the network, only inline styles and data:/blob: images and fonts – and
// a `<base target="_blank">`: a click on a link would open a window the sandbox doesn't allow, so it does nothing
// instead of loading a foreign page into the preview. Links within the page (`href="#…"`) keep working.

export const PREVIEW_CSP = "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:";

const HEAD = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}"><base target="_blank">`;

/** a doctype (after a BOM, blanks and comments) stays first – the page keeps its standards mode */
const DOCTYPE = /^\uFEFF?(?:\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i;
/** an `<a>` whose href is a fragment, without a target of its own */
const FRAGMENT_LINK = /<(a)\b(?=[^>]*\shref\s*=\s*["']?#)(?![^>]*\starget\s*=)([^>]*)>/gi;

export function previewDocument(html: string): string {
  const doctype = DOCTYPE.exec(html)?.[0] ?? "";
  const rest = html.slice(doctype.length).replace(FRAGMENT_LINK, '<$1$2 target="_self">');
  return doctype + HEAD + rest;
}

/** HTML gets the rendered preview (with the Quelltext toggle) */
export const isHtml = (mime: string, name: string) => mime === "text/html" || /\.x?html?$/i.test(name);

/** the last choice between rendered page and source, for every HTML file */
export type HtmlMode = "render" | "source";
const MODE_KEY = "hollr.preview.html";

export function htmlMode(): HtmlMode {
  try {
    return localStorage.getItem(MODE_KEY) === "source" ? "source" : "render";
  } catch {
    return "render";
  }
}

export function setHtmlMode(mode: HtmlMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {}
}
