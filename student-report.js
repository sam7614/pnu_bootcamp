const StudentReport = (() => {
  const gmailScope = "https://www.googleapis.com/auth/gmail.send";
  const encoder = new TextEncoder();
  const subject = "부트캠프 학생 추천 레포트";
  const attachmentName = "student-recommendation.pdf";
  let googleClientScript;

  function makePdf({ student, priority, activities, guidance, stages, internships, internshipAlternatives = [], internshipMessage, employment }) {
    const { jsPDF } = window.jspdf;
    const canvas = document.createElement("canvas");
    canvas.width = 1240;
    canvas.height = 1754;
    const ctx = canvas.getContext("2d");
    const font = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif';
    const ink = "#27231e";
    const muted = "#63554a";
    const left = 72;
    const width = 1096;
    const next = priority.pending[0];
    const footerY = 1674;
    const activityRowHeight = 70;
    const recommendationHeight = 174;
    const recommendationTopOffset = 17;
    const extraColumns = 3;
    const extraRowHeight = 40;
    const compactSections = [
      {
        title: "추가 인턴 추천 · 접수 확인",
        items: internshipAlternatives.map(({ company, title, deadline, url }) => ({ title: `${company} · ${title}`, details: deadline, url }))
      },
      {
        title: "추가 취업 추천 · 커리어넷",
        items: (employment.alternatives || []).map(({ title, description, url }) => ({ title, details: description, url }))
      }
    ].filter(({ items }) => items.length).map((section) => ({
      ...section,
      height: 34 + Math.ceil(section.items.length / extraColumns) * extraRowHeight
    }));
    const extraHeight = compactSections.reduce((height, section) => height + section.height, 0);

    function box(x, y, w, height, color, radius = 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, height, radius);
      ctx.fill();
    }

    function text(value, x, y, size, { color = ink, weight = 400, maxWidth = width } = {}) {
      ctx.font = `${weight} ${size}px ${font}`;
      ctx.fillStyle = color;
      const characters = Array.from(String(value));
      let length = characters.length;
      if (ctx.measureText(value).width > maxWidth) {
        let start = 0;
        while (start < length) {
          const middle = Math.ceil((start + length) / 2);
          if (ctx.measureText(characters.slice(0, middle).join("") + "…").width <= maxWidth) start = middle;
          else length = middle - 1;
        }
        ctx.fillText(characters.slice(0, length).join("") + "…", x, y);
      } else {
        ctx.fillText(value, x, y);
      }
    }

    function wrapGuidance(value, size) {
      ctx.font = `400 ${size}px ${font}`;
      return value.trim().split(/\r?\n/).flatMap((paragraph) => {
        const lines = [];
        let line = "";
        for (const character of paragraph) {
          if (line && ctx.measureText(line + character).width > width) {
            const lastSpace = line.lastIndexOf(" ");
            const breakAt = lastSpace > 0 ? lastSpace : line.length;
            lines.push(line.slice(0, breakAt).trimEnd());
            line = line.slice(breakAt).trimStart();
          }
          if (line && ctx.measureText(line + character).width > width) {
            lines.push(line);
            line = "";
          }
          line += character;
        }
        return [...lines, line.trimEnd()];
      });
    }

    box(0, 0, canvas.width, canvas.height, "#fcf8f1");
    box(0, 0, canvas.width, 16, "#18796b");
    text("부산대학교 AI 부트캠프", left, 84, 24, { weight: 700, color: "#176658" });
    text("학생 추천 레포트", left, 152, 62, { weight: 700 });
    text(`${student.name} 학생 · ${student.major} · ${student.grade}학년`, left, 202, 29, { color: muted });

    box(left, 241, width, 286, "#155b50", 24);
    text(priority.count ? "우선 추천 트랙" : "우선 탐색 트랙", 112, 295, 25, { color: "#d1f1e7", weight: 700 });
    text(priority.track.name, 112, 358, 49, { color: "#fff", weight: 700, maxWidth: 740 });
    text(`필수 모듈 ${priority.count}/${priority.total}개 이수 · ${priority.pending.length}개 남음`, 112, 410, 27, { color: "#fff", maxWidth: 740 });
    text(next ? `우선 확인할 과정 · ${next.title} (${next.stage})` : "필수 모듈 이수 완료 · 공식 수료 신청 요건 확인", 112, 479, 25, { color: "#fff", weight: 700, maxWidth: 740 });
    ctx.lineWidth = 12;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#518d81";
    ctx.beginPath();
    ctx.arc(1003, 384, 83, 0, 2 * Math.PI);
    ctx.stroke();
    if (priority.progress > 0) {
      ctx.strokeStyle = "#acf0d6";
      ctx.beginPath();
      ctx.arc(1003, 384, 83, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * priority.progress);
      ctx.stroke();
    }
    ctx.textAlign = "center";
    text(`${priority.rate}%`, 1003, 393, 47, { color: "#fff", weight: 700 });
    text("필수 모듈 이수", 1003, 426, 18, { color: "#d1f1e7" });
    ctx.textAlign = "left";

    stages.forEach(({ stage, count, total }, index) => {
      const x = left + index * 369;
      box(x, 550, 358, 103, "#edf1e8", 12);
      text(stage, x + 18, 585, 23, { weight: 700 });
      ctx.textAlign = "right";
      text(total ? `${count}/${total}개` : "해당 없음", x + 340, 585, 21, { color: muted });
      ctx.textAlign = "left";
      box(x + 18, 615, 322, 10, "#d6dfd4", 5);
      if (count) box(x + 18, 615, 322 * count / total, 10, "#18796b", 5);
    });

    let y = 688;
    if (guidance.trim()) {
      text("교수자 안내", left, 702, 32, { weight: 700 });
      const guidanceStart = 745;
      const remainingHeight = 22 + 39 + activities.length * activityRowHeight + 14 + recommendationHeight - recommendationTopOffset + extraHeight;
      const guidanceSpace = footerY - 24 - remainingHeight - guidanceStart;
      const layout = [23, 21, 19].map((size) => ({
        size,
        lines: wrapGuidance(guidance, size),
        lineHeight: size + 8
      })).find(({ lines, lineHeight }) => lines.length * lineHeight <= guidanceSpace);
      if (!layout) throw new RangeError("PDF를 한 장으로 만들 수 있도록 교수자 안내를 줄여 주세요.");
      y = guidanceStart;
      for (const line of layout.lines) {
        text(line, left, y, layout.size);
        y += layout.lineHeight;
      }
    }

    y += 22;
    text("비교과 추천", left, y, 32, { weight: 700 });
    y += 39;
    const reportLinks = [];
    for (const activity of activities) {
      text(`${activity.title} ↗`, left, y, 23, { color: "#176658", weight: 700 });
      reportLinks.push({ url: activity.url, top: y - 23, width: ctx.measureText(`${activity.title} ↗`).width });
      text(activity.description, left, y + 24, 21);
      text(activity.schedule, left, y + 46, 19, { color: muted });
      y += activityRowHeight;
    }

    y += 14;
    box(left, y - recommendationTopOffset, 727, recommendationHeight, "#f1e9dc", 12);
    text("인턴 추천 · 접수 확인", left + 20, y + 17, 25, { weight: 700 });
    if (!internships.length) {
      text(internshipMessage, left + 20, y + 57, 20, { maxWidth: 687 });
    }
    internships.forEach((item, index) => {
      const row = y + 47 + index * 40;
      const title = `${item.company} · ${item.title} ↗`;
      text(title, left + 20, row, 21, { color: "#176658", weight: 700, maxWidth: 687 });
      reportLinks.push({ url: item.url, top: row - 21, x: left + 20, width: Math.min(ctx.measureText(title).width, 687) });
      text(`${item.trackName} · ${item.deadline}`, left + 20, row + 20, 17, { color: muted, maxWidth: 687 });
    });

    const employmentX = left + 743;
    box(employmentX, y - recommendationTopOffset, 353, recommendationHeight, "#f1e9dc", 12);
    text(employment.title, employmentX + 20, y + 17, 25, { weight: 700 });
    const occupationLinks = employment.jobs.length ? employment.jobs.slice(0, 3) :
      [{ title: "커리어넷 직업백과", url: employment.source }];
    occupationLinks.forEach((item, index) => {
      const row = y + 54 + index * 29;
      const title = `${item.title} ↗`;
      text(title, employmentX + 20, row, 19, { color: "#176658", weight: 700, maxWidth: 313 });
      reportLinks.push({ url: item.url, top: row - 19, x: employmentX + 20, width: Math.min(ctx.measureText(title).width, 313) });
    });

    let extraTop = y + recommendationHeight - recommendationTopOffset;
    const columnGap = 16;
    const columnWidth = (width - (extraColumns - 1) * columnGap) / extraColumns;
    for (const section of compactSections) {
      text(section.title, left, extraTop + 25, 21, { weight: 700 });
      section.items.forEach((item, index) => {
        const x = left + (index % extraColumns) * (columnWidth + columnGap);
        const row = extraTop + 50 + Math.floor(index / extraColumns) * extraRowHeight;
        const title = `${item.title} ↗`;
        text(title, x, row, 19, { color: "#176658", weight: 700, maxWidth: columnWidth });
        reportLinks.push({ url: item.url, top: row - 19, x, width: Math.min(ctx.measureText(title).width, columnWidth) });
        text(item.details, x, row + 19, 17, { color: muted, maxWidth: columnWidth });
      });
      extraTop += section.height;
    }

    box(left, footerY, width, 2, "#d8cbb9");
    ctx.textAlign = "right";
    text("1 / 1", left + width, 1710, 17, { color: muted });

    const doc = new jsPDF({ format: "a4", unit: "mm", compress: true });
    doc.setProperties({ title: "PNU Bootcamp Student Recommendation" });
    doc.addImage(canvas.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, 210, 297);
    for (const link of reportLinks) {
      doc.link((link.x ?? left) * 210 / canvas.width, link.top * 297 / canvas.height, Math.min(link.width, width) * 210 / canvas.width, 5, { url: link.url });
    }
    return doc.output("blob");
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  function encodeBase64(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return btoa(binary);
  }

  function mimeBase64(bytes) {
    return encodeBase64(bytes).match(/.{1,76}/g)?.join("\r\n") || "";
  }

  async function message({ recipient, body, pdf, draft }) {
    if (!/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*$/i.test(recipient)) {
      throw new Error("받는 학생의 이메일 주소를 확인하세요.");
    }
    const boundary = `pnu-report-${crypto.getRandomValues(new Uint32Array(4)).join("-")}`;
    const headers = [
      `To: ${recipient}`,
      `Subject: =?UTF-8?B?${encodeBase64(encoder.encode(subject))}?=`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/mixed; boundary="${boundary}"`
    ];
    if (draft) headers.push("X-Unsent: 1");
    return [
      ...headers, "",
      `--${boundary}`,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64", "",
      mimeBase64(encoder.encode(body.replace(/\r?\n/g, "\r\n"))),
      `--${boundary}`,
      `Content-Type: application/pdf; name="${attachmentName}"`,
      `Content-Disposition: attachment; filename="${attachmentName}"`,
      "Content-Transfer-Encoding: base64", "",
      mimeBase64(new Uint8Array(await pdf.arrayBuffer())),
      `--${boundary}--`, ""
    ].join("\r\n");
  }

  function gmailClientId() {
    if (!window.isSecureContext || !/^https?:$/.test(location.protocol)) return "";
    return document.querySelector('meta[name="pnu-gmail-client-id"]')?.content.trim() || "";
  }

  function prepareGmail() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    googleClientScript ||= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        googleClientScript = undefined;
        reject(new Error("Google 로그인 서비스를 불러오지 못했습니다."));
      };
      document.head.append(script);
    });
    return googleClientScript;
  }

  function requestGmailToken() {
    return new Promise((resolve, reject) => {
      const oauth = window.google.accounts.oauth2;
      const client = oauth.initTokenClient({
        client_id: gmailClientId(),
        scope: gmailScope,
        include_granted_scopes: false,
        callback: (response) => {
          if (response.access_token && oauth.hasGrantedAllScopes(response, gmailScope)) resolve(response.access_token);
          else reject(new Error("Gmail 발송 권한을 승인해야 메일을 보낼 수 있습니다."));
        },
        error_callback: () => reject(new Error("Google 로그인이 완료되지 않았습니다."))
      });
      client.requestAccessToken({ prompt: "select_account" });
    });
  }

  async function sendGmail(token, options) {
    const mime = await message(options);
    const raw = encodeBase64(encoder.encode(mime)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    let response;
    try {
      response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw }),
        signal: AbortSignal.timeout(30_000)
      });
    } catch {
      throw new Error("발송 결과를 확인할 수 없습니다. 다시 보내기 전에 보낸편지함을 확인하세요.");
    }
    if (!response.ok) {
      throw new Error(response.status >= 500 ?
        "발송 결과를 확인할 수 없습니다. 다시 보내기 전에 보낸편지함을 확인하세요." :
        "Gmail이 발송 요청을 처리하지 못했습니다. 발신 계정 권한과 받는 주소를 확인하세요.");
    }
  }

  return { makePdf, download, message, gmailClientId, prepareGmail, requestGmailToken, sendGmail };
})();
