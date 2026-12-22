const searches = new Map([
  ["cloud", ["클라우드", "네트워크시스템"]],
  ["physical", ["로봇연구원", "로봇"]],
  ["generative", ["인공지능", "소프트웨어개발자"]],
  ["xr", ["가상현실", "게임프로그래머"]],
  ["security", ["정보보호", "정보보안"]],
  ["industry", ["산업공학", "생산관리"]],
  ["fusion", ["빅데이터", "데이터"]],
]);

const cleanText = (value) => typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";

module.exports = async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ code: "method-not-allowed" });
  }

  const params = new URL(request.url, "http://localhost").searchParams;
  const terms = searches.get(params.get("track"));
  if (!terms || params.size !== 1) return response.status(400).json({ code: "invalid-track" });
  const key = process.env.CAREERNET_API_KEY?.trim();
  if (!key) return response.status(503).json({ code: "missing-key" });

  try {
    let jobs = [];
    for (const term of terms) {
      const url = new URL("https://www.career.go.kr/cnet/front/openapi/jobs.json");
      url.search = new URLSearchParams({ apiKey: key, searchJobNm: term, pageIndex: "1" });
      const upstream = await fetch(url, { signal: AbortSignal.timeout(4500), redirect: "error" });
      if (!upstream.ok) throw new Error("CareerNet request failed");
      const data = await upstream.json();
      if (!Array.isArray(data.jobs)) throw new Error("Unexpected CareerNet response");
      jobs = data.jobs.flatMap((record) => {
        const id = String(record?.job_cd ?? "");
        const title = cleanText(record?.job_nm);
        if (!/^\d+$/.test(id) || !title) return [];
        return [{ id, title, description: cleanText(record.work).slice(0, 210) }];
      });
      if (jobs.length) break;
    }
    response.setHeader("Cache-Control", "public, max-age=300");
    response.setHeader("Vercel-CDN-Cache-Control", "public, max-age=3600, stale-while-revalidate=300");
    return response.status(200).json({ jobs: jobs.slice(0, 5) });
  } catch {
    return response.status(502).json({ code: "careernet-unavailable" });
  }
};
