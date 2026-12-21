import { indexPages } from "../indexing";
export async function GET() {
  return new Response(
    "# LumaCast\n\n" + (await indexPages()).map((p) => "- [" + p.title + "](" + p.url + ")").join("\n"),
  );
}
