const CounselingAudio = (() => {
  const recognizers = [window.SpeechRecognition, window.webkitSpeechRecognition].filter(Boolean);
  const localRecognizer = recognizers.find((Recognition) =>
    typeof Recognition.available === "function" && "processLocally" in Recognition.prototype);
  const language = { langs: ["ko-KR"], processLocally: true };
  const canRecord = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  const drafts = new Map();
  let mounted;
  let active;

  function paint(draft) {
    if (mounted?.draft !== draft) return;
    const { form } = mounted;
    const fields = form.elements;
    const session = active?.draft === draft ? active : null;
    const recording = session?.phase === "recording";
    fields.recordStart.disabled = !canRecord || Boolean(active);
    fields.recordStop.hidden = !session || session.phase === "stopping";
    fields.recordStop.textContent = session?.phase === "starting" ? "취소" : "녹음 중지";
    fields.speechMode.disabled = Boolean(session) || !canRecord;
    fields.audio.disabled = Boolean(session);
    fields.transcript.readOnly = Boolean(session);
    fields.counselingSave.disabled = Boolean(session);
    if (fields.transcript.value !== draft.transcript) {
      fields.transcript.value = draft.transcript;
      if (session) fields.transcript.scrollTop = fields.transcript.scrollHeight;
    }
    form.querySelector("[data-audio-notice]").hidden = draft.mode !== "online";
    const status = form.querySelector("[data-audio-status]");
    const message = draft.message || (canRecord ? "" : "이 환경에서는 마이크를 사용할 수 없습니다. 음성파일이나 전사문을 입력하세요.");
    if (status.textContent !== message) status.textContent = message;
    const elapsed = form.querySelector("[data-audio-time]");
    elapsed.hidden = !recording;
    if (recording) {
      const seconds = Math.floor((performance.now() - session.startedAt) / 1000);
      elapsed.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    }
    const interim = form.querySelector("[data-audio-interim]");
    interim.hidden = !draft.interim;
    interim.textContent = draft.interim;
    const preview = form.querySelector("[data-audio-preview]");
    preview.hidden = !draft.recording;
    const audio = preview.querySelector("audio");
    const download = preview.querySelector("a");
    if (draft.recording && audio.getAttribute("src") !== draft.recording.url) {
      audio.src = draft.recording.url;
      download.href = draft.recording.url;
      download.download = draft.recording.file.name;
    }
    form.querySelector("[data-audio-file]").textContent = draft.file ? `상담이력 첨부 정보 · ${draft.file.name}` : "";
  }

  function release(stream) {
    stream?.getTracks().forEach((track) => track.stop());
  }

  function finish(session) {
    if (active !== session || session.phase !== "stopping" || !session.recorderDone || session.recognition) return;
    clearTimeout(session.stopTimer);
    active = null;
    const { draft } = session;
    draft.interim = "";
    if (session.audioFile) {
      if (draft.recording) URL.revokeObjectURL(draft.recording.url);
      draft.recording = { file: session.audioFile, url: URL.createObjectURL(session.audioFile) };
      draft.file = session.audioFile;
      if (mounted?.draft === draft) mounted.form.elements.audio.value = "";
    }
    draft.message = session.error || (session.audioFile
      ? (session.speechError || (session.mode !== "off" && !session.hasSpeech
        ? "녹음했습니다. 인식된 한국어가 없어 전사문을 직접 입력할 수 있습니다."
        : "녹음했습니다. 전사문을 검토한 뒤 상담이력을 저장하세요."))
      : "녹음된 음성이 없습니다. 마이크를 확인한 뒤 다시 시도하세요.");
    paint(draft);
    if (mounted && mounted.draft !== draft) paint(mounted.draft);
  }

  function stop() {
    const session = active;
    if (!session || session.phase === "stopping") return;
    const { draft } = session;
    if (session.phase === "starting") {
      active = null;
      release(session.stream);
      draft.message = "녹음 시작을 취소했습니다.";
      paint(draft);
      return;
    }
    session.phase = "stopping";
    draft.message = "녹음을 정리하고 있습니다.";
    clearInterval(session.clock);
    clearTimeout(session.restart);
    if (session.recorder.state !== "inactive") session.recorder.stop();
    try {
      session.recognition?.stop();
    } catch {
      session.recognition = null;
    }
    release(session.stream);
    session.stopTimer = setTimeout(() => {
      session.recognition?.abort();
      session.recognition = null;
      session.recorderDone = true;
      finish(session);
    }, 3500);
    finish(session);
    paint(draft);
  }

  function startSpeech(session) {
    const Recognition = session.mode === "local" ? localRecognizer : recognizers[0];
    const recognition = new Recognition();
    session.recognition = recognition;
    recognition.lang = "ko-KR";
    recognition.continuous = true;
    recognition.interimResults = true;
    if ("processLocally" in recognition) recognition.processLocally = session.mode === "local";

    const { draft } = session;
    const prefix = draft.transcript.trimEnd();
    recognition.onresult = (event) => {
      if (active !== session || session.recognition !== recognition) return;
      const results = Array.from(event.results);
      const finalized = results.filter((result) => result.isFinal).map((result) => result[0].transcript.trim()).filter(Boolean);
      session.hasSpeech ||= Boolean(finalized.length);
      draft.transcript = [prefix, finalized.join(" ")].filter(Boolean).join("\n");
      draft.interim = results.filter((result) => !result.isFinal).map((result) => result[0].transcript.trim()).join(" ");
      paint(draft);
    };
    recognition.onerror = (event) => {
      if (active !== session || session.recognition !== recognition || session.phase !== "recording" || event.error === "no-speech") return;
      session.speechError = "실시간 전사를 계속할 수 없습니다. 녹음은 진행 중이며 전사문을 나중에 입력할 수 있습니다.";
      draft.message = session.speechError;
      paint(draft);
    };
    recognition.onend = () => {
      if (active !== session || session.recognition !== recognition) return;
      session.recognition = null;
      draft.interim = "";
      if (session.phase === "recording" && !session.speechError) {
        session.restart = setTimeout(() => {
          if (active === session && session.phase === "recording") startSpeech(session);
        }, 300);
      }
      finish(session);
      paint(draft);
    };
    try {
      recognition.start(session.stream.getAudioTracks()[0]);
    } catch {
      session.recognition = null;
      session.speechError = "실시간 전사를 시작하지 못했습니다. 녹음은 계속됩니다.";
      draft.message = session.speechError;
      paint(draft);
    }
  }

  async function start(draft) {
    if (active || !canRecord) return;
    const session = { draft, mode: draft.mode, phase: "starting" };
    active = session;
    draft.message = "마이크를 준비하고 있습니다.";
    paint(draft);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (active !== session) {
        release(stream);
        return;
      }
      session.stream = stream;
      if (session.mode === "local") {
        const availability = await localRecognizer.available(language).catch(() => "unavailable");
        if (active !== session) return;
        if (availability !== "available") {
          draft.message = "기기 내 한국어 전사를 준비하고 있습니다.";
          paint(draft);
          const installed = (availability === "downloadable" || availability === "downloading") &&
            typeof localRecognizer.install === "function" && await localRecognizer.install(language).catch(() => false);
          if (!installed) throw new Error("language-pack");
        }
      }
      if (active !== session) return;
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      session.recorder = recorder;
      recorder.ondataavailable = ({ data }) => {
        if (active === session && data.size) chunks.push(data);
      };
      recorder.onerror = () => {
        if (active !== session) return;
        session.error = "마이크 녹음이 중단되었습니다. 남은 녹음과 전사문을 확인하세요.";
        stop();
      };
      recorder.onstop = () => {
        if (active !== session) return;
        const type = chunks[0]?.type || recorder.mimeType || "audio/webm";
        const extension = { "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav" }[type.split(";")[0]] || "webm";
        if (chunks.length) session.audioFile = new File(chunks, `상담녹음_${draft.date}.${extension}`, { type });
        session.recorderDone = true;
        if (session.phase === "recording") stop();
        finish(session);
      };
      recorder.start(1000);
      session.startedAt = performance.now();
      session.phase = "recording";
      draft.message = session.mode === "off" ? "녹음 중" : "녹음 및 한국어 전사 중";
      session.clock = setInterval(() => paint(draft), 1000);
      if (session.mode !== "off") startSpeech(session);
      paint(draft);
    } catch (error) {
      release(stream);
      if (active !== session) return;
      clearInterval(session.clock);
      active = null;
      draft.message = error.message === "language-pack"
        ? "기기 내 한국어 전사를 사용할 수 없습니다. 브라우저 전사 또는 녹음만을 선택하세요."
        : ["NotAllowedError", "SecurityError"].includes(error.name)
          ? "브라우저에서 마이크 사용을 허용한 뒤 다시 시작하세요."
          : "마이크를 시작하지 못했습니다. 연결과 브라우저 설정을 확인하세요.";
      paint(draft);
    }
  }

  function mount(form) {
    const studentId = form?.dataset.studentId;
    mounted = null;
    if (active && active.draft.studentId !== studentId) stop();
    if (!form) return;
    const fields = form.elements;
    if (!drafts.has(studentId)) {
      drafts.set(studentId, { studentId, date: fields.date.value, mode: localRecognizer ? "local" : "off",
        transcript: "", interim: "", message: "" });
    }
    const draft = drafts.get(studentId);
    mounted = { form, draft };
    fields.date.value = draft.date;
    fields.speechMode.querySelector('[value="local"]').hidden = !localRecognizer;
    fields.speechMode.querySelector('[value="online"]').hidden = !recognizers.length;
    fields.speechMode.value = draft.mode;
    fields.date.addEventListener("input", () => { draft.date = fields.date.value; });
    fields.transcript.addEventListener("input", () => { draft.transcript = fields.transcript.value; });
    fields.audio.addEventListener("change", () => {
      draft.file = fields.audio.files[0] || draft.file;
      paint(draft);
    });
    fields.speechMode.addEventListener("change", () => {
      draft.mode = fields.speechMode.value;
      draft.message = "";
      paint(draft);
    });
    fields.recordStart.addEventListener("click", () => { void start(draft); });
    fields.recordStop.addEventListener("click", stop);
    paint(draft);
  }

  function clear() {
    const session = active;
    active = null;
    if (session) {
      clearInterval(session.clock);
      clearTimeout(session.restart);
      clearTimeout(session.stopTimer);
      session.recognition?.abort();
      if (session.recorder && session.recorder.state !== "inactive") session.recorder.stop();
      release(session.stream);
    }
    for (const draft of drafts.values()) if (draft.recording) URL.revokeObjectURL(draft.recording.url);
    drafts.clear();
    mounted = null;
  }

  window.addEventListener("pagehide", stop);

  return {
    mount, clear,
    busy: () => Boolean(active),
    hasDraft: () => Boolean(active || [...drafts.values()].some((draft) => draft.transcript.trim() || draft.file)),
    attachment: (studentId) => drafts.get(studentId)?.file,
    markSaved(studentId) {
      const draft = drafts.get(studentId);
      if (!draft) return;
      draft.file = null;
      draft.transcript = "";
      draft.message = draft.recording ? "상담이력을 작성했습니다. 녹음 원본은 이 화면에서 다운로드할 수 있습니다." : "";
    }
  };
})();
