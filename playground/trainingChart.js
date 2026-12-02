// Also embedded in the portable playground by assemble.py.
let nextChartId = 0;

export function mountTrainingChart(container, runs) {
  if (!runs?.fl || !runs?.tappfl) {
    container.textContent = "Training history is unavailable for this result bundle.";
    return;
  }
  const phases = [
    { name: "Standard FL", run: runs.fl, color: "var(--accent, var(--fl))" },
    { name: "TAPPFL", run: runs.tappfl, color: "var(--signal, var(--tp))" },
  ];
  container.innerHTML = `
    <p>TAPPFL starts from a federated learning checkpoint. Play the two phases to follow the global loss at each round.</p>
    <div style="display:flex; align-items:center; flex-wrap:wrap; gap:1rem">
      <label>Training loss <select aria-label="Training loss series">
        <option value="">Global model</option>
        ${runs.fl.clients.map((_, i) => `<option value="${i}">Client ${i + 1} and global model</option>`).join("")}
      </select></label>
      <label>Loss scale <select aria-label="Loss scale">
        <option value="log" selected>Logarithmic</option>
        <option value="linear">Linear</option>
      </select></label>
      <button type="button" class="secondary-button compact-button btn">Play loss</button>
      <button type="button" class="secondary-button compact-button btn" disabled>Show full history</button>
    </div>
    <svg width="100%" role="img" aria-label="Recorded training loss, Standard FL followed by TAPPFL"></svg>
    <p data-round style="font-variant-numeric:tabular-nums"></p>`;
  const svg = container.querySelector("svg");
  const [seriesSelect, scaleSelect] = container.querySelectorAll("select");
  const [button, fullHistory] = container.querySelectorAll("button");
  const readout = container.querySelector("[data-round]");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = null;
  let progress = null;
  let rounds = [];
  let reveal;
  let marker;
  const clipId = `training-clip-${++nextChartId}`;

  function draw() {
    const width = Math.max(300, container.clientWidth);
    const half = width / 2;
    const top = 61, bottom = 205;
    svg.setAttribute("viewBox", `0 0 ${width} 242`);
    rounds = [];
    const parts = [`<defs><clipPath id="${clipId}"><rect width="${width}" height="242"/></clipPath></defs>`];
    const label = (x, y, words, anchor = "middle", color = "currentColor") =>
      `<text x="${x}" y="${y}" text-anchor="${anchor}" style="fill:${color};font:12px sans-serif">${words}</text>`;
    parts.push(label(half, 16, "FL checkpoint"));
    parts.push(`<line x1="${half}" x2="${half}" y1="22" y2="${bottom}" stroke="currentColor" opacity=".5" stroke-dasharray="4 4"/>`);

    phases.forEach(({ name, run, color }, index) => {
      const left = half * index + 43, right = half * (index + 1) - 14;
      const client = seriesSelect.value === "" ? [] : run.clients[Number(seriesSelect.value)];
      const global = run.global;
      const points = global.concat(client.filter(Boolean));
      const logarithmic = scaleSelect.value === "log";
      const signed = logarithmic && points.some(([, loss]) => loss <= 0);
      // A fixed 0.01-loss transition keeps the signed scale stable across clients.
      const scaled = (v) => {
        if (signed) return Math.sign(v) * Math.log1p(Math.abs(v) / 0.01);
        return logarithmic ? Math.log10(v) : v;
      };
      const unscaled = (v) => {
        if (signed) return Math.sign(v) * 0.01 * Math.expm1(Math.abs(v));
        return logarithmic ? 10 ** v : v;
      };
      const values = points.map(([, loss]) => scaled(loss));
      const low = Math.min(...values), high = Math.max(...values);
      const x = (step) => left + step / global[global.length - 1][0] * (right - left);
      const y = (loss) => bottom - (scaled(loss) - low) / (high - low || 1) * (bottom - top);
      const path = (series) => {
        let start = true;
        return series.map(point => {
          if (!point) { start = true; return ""; }
          const command = start ? "M" : "L";
          start = false;
          return command + x(point[0]).toFixed(2) + "," + y(point[1]).toFixed(2);
        }).join(" ");
      };
      const center = (left + right) / 2;
      parts.push(label(center, 37, name, "middle", color));
      const scaleName = signed ? "signed log" : scaleSelect.value;
      parts.push(label(center, 53, `Loss (${scaleName})`));
      for (const fraction of [0, 0.5, 1]) {
        const position = bottom - fraction * (bottom - top);
        const scaledTick = low + fraction * (high - low);
        const loss = unscaled(scaledTick);
        parts.push(label(left - 5, position + 4, Number(loss.toPrecision(2)).toString(), "end"));
        parts.push(`<line x1="${left}" x2="${right}" y1="${position}" y2="${position}" stroke="currentColor" opacity=".16"/>`);
      }
      for (const round of [1, Math.ceil(global.length / 2), global.length]) {
        parts.push(label(x(global[round - 1][0]), bottom + 17, round));
      }
      parts.push(label(center, 239, "Training round"));
      parts.push(`<g clip-path="url(#${clipId})" stroke="${color}" fill="none">`);
      if (client.length) parts.push(`<path d="${path(client)}" stroke-width="1.5" opacity=".65" stroke-dasharray="3 2"/>`);
      parts.push(`<path d="${path(global)}" stroke-width="3" stroke-linejoin="round"/>`);
      for (const [i, [step, loss]] of global.entries()) {
        rounds.push({ name, round: i + 1, loss, x: x(step), y: y(loss), color });
        parts.push(`<circle cx="${x(step)}" cy="${y(loss)}" r="2.5" fill="${color}"><title>${name}, round ${i + 1}, global loss ${loss}</title></circle>`);
      }
      parts.push("</g>");
    });
    parts.push('<circle data-marker r="6" fill="none" stroke-width="2" />');
    svg.innerHTML = parts.join("");
    reveal = svg.querySelector("clipPath rect");
    marker = svg.querySelector("[data-marker]");
    showProgress();
  }

  function showProgress() {
    if (progress === null) {
      reveal.setAttribute("width", svg.viewBox.baseVal.width);
      marker.setAttribute("visibility", "hidden");
      readout.textContent = "";
      return;
    }
    const position = progress * (rounds.length - 1);
    const index = Math.floor(position);
    const current = rounds[index];
    const next = rounds[Math.min(index + 1, rounds.length - 1)];
    const fraction = reducedMotion.matches ? 0 : position - index;
    const edge = current.x + fraction * (next.x - current.x);
    reveal.setAttribute("width", edge + 2.5);
    marker.setAttribute("visibility", "visible");
    marker.setAttribute("cx", current.x);
    marker.setAttribute("cy", current.y);
    marker.setAttribute("stroke", current.color);
    readout.textContent = `${current.name} · Round ${current.round} · Global loss ${current.loss}`;
  }

  function pause() {
    cancelAnimationFrame(frame);
    frame = null;
  }

  fullHistory.onclick = () => {
    pause();
    progress = null;
    showProgress();
    button.textContent = "Play loss";
    fullHistory.disabled = true;
  };
  button.onclick = () => {
    if (frame !== null) {
      pause();
      button.textContent = "Resume loss";
      return;
    }
    if (progress === null || progress === 1) progress = 0;
    const duration = (rounds.length - 1) * 400;
    const start = performance.now() - progress * duration;
    button.textContent = "Pause loss";
    fullHistory.disabled = false;
    function tick(now) {
      progress = Math.max(0, Math.min(1, (now - start) / duration));
      showProgress();
      if (progress < 1) frame = requestAnimationFrame(tick);
      else {
        frame = null;
        button.textContent = "Replay loss";
      }
    }
    tick(performance.now());
  };
  seriesSelect.onchange = draw;
  scaleSelect.onchange = draw;
  draw();
  const observer = new ResizeObserver(draw);
  observer.observe(container);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    container.replaceChildren();
  };
}
