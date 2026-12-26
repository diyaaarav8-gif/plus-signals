// PLUS SIGNALS — OTCharts connection diagnostic.
// Requires Supabase Edge Function JWT verification (leave verify_jwt enabled).
// Required secret: OTCHARTS_API_KEY. Never return or log the key.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") {
    return Response.json({ error: "POST required" }, { status: 405, headers: cors });
  }

  const key = Deno.env.get("OTCHARTS_API_KEY");
  if (!key) {
    return Response.json(
      { connected: false, error: "OTCHARTS_API_KEY is not configured in Supabase." },
      { status: 503, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }

  const headers = { Authorization: `Bearer ${key}`, Accept: "application/json" };
  try {
    const [venuesResponse, usageResponse] = await Promise.all([
      fetch("https://otcharts.com/v1/venues", { headers }),
      fetch("https://otcharts.com/v1/usage", { headers }),
    ]);

    const venuesBody = await venuesResponse.json().catch(() => ({}));
    const usageBody = await usageResponse.json().catch(() => ({}));

    if (!venuesResponse.ok) {
      return Response.json({
        connected: false,
        stage: "authentication",
        providerStatus: venuesResponse.status,
        error: venuesBody?.error || "OTCharts rejected the API key.",
      }, { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
    }

    const venues = Array.isArray(venuesBody?.venues) ? venuesBody.venues : [];
    const pocket = venues.find((v: Record<string, unknown>) => v.id === "otc");
    const quotex = venues.find((v: Record<string, unknown>) => v.id === "quotex");

    return Response.json({
      connected: true,
      provider: "OTCharts",
      platformAccess: {
        pocket_option: { venue: "otc", available: pocket?.open === true },
        quotex: { venue: "quotex", available: quotex?.open === true },
      },
      plan: usageResponse.ok ? {
        name: usageBody?.planName || usageBody?.plan || "unknown",
        books: Array.isArray(usageBody?.books) ? usageBody.books : [],
        requestsRemaining: usageBody?.requests?.remaining ?? null,
        requestsQuota: usageBody?.requests?.quota ?? null,
        liveStreams: usageBody?.streams?.limit ?? null,
      } : null,
      note: "Read-only connection check. No signals are generated and no trades are placed.",
    }, { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (error) {
    return Response.json({
      connected: false,
      stage: "network",
      error: error instanceof Error ? error.message : "Could not reach OTCharts.",
    }, { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
