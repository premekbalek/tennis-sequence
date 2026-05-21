const input = document.querySelector("#videoInput");
const video = document.querySelector("#sourceVideo");
const canvas = document.querySelector("#captureCanvas");
const activeFrame = document.querySelector("#activeFrame");
const sequence = document.querySelector("#sequence");
const frameCount = document.querySelector("#frameCount");
const extractButton = document.querySelector("#extractButton");
const startTime = document.querySelector("#startTime");
const endTime = document.querySelector("#endTime");
const startNumber = document.querySelector("#startNumber");
const endNumber = document.querySelector("#endNumber");
const statusPill = document.querySelector("#statusPill");
const fileMeta = document.querySelector("#fileMeta");
const frameMeta = document.querySelector("#frameMeta");
const emptyState = document.querySelector("#emptyState");
const prevFrame = document.querySelector("#prevFrame");
const nextFrame = document.querySelector("#nextFrame");

let videoUrl = "";
let clipDuration = 10;
let frames = [];
let activeFrameIndex = -1;

const setStatus = (message) => {
  statusPill.textContent = message;
};

const formatSeconds = (value) => `${Number(value).toFixed(1)} s`;

const updateRangeLabels = () => {
  startNumber.value = Number(startTime.value).toFixed(1);
  endNumber.value = Number(endTime.value).toFixed(1);
};

const setTimeValue = (target, value) => {
  const nextValue = Math.min(Math.max(Number(value) || 0, 0), clipDuration);
  target.value = nextValue.toFixed(1);
};

const enforceRange = (changed, source) => {
  const minGap = 0.3;
  let start = Number(startTime.value);
  let end = Number(endTime.value);

  if (changed === "start" && start > end - minGap) {
    start = Math.max(0, end - minGap);
    startTime.value = start.toFixed(1);
  }

  if (changed === "end" && end < start + minGap) {
    end = Math.min(clipDuration, start + minGap);
    endTime.value = end.toFixed(1);
  }

  updateRangeLabels();

  if (source === "number") {
    startTime.value = startNumber.value;
    endTime.value = endNumber.value;
  }
};

const waitForSeek = (time) =>
  new Promise((resolve, reject) => {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const target = Math.min(Math.max(time <= 0 ? 0.001 : time, 0), Math.max(duration - 0.05, 0));

    if (Math.abs(video.currentTime - target) < 0.01 && video.readyState >= 2) {
      requestAnimationFrame(resolve);
      return;
    }

    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Snímek se nepodařilo načíst."));
    }, 6000);

    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };

    const onSeeked = () => {
      cleanup();
      resolve();
    };

    const onError = () => {
      cleanup();
      reject(new Error("Prohlížeč video neumí přečíst."));
    };

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = target;
  });

const captureFrame = async (time, index, total) => {
  await waitForSeek(time);

  const width = video.videoWidth;
  const height = video.videoHeight;
  const longestSide = total >= 40 ? 1080 : 1280;
  const scale = Math.min(1, longestSide / Math.max(width, height));

  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));

  const context = canvas.getContext("2d", { alpha: false });
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  return {
    index,
    total,
    time,
    src: canvas.toDataURL("image/jpeg", 0.88),
  };
};

const selectFrame = (frame) => {
  activeFrameIndex = frame.index;
  activeFrame.src = frame.src;
  activeFrame.style.display = "block";
  emptyState.hidden = true;
  prevFrame.hidden = false;
  nextFrame.hidden = false;
  prevFrame.disabled = activeFrameIndex === 0;
  nextFrame.disabled = activeFrameIndex === frames.length - 1;
  frameMeta.textContent = `Snímek ${frame.index + 1}/${frame.total} · ${formatSeconds(frame.time)}`;

  document.querySelectorAll(".frame-button").forEach((button) => {
    const isActive = Number(button.dataset.index) === frame.index;
    button.classList.toggle("is-active", isActive);

    if (isActive) {
      button.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  });
};

const stepFrame = (direction) => {
  const nextIndex = activeFrameIndex + direction;

  if (nextIndex < 0 || nextIndex >= frames.length) return;

  selectFrame(frames[nextIndex]);
};

const renderFrames = () => {
  sequence.replaceChildren();

  frames.forEach((frame) => {
    const button = document.createElement("button");
    const image = document.createElement("img");

    button.type = "button";
    button.className = "frame-button";
    button.dataset.index = String(frame.index);
    button.setAttribute("aria-label", `Snímek ${frame.index + 1}, ${formatSeconds(frame.time)}`);
    image.src = frame.src;
    image.alt = `Snímek ${frame.index + 1}`;

    button.append(image);
    button.addEventListener("click", () => selectFrame(frame));
    sequence.append(button);
  });

  if (frames.length > 0) {
    selectFrame(frames[Math.floor(frames.length / 2)]);
  }
};

const extractFrames = async () => {
  if (!video.src || !Number.isFinite(video.duration)) return;

  extractButton.disabled = true;
  frameCount.disabled = true;
  sequence.replaceChildren();
  frames = [];
  activeFrame.style.display = "none";
  emptyState.hidden = false;
  prevFrame.hidden = true;
  nextFrame.hidden = true;
  activeFrameIndex = -1;
  setStatus("Zpracování");

  const total = Number(frameCount.value);
  const start = Number(startTime.value);
  const end = Number(endTime.value);
  const span = Math.max(end - start, 0.3);
  const step = total === 1 ? 0 : span / (total - 1);

  try {
    for (let index = 0; index < total; index += 1) {
      setStatus(`${index + 1}/${total}`);
      const time = start + step * index;
      frames.push(await captureFrame(time, index, total));
    }

    renderFrames();
    setStatus("Hotovo");
  } catch (error) {
    setStatus("Chyba");
    frameMeta.textContent = error.message;
  } finally {
    extractButton.disabled = false;
    frameCount.disabled = false;
  }
};

const loadVideo = (file) => {
  if (!file) return;

  if (videoUrl) {
    URL.revokeObjectURL(videoUrl);
  }

  frames = [];
  sequence.replaceChildren();
  activeFrame.style.display = "none";
  emptyState.hidden = false;
  prevFrame.hidden = true;
  nextFrame.hidden = true;
  activeFrameIndex = -1;
  extractButton.disabled = true;
  startTime.disabled = true;
  endTime.disabled = true;
  startNumber.disabled = true;
  endNumber.disabled = true;
  fileMeta.textContent = file.name;
  frameMeta.textContent = "Načítám metadata videa.";
  setStatus("Načítání");

  videoUrl = URL.createObjectURL(file);
  video.src = videoUrl;
  video.load();
};

input.addEventListener("change", (event) => {
  loadVideo(event.target.files?.[0]);
});

video.addEventListener("loadedmetadata", () => {
  clipDuration = Math.min(video.duration || 10, 10);
  startTime.max = clipDuration.toFixed(1);
  endTime.max = clipDuration.toFixed(1);
  startNumber.max = clipDuration.toFixed(1);
  endNumber.max = clipDuration.toFixed(1);
  startTime.value = "0";
  endTime.value = clipDuration.toFixed(1);
  startTime.disabled = false;
  endTime.disabled = false;
  startNumber.disabled = false;
  endNumber.disabled = false;
  extractButton.disabled = false;
  updateRangeLabels();

  const size = `${video.videoWidth}×${video.videoHeight}`;
  const clipped = video.duration > 10 ? " · použije se prvních 10 s" : "";
  frameMeta.textContent = `${formatSeconds(video.duration)} · ${size}${clipped}`;
  setStatus("Připraveno");
});

video.addEventListener("error", () => {
  setStatus("Chyba");
  frameMeta.textContent =
    "Tento formát prohlížeč nepřečetl. Zkuste video ve formátu MP4/H.264 nebo otevřít aplikaci v Safari/Chrome na telefonu, kde bylo natočeno.";
});

startTime.addEventListener("input", () => enforceRange("start"));
endTime.addEventListener("input", () => enforceRange("end"));
startNumber.addEventListener("input", () => {
  setTimeValue(startTime, startNumber.value);
  enforceRange("start");
});
endNumber.addEventListener("input", () => {
  setTimeValue(endTime, endNumber.value);
  enforceRange("end");
});
prevFrame.addEventListener("click", () => stepFrame(-1));
nextFrame.addEventListener("click", () => stepFrame(1));
extractButton.addEventListener("click", extractFrames);
