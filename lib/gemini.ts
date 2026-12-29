// TEMPORARY fake AI so the API works today. Ishita replaces this file.
// Keep the function name and return shape the same.
export async function extractCandidates(request: string): Promise<unknown> {
  void request;
  return {
    candidates: [
      { category: "deliverable", claim: "Bakery website", quote: "bakery website" },
      { category: "feature", claim: "Menu page", quote: "menu page" },
      { category: "feature", claim: "Contact form", quote: "contact form" },
      { category: "deliverable", claim: "Five pages", quote: "website" },
      { category: "date", claim: "Finish in seven days", quote: "in seven days" },
    ],
  };
}
