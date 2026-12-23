const searches = new Map([
  ["cloud", ["클라우드", "네트워크시스템", "시스템관리", "데이터베이스"]],
  ["physical", ["로봇연구원", "로봇", "자동화", "기계공학"]],
  ["generative", ["인공지능", "소프트웨어개발자", "자연어처리", "데이터분석"]],
  ["xr", ["가상현실", "게임프로그래머", "컴퓨터그래픽", "게임개발"]],
  ["security", ["정보보호", "정보보안", "디지털포렌식", "네트워크"]],
  ["industry", ["산업공학", "생산관리", "품질관리", "물류"]],
  ["fusion", ["빅데이터", "데이터", "데이터분석", "통계"]],
]);

const cleanText = (value) => typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";

async function fetchJobs(term, key) {
  const url = new URL("https://www.career.go.kr/cnet/front/openapi/jobs.json");
  url.search = new URLSearchParams({ apiKey: key, searchJobNm: term, pageIndex: "1" });
  const upstream = await fetch(url, { signal: AbortSignal.timeout(4500), redirect: "error" });
  if (!upstream.ok) throw new Error("CareerNet request failed");
  const data = await upstream.json();
  if (!Array.isArray(data.jobs)) throw new Error("Unexpected CareerNet response");
  return data.jobs.flatMap((record) => {
    const id = String(record?.job_cd ?? "");
    const title = cleanText(record?.job_nm);
    if (!/^\d+$/.test(id) || !title) return [];
    return [{ id, title, description: cleanText(record.work).slice(0, 210) }];
  });
}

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

  const results = await Promise.allSettled(terms.map((term) => fetchJobs(term, key)));
  const jobs = new Map();
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    for (const job of result.value) {
      if (!jobs.has(job.id)) jobs.set(job.id, job);
    }
  }
  if (!jobs.size && results.some((result) => result.status === "rejected")) {
    return response.status(502).json({ code: "careernet-unavailable" });
  }
  response.setHeader("Cache-Control", "public, max-age=300");
  response.setHeader("Vercel-CDN-Cache-Control", "public, max-age=3600, stale-while-revalidate=300");
  return response.status(200).json({ jobs: [...jobs.values()].slice(0, 9) });
};
