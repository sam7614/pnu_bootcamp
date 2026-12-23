const postings = [
  {
    url: "https://genon.ninehire.site/job_posting/uIRXtx5v",
    trackIds: ["generative", "cloud", "fusion"],
    description: "생성형 AI 플랫폼 운영과 LLM 에이전트 개발",
    eligibility: "학사 이상 · 2027년 2월 졸업예정자 지원 가능"
  },
  {
    url: "https://goodaiglobal.ninehire.site/job_posting/QHucpfDq",
    trackIds: ["generative", "industry", "cloud", "fusion"],
    description: "AI 업무 자동화 도구와 사내 웹서비스 개발",
    eligibility: "관련 분야 학사 이상(졸업 예정 포함) 또는 이에 준하는 개발 경험"
  }
];

async function confirmedPosting(posting) {
  const response = await fetch(posting.url, {
    signal: AbortSignal.timeout(4500),
    redirect: "error",
    headers: { "Cache-Control": "no-cache" }
  });
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error("Recruitment source unavailable");

  const html = await response.text();
  const source = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const page = JSON.parse(source || "null")?.props?.pageProps;
  const recruitment = page?.recruitment;
  if (!recruitment || recruitment.addressKey !== new URL(posting.url).pathname.split("/").at(-1)) {
    throw new Error("Unrecognized recruitment source");
  }
  if (recruitment.status !== "in_progress" || recruitment.closedAt || page.jobPosting?.isActive !== true) return null;

  const closesAt = recruitment.endAt;
  if (closesAt) {
    const deadline = Date.parse(closesAt);
    if (!Number.isFinite(deadline) || deadline <= Date.now()) return null;
  } else if (recruitment.deadlineType !== "until_filled") {
    return null;
  }

  const { companyName: company, title } = recruitment;
  if (typeof company !== "string" || !company.trim() || typeof title !== "string" || !title.trim()) return null;
  return { ...posting, company, title, closesAt };
}

module.exports = async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ code: "method-not-allowed" });
  }

  const results = await Promise.allSettled(postings.map(confirmedPosting));
  const checked = results.filter((item) => item.status === "fulfilled");
  if (!checked.length) return response.status(502).json({ code: "internship-check-unavailable" });

  return response.status(200).json({
    postings: checked.map((item) => item.value).filter(Boolean),
    partial: checked.length < results.length
  });
};
