const SAMPLE_NOVEL = `Chương 1: Đêm Mưa Bên Bến Sông

Mưa tháng bảy rơi rả rích trên mái ngói rêu phong của thị trấn nhỏ ven sông. Ánh đèn vàng từ ngọn hải đăng cũ hắt xuống mặt nước đen thẫm, loang thành từng vệt dài run rẩy theo con sóng.

Minh kéo cao cổ áo khoác, bước chậm rãi dọc theo bờ kè đá. Trong túi áo anh vẫn còn nguyên phong thư cũ đã sờn mép, nét chữ nghiêng nghiêng của ông nội từ mười năm trước.

- Cháu còn nhớ cây bàng già ở cuối bến không? - Giọng ông Tư vang lên từ phía hiên nhà gỗ, trầm ấm và khàn đặc mùi thuốc lào.

Minh dừng bước, mỉm cười khẽ gật đầu.

"Cháu nhớ chứ ông. Mỗi mùa lá đỏ, cả bến sông như được thắp sáng."

Chương 2: Bí Mật Trong Chiếc Hộp Gỗ

Bên trong căn nhà gỗ nhỏ, mùi trà sen quyện với hơi ẩm của đêm mưa tạo nên một cảm giác bình yên kỳ lạ. Ông Tư đặt chiếc hộp gỗ mun lên bàn, nhẹ nhàng xoay chiếc khóa đồng đã ngả màu thời gian.

Bên trong không có vàng bạc hay châu báu gì cả, chỉ có một cuốn sổ tay bìa da và chiếc la bàn nhỏ kim vẫn còn chỉ về hướng Bắc.

"Đây là thứ ông nội cháu đã gửi lại trước chuyến đi cuối cùng..."`;

const state = {
  book: null, // { id, title, chapters, chunks, total_chars, page_count }
  currentIndex: 0,
  isPlaying: false,
  autoScroll: true,
  presets: [],
  audioCache: new Map(), // key -> objectURL
  prefetching: new Set(),
  pauseTimer: null,
  sleepTimeout: null,
  library: [],
};

// DOM elements
const els = {
  sidebar: document.getElementById("sidebar"),
  toggleSidebarBtn: document.getElementById("toggle-sidebar-btn"),
  tabBtns: document.querySelectorAll(".tab-btn"),
  tabPanels: document.querySelectorAll(".tab-panel"),
  dropZone: document.getElementById("drop-zone"),
  fileInput: document.getElementById("file-input"),
  chooseFileBtn: document.getElementById("choose-file-btn"),
  pasteTitle: document.getElementById("paste-title"),
  pasteText: document.getElementById("paste-text"),
  parseTextBtn: document.getElementById("parse-text-btn"),
  loadSampleBtn: document.getElementById("load-sample-btn"),
  welcomeSampleBtn: document.getElementById("welcome-sample-btn"),
  welcomeUploadBtn: document.getElementById("welcome-upload-btn"),
  chapterList: document.getElementById("chapter-list"),
  chapterCount: document.getElementById("chapter-count"),
  libraryList: document.getElementById("library-list"),
  libraryCount: document.getElementById("library-count"),
  bookTitle: document.getElementById("book-title"),
  currentChapterLabel: document.getElementById("current-chapter-label"),
  progressFill: document.getElementById("progress-fill"),
  readerContent: document.getElementById("reader-content"),
  welcomeCard: document.getElementById("welcome-card"),
  chunksFlow: document.getElementById("chunks-flow"),
  playPauseBtn: document.getElementById("play-pause-btn"),
  prevBtn: document.getElementById("prev-btn"),
  nextBtn: document.getElementById("next-btn"),
  seekSlider: document.getElementById("seek-slider"),
  statusText: document.getElementById("status-text"),
  chunkCounter: document.getElementById("chunk-counter"),
  autoscrollBtn: document.getElementById("autoscroll-btn"),
  sleepTimer: document.getElementById("sleep-timer"),
  presetSelect: document.getElementById("preset-select"),
  rateSlider: document.getElementById("rate-slider"),
  rateVal: document.getElementById("rate-val"),
  pitchSlider: document.getElementById("pitch-slider"),
  pitchVal: document.getElementById("pitch-val"),
  pauseSlider: document.getElementById("pause-slider"),
  pauseVal: document.getElementById("pause-val"),
  fontSlider: document.getElementById("font-slider"),
  fontVal: document.getElementById("font-val"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  exportMp3Btn: document.getElementById("export-mp3-btn"),
  audioPlayer: document.getElementById("audio-player"),
  toast: document.getElementById("toast"),
};

function showToast(msg, duration = 3000) {
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => els.toast.classList.remove("show"), duration);
}

function switchTab(tabName) {
  els.tabBtns.forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
  els.tabPanels.forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
}

function getVoiceSettings() {
  const voice = state.presets.find((p) => p.id === els.presetSelect.value) || state.presets[0];
  return {
    voice: voice ? voice.id : "Ngọc Linh",
    speed: parseFloat(els.rateSlider.value) || 0.95,
    temperature: parseFloat(els.pitchSlider.value) || 0.78,
    pause_ms: parseInt(els.pauseSlider.value, 10),
  };
}

function chunkCacheKey(index) {
  const s = getVoiceSettings();
  return `${state.book?.id || "b"}|${index}|${s.voice}|${s.temperature.toFixed(2)}`;
}

function clearAudioCache() {
  for (const url of state.audioCache.values()) {
    URL.revokeObjectURL(url);
  }
  state.audioCache.clear();
}

async function fetchChunkAudio(index) {
  if (!state.book || index < 0 || index >= state.book.chunks.length) return null;
  const key = chunkCacheKey(index);
  if (state.audioCache.has(key)) return state.audioCache.get(key);

  const chunk = state.book.chunks[index];
  const s = getVoiceSettings();

  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: chunk.text,
      voice: s.voice,
      temperature: s.temperature,
      is_heading: chunk.is_heading,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Không tạo được âm thanh");
  }

  const blob = await res.blob();
  if (blob.size === 0) return null;

  const url = URL.createObjectURL(blob);
  state.audioCache.set(key, url);
  return url;
}

function prefetchNext(fromIndex) {
  for (let offset = 1; offset <= 2; offset++) {
    const idx = fromIndex + offset;
    if (!state.book || idx >= state.book.chunks.length) break;
    const key = chunkCacheKey(idx);
    if (state.audioCache.has(key) || state.prefetching.has(key)) continue;
    state.prefetching.add(key);
    fetchChunkAudio(idx)
      .catch(() => {})
      .finally(() => state.prefetching.delete(key));
  }
}

async function playChunk(index) {
  if (!state.book || index < 0 || index >= state.book.chunks.length) {
    stopPlayback();
    return;
  }

  clearTimeout(state.pauseTimer);
  state.currentIndex = index;
  state.isPlaying = true;
  updateActiveUI();
  saveProgress();

  els.playPauseBtn.textContent = "⏸";
  els.statusText.textContent = "Đang tạo giọng đọc...";

  try {
    const url = await fetchChunkAudio(index);
    // Check if user paused or switched chunk while fetching
    if (!state.isPlaying || state.currentIndex !== index) return;

    if (!url) {
      // Empty / decorative line -> skip smoothly
      playChunk(index + 1);
      return;
    }

    els.audioPlayer.src = url;
    els.audioPlayer.playbackRate = getVoiceSettings().speed;
    await els.audioPlayer.play();
    els.statusText.textContent = "Đang kể chuyện...";
    prefetchNext(index);
  } catch (err) {
    console.error(err);
    els.statusText.textContent = "Lỗi phát âm thanh";
    showToast(err.message || "Lỗi kết nối TTS");
    stopPlayback();
  }
}

function pausePlayback() {
  clearTimeout(state.pauseTimer);
  state.isPlaying = false;
  els.audioPlayer.pause();
  els.playPauseBtn.textContent = "▶";
  els.statusText.textContent = "Đã tạm dừng";
}

function stopPlayback() {
  clearTimeout(state.pauseTimer);
  state.isPlaying = false;
  els.audioPlayer.pause();
  els.audioPlayer.currentTime = 0;
  els.playPauseBtn.textContent = "▶";
  els.statusText.textContent = "Sẵn sàng";
}

function togglePlayPause() {
  if (!state.book) return;
  if (state.isPlaying) {
    pausePlayback();
  } else {
    playChunk(state.currentIndex);
  }
}

function updateActiveUI() {
  if (!state.book) return;
  const total = state.book.chunks.length;
  const idx = state.currentIndex;

  els.seekSlider.max = Math.max(0, total - 1);
  els.seekSlider.value = idx;
  els.chunkCounter.textContent = `${idx + 1} / ${total}`;

  const pct = total > 0 ? ((idx + 1) / total) * 100 : 0;
  els.progressFill.style.width = `${pct.toFixed(1)}%`;

  // Highlight active chunk
  const prevActive = els.chunksFlow.querySelector(".chunk-item.active");
  if (prevActive) prevActive.classList.remove("active");

  const activeEl = els.chunksFlow.querySelector(`.chunk-item[data-index="${idx}"]`);
  if (activeEl) {
    activeEl.classList.add("active");
    if (state.autoScroll) {
      activeEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  // Update chapter label
  const chunk = state.book.chunks[idx];
  if (chunk) {
    const ch = state.book.chapters[chunk.chapter_index];
    if (ch) {
      els.currentChapterLabel.textContent = ch.title;
      els.chapterList.querySelectorAll(".list-item").forEach((el, cIdx) => {
        el.classList.toggle("active", cIdx === chunk.chapter_index);
      });
    }
  }
}

function renderBook(bookData, startIndex = 0) {
  stopPlayback();
  clearAudioCache();

  state.book = bookData;
  state.currentIndex = Math.min(startIndex, Math.max(0, bookData.chunks.length - 1));

  els.welcomeCard.style.display = "none";
  els.bookTitle.textContent = bookData.title;
  els.playPauseBtn.disabled = false;
  els.prevBtn.disabled = false;
  els.nextBtn.disabled = false;
  els.seekSlider.disabled = false;
  els.exportMp3Btn.disabled = false;

  // Render chunks
  const frag = document.createDocumentFragment();
  bookData.chunks.forEach((chunk, i) => {
    const div = document.createElement("div");
    div.className = "chunk-item";
    if (chunk.is_heading) div.classList.add("heading");
    if (chunk.is_dialogue) div.classList.add("dialogue");
    div.dataset.index = i;
    div.textContent = chunk.text;
    div.addEventListener("click", () => playChunk(i));
    frag.appendChild(div);
  });
  els.chunksFlow.innerHTML = "";
  els.chunksFlow.appendChild(frag);

  // Render chapters
  els.chapterCount.textContent = bookData.chapters.length;
  els.chapterList.innerHTML = "";
  bookData.chapters.forEach((ch) => {
    const btn = document.createElement("button");
    btn.className = "list-item";
    btn.innerHTML = `<span class="list-item-title">${escapeHtml(ch.title)}</span><span class="list-item-meta">#${ch.start_chunk + 1}</span>`;
    btn.addEventListener("click", () => {
      playChunk(ch.start_chunk);
      els.sidebar.classList.remove("open");
    });
    els.chapterList.appendChild(btn);
  });

  saveToLibrary(bookData);
  updateActiveUI();
  switchTab("chapters");
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[m]));
}

function saveToLibrary(bookData) {
  try {
    const existingIdx = state.library.findIndex((b) => b.id === bookData.id);
    const entry = {
      id: bookData.id,
      title: bookData.title,
      chapters: bookData.chapters,
      chunks: bookData.chunks,
      total_chars: bookData.total_chars,
      lastIndex: state.currentIndex,
      updatedAt: Date.now(),
    };
    if (existingIdx >= 0) {
      state.library[existingIdx] = entry;
    } else {
      state.library.unshift(entry);
      if (state.library.length > 8) state.library.pop();
    }
    localStorage.setItem("novel_tts_library", JSON.stringify(state.library));
    renderLibrary();
  } catch (e) {
    console.warn("LocalStorage full, skipping library save:", e);
  }
}

function saveProgress() {
  if (!state.book) return;
  const item = state.library.find((b) => b.id === state.book.id);
  if (item) {
    item.lastIndex = state.currentIndex;
    item.updatedAt = Date.now();
    try {
      localStorage.setItem("novel_tts_library", JSON.stringify(state.library));
    } catch (_) {}
  }
}

function renderLibrary() {
  els.libraryCount.textContent = state.library.length;
  if (state.library.length === 0) {
    els.libraryList.innerHTML = `<p class="empty-hint">Tủ sách trống.</p>`;
    return;
  }
  els.libraryList.innerHTML = "";
  state.library.forEach((item) => {
    const btn = document.createElement("button");
    btn.className = "list-item";
    const pct = item.chunks.length ? Math.round(((item.lastIndex + 1) / item.chunks.length) * 100) : 0;
    btn.innerHTML = `<span class="list-item-title">${escapeHtml(item.title)}</span><span class="list-item-meta">${pct}%</span>`;
    btn.addEventListener("click", () => {
      renderBook(item, item.lastIndex || 0);
      els.sidebar.classList.remove("open");
    });
    els.libraryList.appendChild(btn);
  });
}

async function handleFileUpload(file) {
  if (!file) return;
  showToast(`Đang xử lý "${file.name}"...`, 5000);
  const form = new FormData();
  form.append("file", file);

  try {
    const res = await fetch("/api/import-file", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Không thể đọc file");

    data.id = `${data.title}_${data.total_chars}`;
    renderBook(data, 0);
    showToast(`Đã nhập "${data.title}" (${data.chunks.length} đoạn)`);
  } catch (err) {
    showToast(err.message);
  }
}

async function handleParseText(text, title) {
  if (!text || !text.trim()) {
    showToast("Vui lòng nhập nội dung văn bản.");
    return;
  }
  try {
    const res = await fetch("/api/parse-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: title || "Truyện ngắn", text }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Lỗi phân tích văn bản");

    data.id = `${data.title}_${data.total_chars}`;
    renderBook(data, 0);
    showToast(`Đã sẵn sàng đọc "${data.title}"`);
  } catch (err) {
    showToast(err.message);
  }
}

async function exportCurrentChapterMp3() {
  if (!state.book) return;
  const currentChunk = state.book.chunks[state.currentIndex];
  const chapterIdx = currentChunk ? currentChunk.chapter_index : 0;
  const chapter = state.book.chapters[chapterIdx];
  const chapterChunks = state.book.chunks
    .filter((c) => c.chapter_index === chapterIdx)
    .slice(0, 250)
    .map((c) => ({ text: c.text, is_heading: c.is_heading }));

  if (!chapterChunks.length) return;
  const s = getVoiceSettings();

  els.exportMp3Btn.disabled = true;
  els.exportMp3Btn.textContent = "Đang xuất WAV...";
  showToast("Đang tổng hợp file WAV cho chương này bằng VieNeu, vui lòng đợi...", 6000);

  try {
    const res = await fetch("/api/export-audio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `${state.book.title}_${chapter?.title || "chuong"}`,
        chunks: chapterChunks,
        voice: s.voice,
        temperature: s.temperature,
        pause_ms: s.pause_ms,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Lỗi xuất WAV");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${chapter?.title || "chuong"}.wav`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã tải xuống file WAV!");
  } catch (err) {
    showToast(err.message);
  } finally {
    els.exportMp3Btn.disabled = false;
    els.exportMp3Btn.textContent = "⬇ Tải WAV chương";
  }
}

async function init() {
  // Load library
  try {
    const saved = localStorage.getItem("novel_tts_library");
    if (saved) state.library = JSON.parse(saved);
  } catch (_) {}
  renderLibrary();

  // Load VieNeu voices
  try {
    const res = await fetch("/api/voices");
    const data = await res.json();
    state.presets = data.voices || [];
    els.presetSelect.innerHTML = "";
    state.presets.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.label;
      els.presetSelect.appendChild(opt);
    });
  } catch (err) {
    console.error("Failed to load VieNeu voices", err);
  }

  // Event Listeners
  els.tabBtns.forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
  els.toggleSidebarBtn.addEventListener("click", () => els.sidebar.classList.toggle("open"));

  els.chooseFileBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    els.fileInput.click();
  });
  els.dropZone.addEventListener("click", () => els.fileInput.click());
  els.welcomeUploadBtn.addEventListener("click", () => els.fileInput.click());

  els.fileInput.addEventListener("change", (e) => {
    if (e.target.files[0]) handleFileUpload(e.target.files[0]);
    e.target.value = "";
  });

  els.dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    els.dropZone.classList.add("drag-over");
  });
  els.dropZone.addEventListener("dragleave", () => els.dropZone.classList.remove("drag-over"));
  els.dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    els.dropZone.classList.remove("drag-over");
    if (e.dataTransfer.files[0]) handleFileUpload(e.dataTransfer.files[0]);
  });

  els.parseTextBtn.addEventListener("click", () => {
    handleParseText(els.pasteText.value, els.pasteTitle.value.trim());
  });

  const loadSample = () => {
    els.pasteTitle.value = "Bến Sông Đêm Mưa (Truyện mẫu)";
    els.pasteText.value = SAMPLE_NOVEL;
    handleParseText(SAMPLE_NOVEL, "Bến Sông Đêm Mưa (Truyện mẫu)");
  };
  els.loadSampleBtn.addEventListener("click", loadSample);
  els.welcomeSampleBtn.addEventListener("click", loadSample);

  els.playPauseBtn.addEventListener("click", togglePlayPause);
  els.prevBtn.addEventListener("click", () => {
    if (state.book && state.currentIndex > 0) playChunk(state.currentIndex - 1);
  });
  els.nextBtn.addEventListener("click", () => {
    if (state.book && state.currentIndex < state.book.chunks.length - 1) playChunk(state.currentIndex + 1);
  });
  els.seekSlider.addEventListener("change", (e) => {
    playChunk(parseInt(e.target.value, 10));
  });

  els.audioPlayer.addEventListener("ended", () => {
    if (!state.isPlaying || !state.book) return;
    if (state.currentIndex + 1 < state.book.chunks.length) {
      const pauseMs = parseInt(els.pauseSlider.value, 10);
      els.statusText.textContent = "Đang chuyển đoạn...";
      state.pauseTimer = setTimeout(() => {
        if (state.isPlaying) playChunk(state.currentIndex + 1);
      }, pauseMs);
    } else {
      stopPlayback();
      showToast("Đã đọc hết truyện!");
    }
  });

  els.presetSelect.addEventListener("change", () => {
    const preset = state.presets.find((p) => p.id === els.presetSelect.value);
    if (preset) {
      els.pitchSlider.value = preset.temperature;
      els.pauseSlider.value = preset.pause_ms;
      els.pitchVal.textContent = Number(preset.temperature).toFixed(2);
      els.pauseVal.textContent = `${preset.pause_ms}ms`;
      clearAudioCache();
      if (state.isPlaying) playChunk(state.currentIndex);
    }
  });

  els.rateSlider.addEventListener("input", () => {
    const v = parseFloat(els.rateSlider.value);
    els.rateVal.textContent = `${v.toFixed(2)}x`;
    els.audioPlayer.playbackRate = v;
  });

  els.pitchSlider.addEventListener("input", () => {
    const v = parseFloat(els.pitchSlider.value);
    els.pitchVal.textContent = v.toFixed(2);
  });
  els.pitchSlider.addEventListener("change", () => {
    clearAudioCache();
    if (state.isPlaying) playChunk(state.currentIndex);
  });

  els.pauseSlider.addEventListener("input", () => {
    els.pauseVal.textContent = `${els.pauseSlider.value}ms`;
  });

  els.fontSlider.addEventListener("input", () => {
    const px = `${els.fontSlider.value}px`;
    els.fontVal.textContent = px;
    els.chunksFlow.style.fontSize = px;
  });

  els.autoscrollBtn.addEventListener("click", () => {
    state.autoScroll = !state.autoScroll;
    els.autoscrollBtn.classList.toggle("active", state.autoScroll);
    els.autoscrollBtn.textContent = `Cuộn: ${state.autoScroll ? "Bật" : "Tắt"}`;
  });

  els.sleepTimer.addEventListener("change", () => {
    clearTimeout(state.sleepTimeout);
    const mins = parseInt(els.sleepTimer.value, 10);
    if (mins > 0) {
      showToast(`Sẽ tự động dừng sau ${mins} phút`);
      state.sleepTimeout = setTimeout(() => {
        pausePlayback();
        els.sleepTimer.value = "0";
        showToast("Đã hết giờ hẹn, trình đọc đã tạm dừng.");
      }, mins * 60 * 1000);
    }
  });

  els.themeToggleBtn.addEventListener("click", () => {
    const isSepia = document.body.classList.toggle("theme-sepia");
    els.themeToggleBtn.textContent = isSepia ? "📜 Giấy ấm" : "🌙 Đêm";
  });

  els.exportMp3Btn.addEventListener("click", exportCurrentChapterMp3);

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (e.code === "Space") {
      e.preventDefault();
      togglePlayPause();
    } else if (e.code === "ArrowRight" && state.book) {
      playChunk(Math.min(state.book.chunks.length - 1, state.currentIndex + 1));
    } else if (e.code === "ArrowLeft" && state.book) {
      playChunk(Math.max(0, state.currentIndex - 1));
    }
  });
}

init();
