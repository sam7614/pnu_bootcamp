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

test("공식 페이지에서 접수 중인 인턴만 반환한다", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => url.includes("genon")
    ? officialPage(url)
    : officialPage(url, { status: "closed" }, false));

  const response = await getRecommendations();
  assert.equal(response.code, 200);
  assert.equal(response.postings.length, 1);
  assert.match(response.postings[0].url, /genon\.ninehire\.site/);
});

test("마감 시각이 지났거나 접수 상태를 확인할 수 없는 공고를 제외한다", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => url.includes("genon")
    ? officialPage(url, { deadlineType: "custom_deadline", endAt: "2020-01-01T00:00:00Z" })
    : new Response("<main>확인 불가</main>"));

  const response = await getRecommendations();
  assert.equal(response.code, 200);
  assert.deepEqual(response.postings, []);
  assert.equal(response.partial, true);
});
