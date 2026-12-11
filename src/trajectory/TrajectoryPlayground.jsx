import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./trajectory.css";

const ROOT = `${import.meta.env.BASE_URL}trajectory-playground/`;
const LEVELS = [
  { id: "nonprivate", label: "Non-noise" },
  { id: "private", label: "Private (DP σ = 0.1)" },
];
const DATASETS = [
  { id: "ngsim-i80", label: "NGSIM I-80" },
  { id: "ngsim-us101", label: "NGSIM US-101" },
  { id: "iot", label: "IoT" },
];
const METRICS = [
  { key: "mia", label: "MIA ROC-AUC", category: "Privacy" },
  { key: "tpr_at_fpr_001", label: "TPR @ 1% FPR", category: "Privacy" },
  { key: "tpr_at_fpr_005", label: "TPR @ 5% FPR", category: "Privacy" },
  { key: "density_error", label: "Density error", category: "Utility" },
  { key: "pattern_error", label: "Pattern error", category: "Utility" },
  { key: "trip_error", label: "Trip error", category: "Utility" },
  { key: "length_error", label: "Length error", category: "Utility" },
];
const valueOf = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
const fmt = (v) => valueOf(v) === null ? "Not available" : Number(v).toFixed(4);
const mediaUrl = (relative) => {
  // Manifest paths must be relative to public/trajectory-playground/.
  if (typeof relative !== "string" || !relative || relative.startsWith("/") ||
      relative.includes("..") || /^(?:https?:|data:|javascript:)/i.test(relative)) return null;
  return ROOT + relative.split("/").map(encodeURIComponent).join("/");
};

function MediaCard({ title, src, type, alt }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <article className="panel tp-media-card">
      <div className="tp-card-heading"><h3>{title}</h3><span className="tp-chip">{type === "video" ? "Playback" : "Density"}</span></div>
      {src && !failed ? (
        type === "video" ? (
          <video key={src} controls playsInline preload="metadata" src={src}
            onError={() => setFailed(true)} aria-label={alt} />
        ) : (
          <img key={src} src={src} alt={alt} onError={() => setFailed(true)} />
        )
      ) : (
        <div className="tp-empty"><span aria-hidden="true">{type === "video" ? "▷" : "▦"}</span>
          <strong>{src && failed ? "File not found" : "Results not added yet"}</strong>
          <small>{src && failed ? "Check the path in results.json" : "Add the file and update results.json"}</small>
        </div>
      )}
    </article>
  );
}

const privacyZoomRanges = {
  mia: [0.50, 0.59],
  tpr_at_fpr_005: [0.03, 0.11],
  tpr_at_fpr_001: [0.00, 0.04],
};

// Pad both ends of a local utility range; round outward to readable ticks.
// Equal values still receive a non-degenerate range. Errors are nonnegative.
function utilityZoomRange(values) {
  if (values.length !== LEVELS.length || values.some((v) => v < 0)) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low;
  const padding = span > 0 ? span * 0.20 : Math.max(high * 0.10, 0.00001);
  const step = 10 ** Math.floor(Math.log10(padding));
  const min = Math.max(0, Math.floor((low - padding) / step) * step);
  const max = Math.ceil((high + padding) / step) * step;
  return { range: [min, max], digits: Math.max(4, -Math.floor(Math.log10(step))) };
}

function MetricBars({ records, metric }) {
  const items = LEVELS.map((level) => ({ ...level, value: valueOf(records?.[level.id]?.metrics?.[metric.key]) }));
  const highest = Math.max(0, ...items.map((item) => item.value ?? 0));
  const isUtility = metric.category === "Utility";
  const utilityZoom = isUtility ? utilityZoomRange(items.map((item) => item.value).filter((v) => v !== null)) : null;
  const zoomRange = isUtility ? utilityZoom?.range : privacyZoomRanges[metric.key];
  const scaleDigits = utilityZoom?.digits ?? 2;
  const nonNoise = items.find((item) => item.id === "nonprivate")?.value;
  const privateValue = items.find((item) => item.id === "private")?.value;
  const delta = nonNoise != null && privateValue != null ? privateValue - nonNoise : null;
  const percent = delta !== null && nonNoise > 0 ? 100 * delta / nonNoise : null;
  const signed = (v, digits) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}`;
  const useZoom = zoomRange && items.some((item) => item.value !== null) &&
    items.every(({ value }) => value === null || (value >= zoomRange[0] && value <= zoomRange[1]));
  const [min, max] = useZoom ? zoomRange : [0, highest];
  return (
    <div className="tp-bar-card">
      <strong>{metric.label}</strong>
      {useZoom && <small>Zoomed scale{min > 0 ? " (nonzero baseline)" : ""}: {min.toFixed(scaleDigits)}–{max.toFixed(scaleDigits)}</small>}
      {items.map((item) => (
        <div className="tp-bar-row" key={item.id}>
          <span>{item.label}</span>
          <div className="tp-bar-track">
            {item.value !== null && max > min && (
              <div className="tp-bar" style={{ width: `${Math.max(useZoom ? 0 : 1, 100 * (item.value - min) / (max - min))}%` }} />
            )}
          </div>
          <span className="tp-bar-value">{item.value === null ? "—" : fmt(item.value)}</span>
        </div>
      ))}
      {isUtility && delta !== null && (
        <div className="tp-utility-delta">
          <small>Change (private − non-noise)</small>
          <strong>{signed(delta, 6)}{percent !== null && ` (${signed(percent, 1)}%)`}</strong>
          <small>{delta < 0 ? "Lower error · better fidelity" : delta > 0 ? "Higher error · worse fidelity" : "No change in error"}</small>
        </div>
      )}
      <small>{metric.key === "mia" ? "ROC-AUC near 0.5 suggests an attack close to random guessing." : metric.key === "tpr_at_fpr_001" ? "Lower TPR at a fixed 1% false-positive rate means fewer members detected by this attack." : metric.key === "tpr_at_fpr_005" ? "Lower TPR at a fixed 5% false-positive rate means fewer members detected by this attack." : "Lower error indicates better fidelity."}</small>
    </div>
  );
}

export default function TrajectoryPlayground({ profile, setProfile, mode = "standalone" }) {
  const datasetId = DATASETS.some((d) => d.id === profile.datasetId) ? profile.datasetId : "ngsim-i80";
  const [privacyId, setPrivacyId] = useState("nonprivate");
  const [manifest, setManifest] = useState(null);
  const [loadError, setLoadError] = useState("");
  const realRef = useRef(null);
  const synthRef = useRef(null);
  const [mediaErrors, setMediaErrors] = useState({});

  useEffect(() => {
    let live = true;
    fetch(`${ROOT}results.json`, { cache: "no-store" })
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then((data) => { if (live) { setManifest(data); setLoadError(""); } })
      .catch((err) => { if (live) setLoadError(`Could not load results.json: ${err.message}`); });
    return () => { live = false; };
  }, []);

  const dataset = manifest?.datasets?.[datasetId];
  const selection = dataset?.configurations?.[privacyId];
  const records = dataset?.configurations;
  const realVideo = mediaUrl(dataset?.real?.video);
  const syntheticVideo = mediaUrl(selection?.video);
  const realDensity = mediaUrl(dataset?.real?.density);
  const syntheticDensity = mediaUrl(selection?.density);
  const csvUrl = mediaUrl(selection?.csv);
  const miaMeta = manifest?.mia_metric ?? {};
  const comparablePrivacy = miaMeta.lower_is_better === true && !!miaMeta.name && miaMeta.name !== "UNSPECIFIED";
  const selectedMetrics = selection?.metrics ?? {};
  const validMetrics = METRICS.filter((metric) => valueOf(selectedMetrics[metric.key]) !== null).length;
  const utilityMetrics = METRICS.filter((metric) => metric.category === "Utility");
  const tradeoffReady = comparablePrivacy && LEVELS.every((level) => {
    const record = records?.[level.id]?.metrics;
    return valueOf(record?.mia) !== null && valueOf(record?.tpr_at_fpr_005) !== null && utilityMetrics.every((m) => valueOf(record?.[m.key]) !== null);
  });
  const tradeoffPoints = useMemo(() => {
    if (!tradeoffReady) return [];
    // Equal weighting of normalized utility errors, scaled by maximum within this dataset.
    // This is a descriptive visualization index, not a validated scientific score.
    const scale = Object.fromEntries(utilityMetrics.map((m) =>
      [m.key, Math.max(1e-12, ...LEVELS.map((l) => records[l.id].metrics[m.key]))]));
    return LEVELS.map((l) => ({
      label: l.label,
      id: l.id,
      x: utilityMetrics.reduce((sum, m) => sum + records[l.id].metrics[m.key] / scale[m.key], 0) / utilityMetrics.length,
      y: records[l.id].metrics.mia,
    }));
  }, [tradeoffReady, records]);

  function playBoth() {
    for (const video of [realRef.current, synthRef.current]) {
      if (video) { video.currentTime = 0; video.play().catch(() => {}); }
    }
  }
  function pauseBoth() { realRef.current?.pause(); synthRef.current?.pause(); }
  // Wrapped video rendering lets the joint playback controls reference actual video elements.
  const videoPanel = (title, url, ref, isSynthetic) => (
    <article className="panel tp-media-card">
      <div className="tp-card-heading"><h3>{title}</h3><span className="tp-chip">Playback</span></div>
      {url && !mediaErrors[url] ? (
        <video key={url} ref={ref} controls playsInline preload="metadata" src={url}
          onError={() => setMediaErrors((old) => ({ ...old, [url]: true }))} />
      ) : (
        <div className="tp-empty"><span aria-hidden="true">▷</span>
          <strong>{url ? "Video file not found" : "Video not added yet"}</strong>
          <small>{isSynthetic ? `${datasetId}/${privacyId}/synthetic_video.mp4` : `${datasetId}/real_video.mp4`}</small>
        </div>
      )}
    </article>
  );

  return (
    <section className="page tp-page">
      {mode === "standalone" && (<>
      <div className="page-header">
        <div><span className="eyebrow">PAIR / privacy-preserving synthetic trajectories</span>
          <h1>Synthetic Trajectory</h1>
          <p className="muted">Compare real and synthetic vehicle trajectories, explore mobility patterns, and evaluate data quality.</p>
        </div>
      </div>
      </>)}
      <div className="panel tp-settings">
        {mode === "standalone" && (<>
        <div><label htmlFor="tp-dataset">Dataset</label><select id="tp-dataset" value={datasetId}
          onChange={(event) => setProfile((p) => ({ ...p, datasetId: event.target.value }))}>
          {DATASETS.map((d) => <option value={d.id} key={d.id}>{d.label}</option>)}
        </select></div>
        </>)}
        <div><label htmlFor="tp-privacy">Privacy setting</label><select id="tp-privacy" value={privacyId}
          onChange={(event) => setPrivacyId(event.target.value)}>
          {LEVELS.map((p) => <option value={p.id} key={p.id}>{p.label}</option>)}
        </select></div>
        <div className="tp-config-note">
          <span>Experiment</span>
          <strong>
            {selection?.dp_enabled === true
              ? `DP enabled${typeof selection.sigma === "number"
                  ? ` · σ = ${selection.sigma}`
                  : " · σ not specified"}`
              : selection?.dp_enabled === false
                ? "Non-noise"
                : "Not configured"}
          </strong>
          {selection?.dp_enabled === true && <small>Weak-but-sufficient DP</small>}
        </div>

      </div>
      {loadError && <div className="panel tp-error" role="alert">{loadError}</div>}
      {mode !== "tradeoffs" && (<>
      <div className="tp-section-head"><h2>Trajectory playback</h2><span className="muted">Real and synthetic views</span></div>
      <div className="tp-two-col">
        {videoPanel("Real trajectories", realVideo, realRef, false)}
        {videoPanel("Synthetic trajectories", syntheticVideo, synthRef, true)}
      </div>
      <div className="tp-action-row">
        <button type="button" onClick={playBoth} disabled={!realVideo || !syntheticVideo}>Restart and play both</button>
        <button type="button" className="secondary-button compact-button" onClick={pauseBoth}>Pause both</button>
      </div>
      <div className="tp-section-head"><h2>Density map comparison</h2><span className="muted">Geographic extent should match across panels</span></div>
      <div className="tp-two-col">
        <MediaCard key={`real-${datasetId}`} title="Real density" src={realDensity} type="image" alt="Real trajectory density map" />
        <MediaCard key={`synthetic-${datasetId}-${privacyId}`} title="Synthetic density" src={syntheticDensity} type="image" alt="Synthetic trajectory density map" />
      </div>

      <div className="tp-section-head"><h2>Measured evaluation</h2></div>
      <div className="tp-metric-grid">
        {METRICS.map((metric) => <div className="tp-metric" key={metric.key}>
          <span>{metric.category}</span><strong>{metric.label}</strong><b>{fmt(selectedMetrics[metric.key])}</b>
        </div>)}
      </div>
      </>)}
      {mode !== "preview" && (<>
      <div className="tp-section-head"><h2>Privacy–utility tradeoffs</h2><span className="muted">Compare both settings within {DATASETS.find((d) => d.id === datasetId)?.label}</span></div>

      {["Privacy", "Utility"].map((category) => {
        const metrics = METRICS.filter((m) => m.category === category);
        return (
          <section className="panel tp-tradeoff-panel" key={category} aria-label={`${category} metrics`}>
            <div className="tp-section-head">
              <h3>{category} metrics</h3>
              <span className="muted">{category === "Privacy" ? "Membership inference attack evaluation" : "Synthetic trajectory fidelity"}</span>
            </div>
            <div className="tp-table-wrap">
              <table className="tp-table"><thead><tr><th>Privacy setting</th>{metrics.map((m) => <th key={m.key}>{m.label}</th>)}</tr></thead>
                <tbody>{LEVELS.map((level) => <tr key={level.id} className={privacyId === level.id ? "tp-selected" : ""}>
                  <th>{level.label}</th>{metrics.map((m) => <td key={m.key}>{valueOf(records?.[level.id]?.metrics?.[m.key]) === null ? "—" : fmt(records[level.id].metrics[m.key])}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {category === "Utility" && <small className="muted">Each error uses its own local scale for the selected dataset. Compare values within a card, not bar lengths across cards.</small>}
            <div className={`tp-bar-grid ${category === "Privacy" ? "tp-privacy-grid" : ""}`}>{metrics.map((m) => <MetricBars key={m.key} metric={m} records={records} />)}</div>
          </section>
        );
      })}

      </>)}
      {mode === "standalone" && <div className="tp-action-row"><Link to="/tradeoffs?technique=dp-synthetic" className="tp-download-link">Synthetic data tradeoffs →</Link>
        <Link to="/onboarding" className="tp-plain-link">Back to dataset selection</Link></div>}
    </section>
  );
}
