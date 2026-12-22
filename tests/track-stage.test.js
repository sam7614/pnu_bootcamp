const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const appElement = { innerHTML: "" };
const context = {
  localStorage: { getItem: () => null, setItem: () => {} },
  document: {
    body: { classList: { toggle: () => {} } },
    getElementById: () => appElement,
    addEventListener: () => {}
  }
};
vm.runInNewContext(`${source}\nglobalThis.testing = {
  modules: MODULES, state, trackStageOwnModules, operationsProgress,
  operationsNewlyCompleted, renderOperationsTrackTable, completionStageInfo,
  filteredCompletionStudents, renderCompletionManagement, renderOperationsSummary,
  renderDashboardJourney, renderDashboard, rankCompletionTracks
};`, context);

const { modules, state, trackStageOwnModules, operationsProgress,
  operationsNewlyCompleted, renderOperationsTrackTable, completionStageInfo,
  filteredCompletionStudents, renderCompletionManagement, renderOperationsSummary,
  renderDashboardJourney, renderDashboard, rankCompletionTracks } = context.testing;

function fixture(trackId, completedIds) {
  return {
    id: "test-student",
    name: "테스트 학생",
    major: "정보컴퓨터공학",
    grade: 4,
    targetTrack: trackId,
    completedModules: completedIds,
    completedRecords: completedIds.map((moduleId) => {
      const stage = modules.find((item) => item.id === moduleId).stage;
      return { moduleId, year: stage === "초급" ? 2024 : stage === "중급" ? 2025 : 2026, semester: "1학기" };
    })
  };
}

test("초급·중급은 각 단계만으로 이수하고 고급은 세 단계를 모두 요구한다", () => {
  const basic = trackStageOwnModules("cloud", "초급").map((item) => item.id);
  const middle = trackStageOwnModules("cloud", "중급").map((item) => item.id);
  const advanced = trackStageOwnModules("cloud", "고급").map((item) => item.id);

  const advancedOnly = fixture("cloud", advanced);
  assert.equal(operationsProgress(advancedOnly, "고급").status, "progress");
  assert.ok(operationsProgress(advancedOnly, "고급").rate < 100);

  const basicAndAdvanced = fixture("cloud", [...basic, ...advanced]);
  assert.equal(operationsProgress(basicAndAdvanced, "초급").status, "completed");
  assert.equal(operationsProgress(basicAndAdvanced, "중급").status, "not-started");
  assert.equal(operationsProgress(basicAndAdvanced, "고급").status, "progress");

  const all = fixture("cloud", [...basic, ...middle, ...advanced]);
  assert.equal(operationsProgress(all, "중급").status, "completed");
  assert.equal(operationsProgress(all, "고급").status, "completed");
  assert.equal(operationsProgress(all, "고급").rate, 100);
});

test("고급 이수 연도는 세 단계 중 마지막 필수 과목 완료 시점이다", () => {
  const ids = ["초급", "중급", "고급"].flatMap((stage) =>
    trackStageOwnModules("cloud", stage).map((item) => item.id));
  const student = fixture("cloud", ids);

  state.dashboardYear = "2025";
  assert.equal(operationsProgress(student, "고급").status, "progress");
  assert.equal(operationsNewlyCompleted(student, "고급"), false);

  state.dashboardYear = "2026";
  assert.equal(operationsNewlyCompleted(student, "고급"), true);
  state.dashboardYear = "all";
});

test("융합AI 중급은 두 PBL을 기준으로 삼고 고급은 해당 없음으로 둔다", () => {
  const middle = trackStageOwnModules("fusion", "중급").map((item) => item.id);
  assert.deepEqual([...middle].sort(), ["pbl-analysis", "pbl-deep"]);
  assert.equal(operationsProgress(fixture("fusion", middle.slice(0, 1)), "중급").status, "progress");
  assert.equal(operationsProgress(fixture("fusion", middle), "중급").status, "completed");
  assert.equal(operationsProgress(fixture("fusion", middle), "고급"), null);
});

test("트랙별 현황 표가 단계별 이수와 미개설 단계를 구분한다", () => {
  const html = renderOperationsTrackTable([fixture("cloud", []), fixture("fusion", [])]);
  assert.match(html, /data-track="cloud" data-stage="초급" data-status="completed"/);
  assert.match(html, /data-track="cloud" data-stage="고급" data-status="completed"/);
  assert.match(html, /융합 AI/);
  assert.match(html, /해당 단계 과정 없음/);
});

test("고급 교과를 모두 마쳐도 초급·중급이 남으면 선행 미충족으로 표시한다", () => {
  const advanced = trackStageOwnModules("cloud", "고급").map((item) => item.id);
  const student = fixture("cloud", advanced);
  assert.equal(completionStageInfo(student, "고급").status, "blocked");
  assert.equal(completionStageInfo(student, "고급").label, "선행 미충족");
  assert.equal(completionStageInfo(student, "중급").status, "not-started");
});

test("관리 학생 지표는 트랙 전체 수료자가 아닌 등록 학생 수를 보여준다", () => {
  const html = renderOperationsSummary([fixture("cloud", []), fixture("fusion", [])]);
  assert.match(html, /관리 학생/);
  assert.match(html, /<strong>2<small>명<\/small><\/strong>/);
  assert.doesNotMatch(html, /전체 트랙 이수/);
});

test("수료 판정 화면은 학생을 10명씩 보여주고 단계 상태로 필터링한다", () => {
  const previous = state.students;
  state.students = Array.from({ length: 21 }, (_, index) => ({
    ...fixture("cloud", []), id: `test-${index}`, name: `학생${index}`
  }));
  state.completionSearch = "";
  state.completionTrack = "all";
  state.completionStage = "고급";
  state.completionStatus = "all";
  state.completionPage = 1;
  assert.equal((renderCompletionManagement().match(/data-action="completion-toggle"/g) || []).length, 10);
  state.completionPage = 3;
  assert.equal((renderCompletionManagement().match(/data-action="completion-toggle"/g) || []).length, 1);
  state.completionSearch = "학생20";
  assert.equal(filteredCompletionStudents().length, 1);
  state.completionStatus = "completed";
  assert.equal(filteredCompletionStudents().length, 0);
  state.students = previous;
  state.completionSearch = "";
  state.completionStatus = "all";
  state.completionPage = 1;
});

test("선택 학생 학습 경로는 고급 선행 미충족과 다음 이수 과정을 보여준다", () => {
  const previousStudents = state.students;
  const previousId = state.selectedStudentId;
  const advanced = trackStageOwnModules("cloud", "고급").map((item) => item.id);
  state.students = [fixture("cloud", advanced)];
  state.selectedStudentId = "test-student";
  const html = renderDashboardJourney();
  assert.match(html, /선행 미충족/);
  assert.match(html, /다음 이수/);
  assert.match(html, /data-action="dashboard-stage-detail" data-stage="고급"/);
  assert.match(html, /상담 레포트/);
  state.students = previousStudents;
  state.selectedStudentId = previousId;
});

test("첫 대시보드는 학생 경로와 상담 대상을 트랙 상세보다 먼저 배치한다", () => {
  const html = renderDashboard();
  assert.ok(html.indexOf("dashboard-journey") < html.indexOf("operations-worklist"));
  assert.ok(html.indexOf("operations-worklist") < html.indexOf("operations-track-panel"));
});

test("교수자 레포트는 관심 분야보다 필수 모듈 이수 근거를 우선한다", () => {
  const cloudRequired = ["초급", "중급", "고급"].flatMap((stage) => trackStageOwnModules("cloud", stage));
  const remaining = ["m-cloud-computing", "m-aiot-platform"];
  const student = {
    ...fixture("generative", cloudRequired.filter((item) => !remaining.includes(item.id)).map((item) => item.id)),
    major: "인공지능전공",
    interests: "생성형 자연어 멀티모달 딥러닝"
  };

  const [priority] = rankCompletionTracks(student);
  assert.equal(priority.track.id, "cloud");
  assert.equal(priority.count, cloudRequired.length - remaining.length);
  assert.deepEqual([...priority.pending].map((item) => item.id), remaining);
});

test("융합 AI 이수 가능성에 중급 필수 PBL이 반영된다", () => {
  const basic = trackStageOwnModules("fusion", "초급").map((item) => item.id);
  const ranking = rankCompletionTracks(fixture("fusion", [...basic, "pbl-deep"]));
  const fusion = ranking.find((item) => item.track.id === "fusion");
  assert.equal(fusion.count, basic.length + 1);
  assert.deepEqual([...fusion.pending].map((item) => item.id), ["pbl-analysis"]);
});
