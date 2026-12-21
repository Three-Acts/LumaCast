import { loadSite } from "../content";

export async function GET() {
  const { guides } = await loadSite();
  return Response.json(
    guides.map(({ title, section, slug, summary, body }) => ({
      title,
      section,
      slug,
      text: (summary + " " + body).replace(/\]\([^)]+\)|!\w+\||[#>\x60\x5b]/g, "").replace(/\s+/g, " "),
    })),
  );
}
