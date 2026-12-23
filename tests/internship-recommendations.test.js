const { test } = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/internship-recommendations.js");

function officialPage(url, recruitment, isActive = true) {
  const data = { props: { pageProps: {
    recruitment: {
      addressKey: new URL(url).pathname.split("/").at(-1),
      companyName: "테스트 기업",
      title: "AI 인턴",
      status: "in_progress",
      employmentType: ["intern"],
      reception: { canSubmit: true },
      deadlineType: "until_filled",
      endAt: null,
      ...recruitment
    },
    jobPosting: { isActive }
  } } };
  return new Response(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`);
}

async function getRecommendations() {
  const response = {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(body) { return { code: this.code, ...body }; }
  };
  return handler({ method: "GET" }, response);
}

function emptyListing(url) {
  if (url.includes("/_backend/")) return Response.json({ results: [] });
  if (url.includes("/board/list")) return new Response('<form id="ModuleWorkingWorkList"></form>');
}

test("공식 페이지에서 접수 중인 인턴만 반환한다", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => emptyListing(url) || (url.includes("genon")
    ? officialPage(url, { jobLocations: [{ addressName: "부산 강서구" }, { addressName: "부산 강서구" }] })
    : officialPage(url, { status: "closed" }, false)));

  const response = await getRecommendations();
  assert.equal(response.code, 200);
  assert.equal(response.postings.length, 1);
  assert.match(response.postings[0].url, /genon\.ninehire\.site/);
  assert.equal(response.postings[0].organizer, "기업 직접 채용");
  assert.equal(response.postings[0].location, "부산 강서구");
  assert.equal(response.partial, false);
});

test("마감 시각이 지났거나 접수 상태를 확인할 수 없는 공고를 제외한다", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => emptyListing(url) || (url.includes("genon")
    ? officialPage(url, { deadlineType: "custom_deadline", endAt: "2020-01-01T00:00:00Z" })
    : new Response("<main>확인 불가</main>")));

  const response = await getRecommendations();
  assert.equal(response.code, 200);
  assert.deepEqual(response.postings, []);
  assert.equal(response.partial, true);
});

test("기업 채용 목록과 부산대 게시판의 새 공고를 찾아 공식 접수 상태를 다시 확인한다", async (t) => {
  const newEmployerUrl = "https://genon.ninehire.site/job_posting/newCloud";
  const newUniversityUrl = "https://company.ninehire.site/job_posting/newRobot";
  const closedUrl = "https://genon.ninehire.site/job_posting/nowClosed";
  const marketingUrl = "https://genon.ninehire.site/job_posting/marketing";
  const read = [];
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    read.push(url);
    if (url.includes("genon.ninehire.site/_backend/")) {
      const { searchParams } = new URL(url);
      assert.equal(searchParams.get("employmentType"), "intern");
      const internship = { companyId: searchParams.get("companyId"), employmentType: ["intern"], status: "in_progress", reception: { canSubmit: true } };
      return Response.json({ results: [
        { ...internship, addressKey: "newCloud", title: "클라우드 개발 인턴" },
        { ...internship, addressKey: "nowClosed", title: "AI 개발 인턴" },
        { ...internship, addressKey: "marketing", title: "마케팅 인턴" },
        { ...internship, addressKey: "wrongType", title: "AI 개발자", employmentType: ["full_time"] }
      ] });
    }
    if (url.includes("/board/list")) return new Response(
      '<form id="ModuleWorkingWorkList"><li class="tbody"><span class="status"><em>모집중</em></span>' +
      '<a href="/ko/recruit/board/view/1234">로봇 인턴</a></li></form>'
    );
    if (url.endsWith("/board/view/1234")) return new Response(
      '<a href="' + newEmployerUrl + '?utm_source=pnu">중복 공고</a>' +
      '<a href="' + newUniversityUrl + '">지원</a>' +
      '<a href="https://unrelated.example/job_posting/newOther">외부 링크</a>'
    );
    if (url === newEmployerUrl) return officialPage(url, { title: "클라우드 개발 인턴", jobTask: { title: "클라우드 인프라" } });
    if (url === newUniversityUrl) return officialPage(url, { title: "로봇 제어 인턴" });
    if (url === closedUrl) return officialPage(url, { reception: { canSubmit: false } });
    return emptyListing(url) || new Response("", { status: 404 });
  });

  const response = await getRecommendations();
  assert.equal(response.code, 200);
  assert.equal(response.partial, false);
  assert.deepEqual(response.postings.map(({ url, trackIds }) => ({ url, trackIds })), [
    { url: newEmployerUrl, trackIds: ["cloud"] },
    { url: newUniversityUrl, trackIds: ["physical"] }
  ]);
  assert.equal(read.filter((url) => url === newEmployerUrl).length, 1);
  assert.ok(read.includes(closedUrl));
  assert.ok(!read.includes(marketingUrl));
  assert.ok(!read.some((url) => /wrongType|unrelated\.example/.test(url)));
  const before = fetch.mock.callCount();
  await getRecommendations();
  assert.equal(fetch.mock.callCount(), before * 2);
});
