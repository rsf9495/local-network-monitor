const state = {
  samples: [],
  previousInterfaces: null,
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  const units = ["B/s", "KB/s", "MB/s", "GB/s"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

function formatCount(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function formatTimestamp(timestamp) {
  return new Intl.DateTimeFormat("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(timestamp));
}

function drawChart() {
  const canvas = document.getElementById("trafficChart");
  const context = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  context.scale(dpr, dpr);

  const width = rect.width;
  const height = rect.height;
  const padding = 24;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;
  context.clearRect(0, 0, width, height);

  context.strokeStyle = "rgba(152, 162, 183, .12)";
  context.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const y = padding + (chartHeight / 4) * i;
    context.beginPath();
    context.moveTo(padding, y);
    context.lineTo(width - padding, y);
    context.stroke();
  }

  if (state.samples.length < 2) return;
  const maxValue = Math.max(
    1024,
    ...state.samples.flatMap((sample) => [sample.rx, sample.tx]),
  );

  const drawSeries = (key, color) => {
    context.beginPath();
    context.strokeStyle = color;
    context.lineWidth = 2;
    context.shadowColor = color;
    context.shadowBlur = 8;

    state.samples.forEach((sample, index) => {
      const x = padding + (chartWidth * index) / (state.samples.length - 1);
      const y = padding + chartHeight - (sample[key] / maxValue) * chartHeight;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
    context.shadowBlur = 0;
  };

  drawSeries("rx", "#35d4e7");
  drawSeries("tx", "#56dfa1");
}

function renderPorts(snapshot) {
  const body = document.getElementById("portsBody");
  const sorted = [...snapshot.ports].sort((a, b) =>
    Number(a.port) - Number(b.port),
  );

  body.innerHTML = sorted.length
    ? sorted.map((item) => `
      <tr>
        <td class="endpoint">${escapeHtml(item.port)}</td>
        <td><span class="protocol ${item.protocol.toLowerCase()}">${escapeHtml(item.protocol)}</span></td>
        <td>${escapeHtml(item.connections)}</td>
        <td>${escapeHtml(item.states.join(", ") || "—")}</td>
        <td>${escapeHtml(item.processes.join(", ") || "—")}</td>
      </tr>
    `).join("")
    : `<tr><td colspan="5">پورت فعال یا دسترسی لازم یافت نشد.</td></tr>`;
}

function renderConnections(snapshot) {
  const body = document.getElementById("connectionsBody");
  const sorted = [...snapshot.connections].slice(0, 300);

  body.innerHTML = sorted.length
    ? sorted.map((item) => {
        const local = `${item.localAddress}:${item.localPort}`;
        const remote = item.remotePort
          ? `${item.remoteAddress}:${item.remotePort}`
          : "—";
        const process = item.processName
          ? `${item.processName}${item.pid ? ` (${item.pid})` : ""}`
          : (item.pid || "—");
        return `
          <tr>
            <td><span class="protocol ${item.protocol.toLowerCase()}">${escapeHtml(item.protocol)}</span></td>
            <td>${escapeHtml(item.state || "—")}</td>
            <td class="endpoint">${escapeHtml(local)}</td>
            <td class="endpoint">${escapeHtml(remote)}</td>
            <td>${escapeHtml(process)}</td>
          </tr>
        `;
      }).join("")
    : `<tr><td colspan="5">اتصالی پیدا نشد.</td></tr>`;
}

function calculateInterfaceRates(interfaces, elapsed, previousInterfaces) {
  const previous = new Map(previousInterfaces.map((item) => [item.name, item]));
  const rates = new Map();
  let rx = 0;
  let tx = 0;

  for (const current of interfaces) {
    const old = previous.get(current.name);
    const rate = (counter, priorCounter) =>
      old ? Math.max(0, current[counter] - old[priorCounter]) / elapsed : 0;
    const currentRate = {
      rxBytes: rate("rxBytes", "rxBytes"),
      txBytes: rate("txBytes", "txBytes"),
      rxPackets: rate("rxPackets", "rxPackets"),
      txPackets: rate("txPackets", "txPackets"),
    };
    rates.set(current.name, currentRate);
    rx += currentRate.rxBytes;
    tx += currentRate.txBytes;
  }

  return { rates, rx, tx };
}

function renderInterfaces(interfaces, rates) {
  const body = document.getElementById("interfacesBody");
  body.innerHTML = interfaces.length
    ? interfaces.map((item) => {
        const rate = rates.get(item.name) || {
          rxBytes: 0,
          txBytes: 0,
          rxPackets: 0,
          txPackets: 0,
        };
        return `
          <tr>
            <td>${escapeHtml(item.name)}</td>
            <td class="endpoint">${escapeHtml(formatBytes(rate.rxBytes))}</td>
            <td class="endpoint">${escapeHtml(formatCount(rate.rxPackets))}</td>
            <td class="endpoint">${escapeHtml(formatCount(item.rxPackets))}</td>
            <td class="endpoint">${escapeHtml(formatBytes(rate.txBytes))}</td>
            <td class="endpoint">${escapeHtml(formatCount(rate.txPackets))}</td>
            <td class="endpoint">${escapeHtml(formatCount(item.txPackets))}</td>
          </tr>
        `;
      }).join("")
    : `<tr><td colspan="7">آمار اینترفیس‌ها در دسترس نیست.</td></tr>`;
}

async function refresh() {
  try {
    const response = await fetch("/api/snapshot", { cache: "no-store" });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `HTTP ${response.status}`);
    }
    const snapshot = await response.json();

    const elapsed = state.previousInterfaces
      ? Math.max(0.001, (Date.now() - state.previousInterfaces.time) / 1000)
      : 1;
    const { rates, rx, tx } = calculateInterfaceRates(
      snapshot.interfaces,
      elapsed,
      state.previousInterfaces?.interfaces || [],
    );

    state.previousInterfaces = {
      time: Date.now(),
      interfaces: snapshot.interfaces,
    };
    state.samples.push({ rx, tx });
    if (state.samples.length > 60) state.samples.shift();

    document.getElementById("activePorts").textContent = snapshot.ports.length;
    document.getElementById("connections").textContent = snapshot.connections.length;
    document.getElementById("rxRate").textContent = formatBytes(rx);
    document.getElementById("txRate").textContent = formatBytes(tx);
    document.getElementById("updatedAt").textContent = formatTimestamp(snapshot.timestamp);
    document.getElementById("statusText").textContent = "متصل";
    document.getElementById("status").classList.remove("error");
    document.getElementById("status").title = "";

    renderInterfaces(snapshot.interfaces, rates);
    renderPorts(snapshot);
    renderConnections(snapshot);
    drawChart();
  } catch (error) {
    document.getElementById("statusText").textContent = "خطا در خواندن آمار";
    document.getElementById("status").classList.add("error");
    document.getElementById("status").title = error.message;
  }
}

window.addEventListener("resize", drawChart);
refresh();
setInterval(refresh, 2000);
