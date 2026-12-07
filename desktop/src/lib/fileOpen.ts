// What the file preview (FilePreview.svelte) does with a file: draw it itself, play it once it is on this computer
// (video, audio – api.fileFetch), or hand it to the system's default app (everything it can't draw).
import type { FileInfo } from "./api";

export type Handling = "show" | "video" | "audio" | "system";

/** `canPlay`: the webview's own word on a media type (HTMLMediaElement.canPlayType) – what it can't play goes to the
 *  system instead of a player that only fails. Images and PDFs come with their data; without it they are too big
 *  (or the server too old) for the preview. */
export function handling(info: Pick<FileInfo, "kind" | "mime" | "data">, canPlay: (mime: string) => boolean): Handling {
  if (info.kind === "dir" || info.kind === "text") return "show";
  if (info.kind === "image" || info.mime === "application/pdf") return info.data ? "show" : "system";
  const media = info.mime.startsWith("video/") ? "video" : info.mime.startsWith("audio/") ? "audio" : null;
  return media && canPlay(info.mime) ? media : "system";
}

/** whole percent done; an empty file is done at once */
export const percent = (done: number, size: number) => (size > 0 ? Math.min(100, Math.floor((done * 100) / size)) : 100);
