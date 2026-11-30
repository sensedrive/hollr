// Markdown imported `with { type: "text" }` (voicetext.ts: the voice model's prompt) – bun-types covers .txt only.
declare module "*.md" {
  const text: string;
  export default text;
}
