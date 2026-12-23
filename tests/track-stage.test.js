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
  renderDashboardJourney, renderDashboard, renderDashboardTrackChart, renderDashboardFilters, rankCompletionTracks,
  normalizeStudent, renderTrackApplication, trackById, careerTracks,
  careerResults, careerRecommendations, renderCareerResults, internshipRecommendations, renderInternshipResults, studentReportData
};`, context);

const { modules, state, trackStageOwnModules, operationsProgress,
  operationsNewlyCompleted, renderOperationsTrackTable, completionStageInfo,
  filteredCompletionStudents, renderCompletionManagement, renderOperationsSummary,
  renderDashboardJourney, renderDashboard, renderDashboardTrackChart, renderDashboardFilters, rankCompletionTracks,
  normalizeStudent, renderTrackApplication, trackById, careerTracks,
  careerResults, careerRecommendations, renderCareerResults, internshipRecommendations, renderInternshipResults, studentReportData } = context.testing;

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

test("교수자 안내는 3·4학년에게 이수한 과목과 연결해 다음 수강, 몰입형 수업, 인턴과정을 권한다", () => {
  const next = "m-cloud-computing";
  const completed = modules.filter((course) => course.type === "교과형" && course.trackIds.includes("cloud") && course.id !== next);
  for (const grade of [3, 4]) {
    const student = { ...fixture("cloud", completed.map((course) => course.id)), name: "상준", grade };
    const { guidance } = studentReportData(student);
    assert.match(guidance, /^상준학생, /);
    assert.match(guidance, /‘(?:컴퓨터네트워크|양자컴퓨팅및정보의기초)’에서 배운 내용을 클라우드 AI 트랙으로/);
    assert.match(guidance, /‘클라우드컴퓨팅’ 수강/);
    assert.match(guidance, /몰입형 ‘클라우드 AI PBL’/);
    assert.match(guidance, /3·4학년인 지금.*인턴.*현장 경험/);
    assert.match(guidance, /이수한 과목과 트랙을 바탕으로 ㈜우리아이티의 정보시스템 설치·구축 실습 사례/);
    assert.match(guidance, /포트폴리오에 내 이야기.*꼭 추천하고 싶어\.$/);
  }
});

test("이수 기록이 없는 저학년에게 준비를 권하고 직접 작성한 교수자 안내를 사용한다", () => {
  const student = { ...fixture("cloud", []), grade: 2 };
  const { guidance } = studentReportData(student);
  assert.match(guidance, /3·4학년 때 인턴에 도전할 수 있도록 지금부터 준비/);
  assert.match(guidance, /앞으로 배울 내용과 연결해/);
  for (const advisorGuidance of ["학생과 상의한 수강 계획을 먼저 확인해요.", ""]) {
    assert.equal(studentReportData({ ...student, advisorGuidance }).guidance, advisorGuidance);
  }
});

test("가져온 신청 자료는 표시하되 실제 이수나 목표 트랙으로 추정하지 않는다", () => {
  const approved = normalizeStudent({
    ...fixture("cloud", []),
    trackApplication: {
      status: "이수 승인",
      trackName: "클라우드 AI",
      plannedCourses: ["인공지능개론", "<과목명>"],
      approvedProgramHistory: "클라우드 AI PBL"
    }
  });
  const markup = renderTrackApplication(approved.trackApplication);
  assert.match(markup, /이수 승인/);
  assert.match(markup, /인공지능개론, &lt;과목명&gt;/);
  assert.match(markup, /클라우드 AI PBL/);
  assert.equal(approved.pblApplications.length, 0);
  assert.equal(operationsProgress(approved, "초급").count, 0);

  const unassigned = fixture("unassigned", []);
  assert.equal(trackById(unassigned.targetTrack).name, "미지정");
  assert.equal(operationsProgress(unassigned, "초급"), null);
});

test("교과목 선택에서 확인된 별칭만 앱 과목명에 연결하고 엑셀 표기를 보존한다", () => {
  const markup = renderTrackApplication({
    status: "이수 중",
    selectedCourses: ["AI활용과지역사회문제해결", "NVIDIA 딥러닝 PBL"],
    plannedCourses: ["멀티모달 딥러닝", "피지컬 AI PBL"],
    recognizedCourses: ["스마트제조", "자연어처리", "임베디드시스템", "NVIDIA 딥러닝 PBL 연구"]
  });
  assert.match(markup, /AI활용지역사회 문제해결 \(엑셀: AI활용과지역사회문제해결\)/);
  assert.match(markup, /딥러닝 PBL \(엑셀: NVIDIA 딥러닝 PBL\)/);
  assert.match(markup, /멀티모달러닝 \(엑셀: 멀티모달 딥러닝\), 피지컬 AI PBL/);
  assert.match(markup, /스마트제조, 자연어처리, 임베디드시스템, NVIDIA 딥러닝 PBL 연구/);
});

test("목표 트랙이 미지정이면 가장 적합한 트랙으로 취업 추천을 조회한다", () => {
  const cloud = trackById("cloud");
  const industry = trackById("industry");
  const ranking = [{ track: industry, count: 0 }, { track: cloud, count: 0 }];

  assert.deepEqual(Array.from(careerTracks(fixture("unassigned", []), ranking)), [industry]);
  assert.deepEqual(Array.from(careerTracks(fixture("cloud", []), ranking)), [cloud]);

  ranking[0].count = 1;
  assert.deepEqual(Array.from(careerTracks(fixture("cloud", []), ranking)), [industry]);
});

test("대표 취업 추천 아래에 중복 없이 추가 직업을 최대 6개 표시한다", () => {
  const tracks = ["cloud", "physical", "industry"].map(trackById);
  const fixtureJobs = (ids) => ids.map((id) => ({ id: String(id), title: `테스트 직업 ${id}`, description: "직업 설명" }));
  const listings = [[1, 2, 3, 4, 9, 10, 11], [1, 2, 5, 6], [1, 2, 3, 7, 8]];

  try {
    tracks.forEach((track, index) => {
      careerResults.set(track.id, { status: "ready", jobs: fixtureJobs(listings[index]) });
    });
    careerResults.get("physical").jobs.unshift({ id: "12", title: "테스트 직업 1", description: "같은 직업명" });
    const student = fixture("cloud", []);
    const ranked = tracks.map((track) => ({ track, count: 1 }));
    const recommendations = careerRecommendations(student, ranked);
    assert.deepEqual(Array.from(recommendations.jobs, (job) => job.id), ["1", "2", "3"]);
    assert.deepEqual(Array.from(recommendations.alternatives, (job) => job.id), ["4", "5", "7", "9", "6", "8"]);
    const additionalMarkup = renderCareerResults(recommendations).split('aria-label="추가 취업 추천"')[1];
    assert.match(additionalMarkup, /<span title="직업 설명">직업 설명<\/span>/);
    assert.equal(careerRecommendations(student, []).alternatives.length, 6);
  } finally {
    careerResults.clear();
  }
});

test("취업 추천은 직업과 연결된 기업의 공식 페이지를 사용한다", () => {
  careerResults.set("cloud", { status: "ready", jobs: [
    { id: "430", title: "네트워크엔지니어" },
    { id: "435", title: "정보보호전문가" },
    { id: "467", title: "의료정보시스템개발자" },
    { id: "99", title: "기타 직업" }
  ] });
  try {
    const employment = careerRecommendations(fixture("cloud", []), []);
    assert.equal(employment.jobs[0].company, "네이버클라우드");
    assert.deepEqual(Array.from(employment.alternatives, (job) => job.company), ["안랩", "이지케어텍", "네이버클라우드"]);
    const markup = renderCareerResults(employment);
    assert.match(markup, /href="https:\/\/recruit\.navercloudcorp\.com\/rcrt\/list\.do\?lang=ko"/);
    assert.match(markup, /href="https:\/\/ahnlab\.recruiter\.co\.kr\/career\/Recruit"/);
    assert.match(markup, /트랙 관련 기업 · 네이버클라우드 채용/);
    assert.doesNotMatch(markup, /career\.go\.kr/);
  } finally {
    careerResults.clear();
  }
});

test("대시보드와 수료 판정에서 2026~2030 사업 연도를 선택할 수 있다", () => {
  const expectedLabels = ["전체 연도", "2026년 (1차년도)", "2027년 (2차년도)", "2028년 (3차년도)", "2029년 (4차년도)", "2030년 (5차년도)"];
  for (const [markup, selectId] of [
    [renderDashboardFilters(), "dashboard-year-filter"],
    [renderCompletionManagement(), "completion-year-filter"]
  ]) {
    const filter = markup.split(`id="${selectId}"`)[1].split("</select>")[0];
    assert.deepEqual(Array.from(filter.matchAll(/<option\b[^>]*>(.*?)<\/option>/g), (match) => match[1]), expectedLabels);
  }
});

test("인턴과정 추천은 목표 트랙을 우선하고 탐색 과정으로 9개를 채운다", () => {
  const completedTrack = [{ track: trackById("fusion"), count: 3 }];
  for (const trackId of ["cloud", "physical", "generative", "xr", "security", "industry", "fusion", "unassigned"]) {
    const recommendations = internshipRecommendations(fixture(trackId, []), completedTrack);
    assert.equal(recommendations.internships.length, 3);
    assert.equal(recommendations.internshipAlternatives.length, 6);
    const programs = [...recommendations.internships, ...recommendations.internshipAlternatives];
    const expectedTrack = trackId === "unassigned" ? "fusion" : trackId;
    assert.ok(programs[0].trackIds.includes(expectedTrack));
    assert.equal(programs[0].trackName, trackById(expectedTrack).name);
    assert.equal(new Set(programs.map((item) => `${item.company}|${item.programName}`)).size, 9);
    const firstExploration = programs.findIndex((item) => !item.related);
    assert.ok(firstExploration > 0);
    assert.ok(programs.slice(firstExploration).every((item) => !item.related));
    const markup = renderInternshipResults(recommendations);
    assert.match(markup, /탐색 과정/);
    assert.match(markup, /<dt>기업명<\/dt>[\s\S]*?<dt>프로그램<\/dt>[\s\S]*?<dt>주관<\/dt>/);
    assert.doesNotMatch(markup, /접수 중|접수 마감/);
    assert.doesNotMatch(markup, /추가 인턴과정 \d+개/);
    const [featured, additional] = markup.split('<ul class="advisor-activities advisor-recommendation-alternatives" aria-label="추가 인턴과정">');
    assert.equal(Array.from(featured.matchAll(/class="advisor-activity advisor-internship"/g)).length, 3);
    assert.match(featured, /<dt>실습 내용<\/dt>[\s\S]*?<dt>참여 대상<\/dt>/);
    assert.doesNotMatch(featured, /class="badge-row"|트랙 연계|탐색 과정/);
    assert.equal(Array.from(additional.matchAll(/class="internship-alternative"/g)).length, 6);
    assert.equal(Array.from(additional.matchAll(/class="internship-alternative-summary">[^<]+<\/p>/g)).length, 6);
    assert.doesNotMatch(additional, /<dl\b/);
  }
});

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

test("기존 AI 스프린트 교과 이수 기록을 중급 단계에서 반영한다", () => {
  const sprint = modules.find((item) => item.id === "m-ai-sprint");
  assert.equal(sprint.type, "교과형");
  assert.equal(sprint.stage, "중급");
  assert.equal(modules.find((item) => item.id === "pbl-ai-sprint").stage, "중급형");

  const student = {
    ...fixture("cloud", [sprint.id]),
    completedRecords: [{ moduleId: sprint.id, year: 2024, semester: "2학기" }]
  };
  assert.equal(operationsProgress(student, "초급").count, 0);
  assert.equal(operationsProgress(student, "중급").count, 1);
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

test("대시보드 그래프가 트랙 등록 인원과 선택 단계의 기간별 수료 인원을 보여준다", (t) => {
  const previous = { dashboardFocus: state.dashboardFocus, dashboardYear: state.dashboardYear };
  t.after(() => Object.assign(state, previous));

  const basic = trackStageOwnModules("cloud", "초급").map((item) => item.id);
  const middle = trackStageOwnModules("cloud", "중급").map((item) => item.id);
  const advanced = trackStageOwnModules("cloud", "고급").map((item) => item.id);
  const students = [
    fixture("cloud", [...basic, ...middle, ...advanced]),
    fixture("cloud", [...basic, ...middle]),
    fixture("cloud", basic),
    fixture("fusion", [])
  ];

  state.dashboardFocus = null;
  state.dashboardYear = "all";
  const overall = renderDashboardTrackChart(students);
  assert.match(overall, /트랙 전체 현황/);
  assert.match(overall, /클라우드 AI 등록 학생 3명/);
  assert.doesNotMatch(overall, /chart-pending/);

  for (const [stage, count] of [["초급", 3], ["중급", 2], ["고급", 1]]) {
    state.dashboardFocus = stage;
    const chart = renderDashboardTrackChart(students);
    assert.ok(chart.includes(`트랙별 ${stage} 수료`));
    assert.ok(chart.includes(`data-track="cloud" data-stage="${stage}"`));
    assert.ok(chart.includes(`클라우드 AI 3명 중 ${count}명 수료`));
  }
  assert.match(renderDashboardTrackChart(students), /data-track="fusion"[^\n]* disabled\s+aria-label="융합 AI 미개설"/);

  state.dashboardFocus = "중급";
  state.dashboardYear = "2026";
  const filtered = renderDashboardTrackChart(students);
  assert.match(filtered, /클라우드 AI 3명 중 0명 수료/);
  assert.match(filtered, /기간 내 수료 인원/);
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
