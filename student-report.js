const StudentReport = (() => {
  const gmailScope = "https://www.googleapis.com/auth/gmail.send";
  const encoder = new TextEncoder();
  const subject = "부트캠프 학생 추천 레포트";
  const attachmentName = "student-recommendation.pdf";
  let googleClientScript;

  function makePdf({ student, priority, activities, guidance, stages, internships, internshipAlternatives = [], internshipMessage, employment }) {
    const { jsPDF } = window.jspdf;
    const canvas = document.createElement("canvas");
    const pageWidth = 1240;
    const pageHeight = 1754;
    const scale = 2;
    canvas.width = pageWidth * scale;
    canvas.height = pageHeight * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.textBaseline = "top";
    const font = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif';
    const ink = "#27231e";
    const muted = "#63554a";
    const accent = "#176658";
    const rule = "#ddd5c8";
    const left = 72;
    const width = pageWidth - 2 * left;
    const next = priority.pending[0];
    const footerY = 1678;
    const dense = internshipAlternatives.length > 3 && (employment.alternatives || []).length > 3;
    const sectionGap = dense ? 18 : 24;
    const headingHeight = 43;
    const contentTop = dense ? 550 : 561;
    const occupationTitle = ({ title, company }) => company ? `${company} · ${title}` : title;
    const occupationLinks = employment.jobs.length ? employment.jobs.slice(0, 3) :
      [{ title: "커리어넷 직업백과", url: employment.source }];
    const occupationRowHeight = 46;
    const recommendationHeight = Math.max(136, 60 + internships.length * 49, 57 + occupationLinks.length * occupationRowHeight);
    const extraColumns = 3;
    const columnGap = 26;
    const columnWidth = (width - (extraColumns - 1) * columnGap) / extraColumns;
    const reportLinks = [];
    const compactSections = [
      {
        title: "추가 인턴 추천 · 접수 확인",
        rowHeight: 83,
        titleSize: 19,
        detailSize: 17,
        detailTop: 22,
        items: internshipAlternatives.map(({ company, programName, organizer, trainingFormat, deadline, url }) => ({
          title: `기업명 ${company}`,
          details: [`프로그램 ${programName}`, `주관 ${organizer} · ${deadline}`, `교육방식 ${trainingFormat}`],
          url
        }))
      },
      {
        title: "추가 취업 추천",
        rowHeight: 62,
        titleSize: 21,
        detailSize: 19,
        items: (employment.alternatives || []).map((job) => ({ title: occupationTitle(job), details: [job.description], url: job.url }))
      }
    ].filter(({ items }) => items.length).map((section) => ({
      ...section,
      height: headingHeight + Math.ceil(section.items.length / extraColumns) * section.rowHeight - 8
    }));
    const extraHeight = compactSections.reduce((height, section) => height + sectionGap + section.height, 0);

    function box(x, y, w, height, color, radius = 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, height, radius);
      ctx.fill();
    }

    function setFont(size, weight) {
      ctx.font = `${weight} ${size}px ${font}`;
      ctx.letterSpacing = weight === 400 ? "0.2px" : "0.1px";
    }

    function text(value, x, y, size, { color = ink, weight = 400, maxWidth = width, suffix = "" } = {}) {
      setFont(size, weight);
      ctx.fillStyle = color;
      let displayed = `${value ?? ""}${suffix}`;
      if (ctx.measureText(displayed).width > maxWidth) {
        const characters = Array.from(String(value ?? ""));
        const ending = `…${suffix}`;
        let start = 0;
        let length = characters.length;
        while (start < length) {
          const middle = Math.ceil((start + length) / 2);
          if (ctx.measureText(characters.slice(0, middle).join("") + ending).width <= maxWidth) start = middle;
          else length = middle - 1;
        }
        displayed = characters.slice(0, length).join("").trimEnd() + ending;
      }
      ctx.fillText(displayed, x, y);
      return ctx.measureText(displayed).width;
    }

    function linkText(value, url, x, y, size, maxWidth = width, caption = "") {
      const titleWidth = text(value, x, y, size, { color: accent, weight: 700, maxWidth, suffix: " ↗" });
      const captionWidth = caption ? text(caption, x, y + 23, 17, { color: muted, maxWidth }) : 0;
      reportLinks.push({ url, x, y, width: Math.max(titleWidth, captionWidth), height: caption ? 42 : size + 4 });
    }

    function wrapText(value, size, maxWidth = width) {
      setFont(size, 400);
      return value.trim().split(/\r?\n/).flatMap((paragraph) => {
        const lines = [];
        let line = "";
        for (const character of paragraph) {
          if (line && ctx.measureText(line + character).width > maxWidth) {
            const lastSpace = line.lastIndexOf(" ");
            const breakAt = lastSpace > 0 ? lastSpace : line.length;
            lines.push(line.slice(0, breakAt).trimEnd());
            line = line.slice(breakAt).trimStart();
          }
          if (line && ctx.measureText(line + character).width > maxWidth) {
            lines.push(line);
            line = "";
          }
          line += character;
        }
        return [...lines, line.trimEnd()];
      });
    }

    const activityRows = activities.map((activity) => {
      const lines = wrapText(activity.description, 22);
      const description = lines.length > 2 ? [lines[0], lines.slice(1).join(" ")] : lines;
      return { ...activity, description, height: (dense ? 51 : 55) + description.length * 27 };
    });
    const activityHeight = activityRows.reduce((height, row) => height + row.height, headingHeight);
    const guidanceSpace = footerY - contentTop - activityHeight - sectionGap - recommendationHeight - extraHeight - 18;
    const guidanceLayout = [23, 21, 19].map((size) => ({
      size,
      lines: guidance.trim() ? wrapText(guidance, size) : [],
      lineHeight: size + 9
    })).find(({ lines, lineHeight }) => !lines.length || headingHeight + lines.length * lineHeight + sectionGap <= guidanceSpace);
    if (!guidanceLayout) throw new RangeError("PDF를 한 장으로 만들 수 있도록 교수자 안내를 줄여 주세요.");
    const guidanceHeight = guidanceLayout.lines.length ? headingHeight + guidanceLayout.lines.length * guidanceLayout.lineHeight + sectionGap : 0;
    const spacing = Math.min(14, Math.max(0, Math.floor((guidanceSpace - guidanceHeight) / (4 + activityRows.length + compactSections.length))));
    const gap = sectionGap + spacing;

    box(0, 0, pageWidth, pageHeight, "#fcf8f1");
    box(0, 0, pageWidth, 11, "#18796b");
    text("부산대학교 AI 부트캠프", left, 60, 23, { weight: 700, color: accent });
    text("학생 추천 레포트", left, 94, 54, { weight: 700 });
    text(`${student.name} 학생 · ${student.major} · ${student.grade}학년`, left, 162, 26, { color: muted });

    box(left, 214, width, 212, "#155b50", 20);
    const heroX = left + 32;
    text(priority.count ? "우선 추천 트랙" : "우선 탐색 트랙", heroX, 239, 22, { color: "#d1f1e7", weight: 700 });
    text(priority.track.name, heroX, 272, 46, { color: "#fff", weight: 700, maxWidth: 755 });
    text(`필수 모듈 ${priority.count}/${priority.total}개 이수 · ${priority.pending.length}개 남음`, heroX, 332, 24, { color: "#fff", maxWidth: 755 });
    text(next ? `우선 확인할 과정 · ${next.title} (${next.stage})` : "필수 모듈 이수 완료 · 공식 수료 신청 요건 확인", heroX, 373, 23, { color: "#fff", weight: 700, maxWidth: 755 });
    const ringX = 1020;
    const ringY = 320;
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#518d81";
    ctx.beginPath();
    ctx.arc(ringX, ringY, 68, 0, 2 * Math.PI);
    ctx.stroke();
    if (priority.progress > 0) {
      ctx.strokeStyle = "#acf0d6";
      ctx.beginPath();
      ctx.arc(ringX, ringY, 68, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * priority.progress);
      ctx.stroke();
    }
    ctx.textAlign = "center";
    text(`${priority.rate}%`, ringX, 289, 42, { color: "#fff", weight: 700 });
    text("필수 모듈 이수", ringX, 336, 17, { color: "#d1f1e7" });
    ctx.textAlign = "left";

    stages.forEach(({ stage, count, total }, index) => {
      const stageWidth = (width - 32) / 3;
      const x = left + index * (stageWidth + 16);
      box(x, 444, stageWidth, 83, "#edf1e8", 12);
      text(stage, x + 17, 458, 22, { weight: 700 });
      ctx.textAlign = "right";
      text(total ? `${count}/${total}개` : "해당 없음", x + stageWidth - 17, 459, 20, { color: muted });
      ctx.textAlign = "left";
      box(x + 17, 502, stageWidth - 34, 8, "#d6dfd4", 4);
      if (count && total) box(x + 17, 502, (stageWidth - 34) * count / total, 8, "#18796b", 4);
    });

    let y = contentTop;
    if (guidanceLayout.lines.length) {
      text("교수자 안내", left, y, 29, { weight: 700 });
      y += headingHeight;
      for (const line of guidanceLayout.lines) {
        text(line, left, y, guidanceLayout.size);
        y += guidanceLayout.lineHeight;
      }
      y += gap;
    }

    text("비교과 추천", left, y, 29, { weight: 700 });
    y += headingHeight + spacing;
    for (const [index, activity] of activityRows.entries()) {
      if (index) box(left, y - 6 - Math.floor(spacing / 2), width, 1, rule);
      linkText(activity.title, activity.url, left, y, 23);
      activity.description.forEach((line, index) => text(line, left, y + 28 + index * 27, 22));
      text(activity.schedule, left, y + 29 + activity.description.length * 27, 19, { color: muted });
      y += activity.height + spacing;
    }

    y += gap;
    const internshipWidth = 716;
    const cardPadding = 22;
    const cardColor = "#f1e9dc";
    const internshipX = left + cardPadding;
    const internshipTextWidth = internshipWidth - 2 * cardPadding;
    box(left, y, internshipWidth, recommendationHeight, cardColor, 14);
    text("인턴 추천 · 접수 확인", internshipX, y + 15, 25, { weight: 700 });
    if (!internships.length) {
      wrapText(internshipMessage, 21, internshipTextWidth).slice(0, 3).forEach((line, index) => {
        text(line, internshipX, y + 53 + index * 27, 21, { color: muted, maxWidth: internshipTextWidth });
      });
    }
    internships.forEach((item, index) => {
      const row = y + 52 + index * 49;
      linkText(`기업명 ${item.company} · 프로그램 ${item.programName}`, item.url, internshipX, row, 20, internshipTextWidth);
      ctx.textAlign = "right";
      const deadlineWidth = text(item.deadline, internshipX + internshipTextWidth, row + 24, 17, { color: muted });
      ctx.textAlign = "left";
      text(`주관 ${item.organizer} · 교육방식 ${item.trainingFormat}`, internshipX, row + 24, 17, {
        color: muted,
        maxWidth: internshipTextWidth - deadlineWidth - 14
      });
    });

    const employmentX = left + internshipWidth + 18;
    const employmentWidth = left + width - employmentX;
    box(employmentX, y, employmentWidth, recommendationHeight, cardColor, 14);
    text(employment.title, employmentX + cardPadding, y + 15, 25, { weight: 700, maxWidth: employmentWidth - 2 * cardPadding });
    occupationLinks.forEach((item, index) => {
      linkText(item.title, item.url, employmentX + cardPadding, y + 52 + index * occupationRowHeight,
        21, employmentWidth - 2 * cardPadding, item.company);
    });

    y += recommendationHeight;
    for (const section of compactSections) {
      y += gap;
      text(section.title, left, y, 25, { weight: 700 });
      section.items.forEach((item, index) => {
        const x = left + (index % extraColumns) * (columnWidth + columnGap);
        const row = y + headingHeight + Math.floor(index / extraColumns) * section.rowHeight;
        if (index >= extraColumns && index % extraColumns === 0) box(left, row - 7, width, 1, rule);
        linkText(item.title, item.url, x, row, section.titleSize, columnWidth);
        item.details.forEach((detail, index) => {
          text(detail, x, row + (section.detailTop ?? 27) + index * (section.detailSize + 1), section.detailSize, { color: muted, maxWidth: columnWidth });
        });
      });
      y += section.height;
    }

    box(left, footerY, width, 1, rule);
    ctx.textAlign = "right";
    text("1 / 1", left + width, 1692, 17, { color: muted });

    const doc = new jsPDF({ format: "a4", unit: "mm", compress: true });
    doc.setProperties({ title: "PNU Bootcamp Student Recommendation" });
    doc.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297, undefined, "FAST");
    for (const link of reportLinks) {
      doc.link(link.x * 210 / pageWidth, link.y * 297 / pageHeight, link.width * 210 / pageWidth, link.height * 297 / pageHeight, { url: link.url });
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
