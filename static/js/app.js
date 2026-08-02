/* =========================================================================
   LaserWeld AI Inspector — frontend logic
   Talks to the Flask backend at /inspect, /history, /download/<file>
   ========================================================================= */

(() => {
  "use strict";

  // ---------------------------------------------------------------------
  // Element references
  // ---------------------------------------------------------------------
  const modeSwitch      = document.getElementById("modeSwitch");
  const btnModeUpload    = document.getElementById("btnModeUpload");
  const btnModeCamera    = document.getElementById("btnModeCamera");
  const viewUpload       = document.getElementById("viewUpload");
  const viewCamera       = document.getElementById("viewCamera");

  const dropzone         = document.getElementById("dropzone");
  const fileInput        = document.getElementById("fileInput");

  const video            = document.getElementById("video");
  const canvas           = document.getElementById("canvas");
  const cameraMsg        = document.getElementById("cameraMsg");
  const btnStartCamera   = document.getElementById("btnStartCamera");
  const btnCapture       = document.getElementById("btnCapture");
  const btnStopCamera    = document.getElementById("btnStopCamera");

  const previewBlock     = document.getElementById("previewBlock");
  const previewImg       = document.getElementById("previewImg");
  const analyzeScanLine  = document.getElementById("analyzeScanLine");
  const btnClearPreview  = document.getElementById("btnClearPreview");
  const btnRunInspection = document.getElementById("btnRunInspection");

  const resultsEmpty     = document.getElementById("resultsEmpty");
  const resultsBody      = document.getElementById("resultsBody");
  const verdictCard      = document.getElementById("verdictCard");
  const verdictLabel     = document.getElementById("verdictLabel");
  const verdictTimestamp = document.getElementById("verdictTimestamp");
  const ringFill         = document.getElementById("ringFill");
  const confidenceValue  = document.getElementById("confidenceValue");
  const confidenceRingWrap = document.querySelector(".confidence-ring-wrap");
  const resultImg        = document.getElementById("resultImg");
  const defectList       = document.getElementById("defectList");
  const btnDownload      = document.getElementById("btnDownload");
  const btnNewInspection = document.getElementById("btnNewInspection");

  const historyGrid      = document.getElementById("historyGrid");
  const historyEmpty     = document.getElementById("historyEmpty");
  const btnClearHistory  = document.getElementById("btnClearHistory");

  const toast            = document.getElementById("toast");

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------
  let currentBlob = null;       // File or Blob to send to /inspect
  let currentMode = "upload";   // "upload" | "camera"
  let cameraStream = null;
  const RING_CIRCUMFERENCE = 327; // 2 * PI * r(52), matches the SVG circle

  // ---------------------------------------------------------------------
  // Toast helper
  // ---------------------------------------------------------------------
  function showToast(message, isError = false) {
    toast.textContent = message;
    toast.classList.toggle("is-error", isError);
    toast.classList.add("is-visible");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove("is-visible"), 3200);
  }

  // ---------------------------------------------------------------------
  // Mode switching (Upload <-> Camera)
  // ---------------------------------------------------------------------
  function setMode(mode) {
    currentMode = mode;
    modeSwitch.dataset.active = mode;

    btnModeUpload.classList.toggle("is-active", mode === "upload");
    btnModeCamera.classList.toggle("is-active", mode === "camera");
    viewUpload.classList.toggle("is-active", mode === "upload");
    viewCamera.classList.toggle("is-active", mode === "camera");

    if (mode !== "camera") stopCamera();
  }

  btnModeUpload.addEventListener("click", () => setMode("upload"));
  btnModeCamera.addEventListener("click", () => setMode("camera"));

  // ---------------------------------------------------------------------
  // Upload: click-to-browse + drag & drop
  // ---------------------------------------------------------------------
  fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
  });

  ["dragenter", "dragover"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("is-dragover");
    });
  });
  ["dragleave", "drop"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("is-dragover");
    });
  });
  dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  function handleFile(file) {
    if (!file.type.startsWith("image/")) {
      showToast("Please select a valid image file.", true);
      return;
    }
    currentBlob = file;
    const reader = new FileReader();
    reader.onload = (e) => showPreview(e.target.result);
    reader.readAsDataURL(file);
  }

  // ---------------------------------------------------------------------
  // Camera: start / capture
  // ---------------------------------------------------------------------
  btnStartCamera.addEventListener("click", startCamera);

  async function startCamera() {
    try {
      cameraMsg.textContent = "Requesting camera access…";
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      video.srcObject = cameraStream;
      cameraMsg.textContent = "";
      btnCapture.disabled = false;
      btnStopCamera.disabled = false;
      btnStartCamera.textContent = "Restart Camera";
    } catch (err) {
      cameraMsg.textContent =
        "Camera access denied or unavailable. Check browser permissions.";
      showToast("Could not access camera.", true);
    }
  }

  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
    video.srcObject = null;
    btnCapture.disabled = true;
    btnStopCamera.disabled = true;
    btnStartCamera.textContent = "Start Camera";
    cameraMsg.textContent = "Camera stopped.";
  }

  btnStopCamera.addEventListener("click", () => {
    stopCamera();
    showToast("Camera turned off.");
  });

  // Release the camera if the tab/window is closed or navigated away from,
  // so the browser's camera-in-use indicator doesn't stay on.
  window.addEventListener("pagehide", stopCamera);
  window.addEventListener("beforeunload", stopCamera);

  btnCapture.addEventListener("click", () => {
    if (!cameraStream) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    currentBlob = { dataUrl }; // camera captures are sent as base64 JSON
    showPreview(dataUrl);
  });

  // ---------------------------------------------------------------------
  // Preview panel
  // ---------------------------------------------------------------------
  function showPreview(src) {
    previewImg.src = src;
    previewBlock.hidden = false;
    previewBlock.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  btnClearPreview.addEventListener("click", resetPreview);

  function resetPreview() {
    currentBlob = null;
    previewImg.src = "";
    previewBlock.hidden = true;
    fileInput.value = "";
  }

  // ---------------------------------------------------------------------
  // Run inspection
  // ---------------------------------------------------------------------
  btnRunInspection.addEventListener("click", runInspection);

  async function runInspection() {
    if (!currentBlob) {
      showToast("Load a sample first.", true);
      return;
    }

    setRunningState(true);

    try {
      let response;
      if (currentBlob instanceof File) {
        const formData = new FormData();
        formData.append("file", currentBlob);
        response = await fetch("/inspect", { method: "POST", body: formData });
      } else {
        response = await fetch("/inspect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: currentBlob.dataUrl }),
        });
      }

      const data = await response.json();
      if (!data.ok) throw new Error(data.error || "Inspection failed.");

      renderResults(data);
      loadHistory();
      showToast("Inspection complete.");
    } catch (err) {
      showToast(err.message || "Something went wrong.", true);
    } finally {
      setRunningState(false);
    }
  }

  function setRunningState(isRunning) {
    btnRunInspection.disabled = isRunning;
    analyzeScanLine.hidden = !isRunning;
    btnRunInspection.querySelector(".btn-run-label").textContent = isRunning
      ? "Analyzing…"
      : "Run Inspection";
    btnRunInspection.querySelector(".btn-run-spinner").hidden = !isRunning;
  }

  // ---------------------------------------------------------------------
  // Render results
  // ---------------------------------------------------------------------
  function renderResults(data) {
    resultsEmpty.hidden = true;
    resultsBody.hidden = false;

    const isBad = data.is_defective;

    verdictCard.classList.toggle("is-good", !isBad);
    verdictCard.classList.toggle("is-bad", isBad);
    verdictLabel.textContent = data.status;
    verdictTimestamp.textContent = `Scanned ${data.timestamp}`;

    confidenceRingWrap.classList.toggle("is-bad", isBad);
    const offset = RING_CIRCUMFERENCE - (RING_CIRCUMFERENCE * data.confidence) / 100;
    // reset then animate, so the ring always transitions from empty
    ringFill.style.transition = "none";
    ringFill.style.strokeDashoffset = RING_CIRCUMFERENCE;
    void ringFill.offsetWidth; // force reflow
    ringFill.style.transition = "";
    requestAnimationFrame(() => {
      ringFill.style.strokeDashoffset = offset;
    });
    animateNumber(confidenceValue, data.confidence);

    resultImg.src = data.result_image + `?t=${Date.now()}`;
    btnDownload.href = data.download_url;

    defectList.innerHTML = "";
    defectList.classList.remove("is-clean");

    if (!data.defects || data.defects.length === 0) {
      defectList.classList.add("is-clean");
      defectList.textContent = "No surface defects detected — weld meets quality threshold.";
    } else {
      data.defects.forEach((defect, i) => {
        const row = document.createElement("div");
        row.className = "defect-row";
        row.style.animationDelay = `${i * 90}ms`;
        row.innerHTML = `
          <div class="defect-row-top">
            <span class="d-label">${escapeHtml(defect.label)}</span>
            <span class="d-conf">${defect.confidence.toFixed(1)}%</span>
          </div>
          <div class="defect-bar-track">
            <div class="defect-bar-fill" style="width:0%"></div>
          </div>
        `;
        defectList.appendChild(row);
        requestAnimationFrame(() => {
          setTimeout(() => {
            row.querySelector(".defect-bar-fill").style.width = `${defect.confidence}%`;
          }, i * 90 + 60);
        });
      });
    }
  }

  function animateNumber(el, target) {
    const start = 0;
    const duration = 900;
    const startTime = performance.now();
    function tick(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = (start + (target - start) * eased).toFixed(1);
      if (progress < 1) requestAnimationFrame(tick);
      else el.textContent = target.toFixed(1);
    }
    requestAnimationFrame(tick);
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  btnNewInspection.addEventListener("click", () => {
    resultsBody.hidden = true;
    resultsEmpty.hidden = false;
    resetPreview();
  });

  // ---------------------------------------------------------------------
  // History
  // ---------------------------------------------------------------------
  async function loadHistory() {
    try {
      const res = await fetch("/history");
      const data = await res.json();
      if (!data.ok) return;
      renderHistory(data.history);
    } catch (err) {
      // silent — history is a non-critical enhancement
    }
  }

  function renderHistory(items) {
    historyGrid.innerHTML = "";
    if (!items || items.length === 0) {
      historyGrid.appendChild(historyEmpty);
      return;
    }
    items.slice(0, 12).forEach((item, i) => {
      const card = document.createElement("div");
      card.className = "history-card";
      card.style.animationDelay = `${i * 40}ms`;
      const isBad = item.status === "Bad Weld";
      card.innerHTML = `
        <img src="${item.result_image}" alt="Inspection result thumbnail" />
        <div class="history-card-body">
          <div class="history-card-status ${isBad ? "bad" : "good"}">${item.status}</div>
          <div class="history-card-time">${item.timestamp}</div>
        </div>
      `;
      historyGrid.appendChild(card);
    });
  }

  btnClearHistory.addEventListener("click", async () => {
    try {
      await fetch("/history/clear", { method: "POST" });
      loadHistory();
      showToast("History cleared.");
    } catch (err) {
      showToast("Could not clear history.", true);
    }
  });

  // ---------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------
  loadHistory();
})();
