const knownPostings = [
  {
    url: "https://genon.ninehire.site/job_posting/uIRXtx5v",
    trackIds: ["generative", "cloud", "fusion"],
    trainingFormat: "GenOS·LLM 프로젝트 실무 (6개월)",
    description: "생성형 AI 플랫폼 운영과 LLM 에이전트 개발",
    eligibility: "학사 이상 · 2027년 2월 졸업예정자 지원 가능"
  },
  {
    url: "https://goodaiglobal.ninehire.site/job_posting/QHucpfDq",
    trackIds: ["generative", "industry", "cloud", "fusion"],
    programName: "2027 글로벌 뷰티 인턴십 · AI 개발",
    trainingFormat: "AX센터 AI 개발 실무 (6개월)",
    description: "AI 업무 자동화 도구와 사내 웹서비스 개발",
    eligibility: "관련 분야 학사 이상(졸업 예정 포함) 또는 이에 준하는 개발 경험"
  }
];

const employerSources = [
  { site: "https://genon.ninehire.site", companyId: "a5555020-33cd-11f1-9800-5d0bf656e716" },
  { site: "https://goodaiglobal.ninehire.site", companyId: "ef335920-b8e7-11ee-9e21-df041bd1339f" }
];
const universitySite = "https://job.pusan.ac.kr";
const trackTerms = [
  ["physical", /로봇|로보틱스|임베디드|온디바이스|센서|자율주행|컴퓨터 비전|robot|embedded|\biot\b|computer vision/i],
  ["xr", /공간컴퓨팅|가상현실|확장현실|증강현실|그래픽스|\b(?:xr|ar|vr)\b|spatial computing/i],
  ["security", /보안|정보보호|cybersecurity|\bsecurity\b/i],
  ["cloud", /클라우드|데브옵스|백엔드|데이터 인프라|cloud|devops|backend|data engineer/i],
  ["generative", /생성형|거대언어모델|자연어|멀티모달|딥러닝|\b(?:llm|nlp)\b|generative|machine learning/i],
  ["industry", /스마트\s*팩토리|제조\s*(?:ai|데이터|자동화)|공정\s*(?:데이터|자동화)|industrial ai/i],
  ["fusion", /\bai\b|인공지능|데이터\s*(?:분석|과학)|머신러닝|소프트웨어|웹\s*개발|프론트엔드|풀스택|data (?:analyst|scien)|software|frontend|full[ -]?stack/i]
];

function fetchSource(url, signal) {
  return fetch(url, {
    signal,
    redirect: "error",
    headers: { "Cache-Control": "no-cache" }
  });
}

async function employerPostings({ site, companyId }, signal) {
  const query = new URLSearchParams({ companyId, employmentType: "intern", order: "created_at_desc", page: "1", countPerPage: "20" });
  const response = await fetchSource(site + "/_backend/identity-access/homepage/recruitments?" + query, signal);
  if (!response.ok) throw new Error("Employer list unavailable");
  const { results } = await response.json();
  if (!Array.isArray(results)) throw new Error("Unrecognized employer list");
  return results.filter((item) => item.companyId === companyId && /^[a-zA-Z0-9]+$/.test(item.addressKey || "") &&
    activeInternship(item) && matchingTracks(item).length)
    .map(({ addressKey }) => ({ url: site + "/job_posting/" + addressKey }));
}

async function universityPostings(signal) {
  const query = new URLSearchParams({ search: "인턴", search_type: "simple", except_past: "TRUE" });
  const response = await fetchSource(universitySite + "/ko/recruit/board/list?" + query, signal);
  if (!response.ok) throw new Error("University list unavailable");
  const html = await response.text();
  if (!html.includes('id="ModuleWorkingWorkList"')) throw new Error("Unrecognized university list");

  const details = [...html.matchAll(/<li class="tbody">([\s\S]*?)<\/li>/g)].flatMap(([, row]) => {
    if (!/<span class="status">\s*<em>\s*모집중\s*<\/em>/.test(row)) return [];
    const path = row.match(/href="(\/ko\/recruit\/board\/view\/\d+)"/)?.[1];
    return path ? [path] : [];
  }).slice(0, 10);
  const results = await Promise.allSettled(details.map(async (path) => {
    const page = await fetchSource(universitySite + path, signal);
    if (!page.ok) throw new Error("University posting unavailable");
    return [...(await page.text()).matchAll(/href="(https:\/\/[a-z0-9-]+\.ninehire\.site\/job_posting\/[a-z0-9]+)(?:[?#][^"]*)?"/gi)]
      .map(([, url]) => ({ url }));
  }));
  return {
    postings: results.flatMap((result) => result.status === "fulfilled" ? result.value : []),
    partial: results.some((result) => result.status === "rejected")
  };
}

function matchingTracks({ externalTitle, title, jobGroup, jobTask }) {
  const role = [externalTitle || title, jobTask?.title].filter(Boolean).join(" ");
  const matches = trackTerms.filter(([, pattern]) => pattern.test(role)).map(([track]) => track);
  return matches.length ? matches : jobGroup?.title === "IT개발·데이터" ? ["fusion"] : [];
}

function activeInternship(recruitment) {
  return recruitment.status === "in_progress" && !recruitment.closedAt && !recruitment.isSample &&
    recruitment.isListExposed !== false && recruitment.employmentType?.includes("intern") &&
    recruitment.reception?.canSubmit === true;
}

function postingKey({ url }) {
  return new URL(url).pathname.split("/").at(-1);
}

async function confirmedPosting(posting, signal) {
  const response = await fetchSource(posting.url, signal);
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error("Recruitment source unavailable");

  const html = await response.text();
  const source = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const page = JSON.parse(source || "null")?.props?.pageProps;
  const recruitment = page?.recruitment;
  if (!recruitment || recruitment.addressKey !== postingKey(posting)) {
    throw new Error("Unrecognized recruitment source");
  }
  if (!activeInternship(recruitment) || page.jobPosting?.isActive !== true) return null;

  const now = Date.now();
  const opensAt = recruitment.reception.startAt;
  if (opensAt && !(Date.parse(opensAt) <= now)) return null;
  const deadlines = [recruitment.endAt, recruitment.reception.endAt].filter(Boolean).map((date) => Date.parse(date));
  if (deadlines.some((deadline) => !(deadline > now))) return null;
  if (!deadlines.length && recruitment.deadlineType !== "until_filled") return null;

  const company = recruitment.companyName;
  const title = recruitment.externalTitle || recruitment.title;
  if (typeof company !== "string" || !company.trim() || typeof title !== "string" || !title.trim()) return null;
  const trackIds = posting.trackIds || matchingTracks(recruitment);
  if (!trackIds.length) return null;
  const description = posting.description || recruitment.jobTask?.title || "";
  const locations = Array.isArray(recruitment.jobLocations) ? recruitment.jobLocations : [];
  const location = [...new Set(locations.map((jobLocation) => jobLocation?.addressName || jobLocation?.placeName)
    .filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim()))].join(" · ");
  const closesAt = deadlines.length ? new Date(Math.min(...deadlines)).toISOString() : null;
  return { ...posting, trackIds, description, company, title, organizer: "기업 직접 채용", location, closesAt, createdAt: recruitment.createdAt };
}

module.exports = async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ code: "method-not-allowed" });
  }

  const signal = AbortSignal.timeout(6800);
  const discoverySignal = AbortSignal.timeout(4300);
  const sources = await Promise.allSettled([
    ...employerSources.map((source) => employerPostings(source, discoverySignal).then((postings) => ({ postings }))),
    universityPostings(discoverySignal)
  ]);
  const candidates = new Map(knownPostings.map((posting) => [postingKey(posting), posting]));
  for (const source of sources) {
    if (source.status !== "fulfilled") continue;
    for (const posting of source.value.postings) {
      const key = postingKey(posting);
      if (!candidates.has(key)) candidates.set(key, posting);
    }
  }
  const results = await Promise.allSettled([...candidates.values()].map((posting) => confirmedPosting(posting, signal)));
  const checked = results.filter((item) => item.status === "fulfilled");
  if (!checked.length) return response.status(502).json({ code: "internship-check-unavailable" });

  const postings = checked.map((item) => item.value).filter(Boolean)
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
    .map(({ createdAt, ...posting }) => posting);
  return response.status(200).json({
    postings,
    partial: checked.length < results.length || sources.some((source) => source.status === "rejected" || source.value.partial)
  });
};
