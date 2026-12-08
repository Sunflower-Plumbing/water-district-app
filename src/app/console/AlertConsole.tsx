"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MlMap } from "maplibre-gl";
import type { TerraDraw } from "terra-draw";

type District = { id: string; name: string; slug: string };
type Preview = { count: number; recipients: { address: string; phone: string }[] };

// Free OpenStreetMap-based tiles, no key needed. Swap for a paid provider later if needed.
const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const KANSAS_CENTER: [number, number] = [-97.5, 38.5];

export function AlertConsole({
  districts,
  sandbox,
  twilioReady,
}: {
  districts: District[];
  sandbox: boolean;
  twilioReady: boolean;
}) {
  const [districtId, setDistrictId] = useState(districts[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [mode, setMode] = useState<"freehand" | "polygon" | "select">("freehand");

  const mapDiv = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const drawRef = useRef<TerraDraw | null>(null);

  // Build the map and drawing tools once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const maplibregl = await import("maplibre-gl");
      const { TerraDraw, TerraDrawFreehandMode, TerraDrawPolygonMode, TerraDrawSelectMode } =
        await import("terra-draw");
      const { TerraDrawMapLibreGLAdapter } = await import("terra-draw-maplibre-gl-adapter");
      if (cancelled || !mapDiv.current) return;

      const map = new maplibregl.Map({
        container: mapDiv.current,
        style: MAP_STYLE,
        center: KANSAS_CENTER,
        zoom: 11,
      });
      map.addControl(new maplibregl.NavigationControl(), "top-right");
      mapRef.current = map;

      map.on("load", () => {
        const draw = new TerraDraw({
          adapter: new TerraDrawMapLibreGLAdapter({ map }),
          modes: [
            new TerraDrawFreehandMode(),
            new TerraDrawPolygonMode(),
            new TerraDrawSelectMode({
              flags: {
                freehand: { feature: { draggable: true, coordinates: { midpoints: true, draggable: true, deletable: true } } },
                polygon: { feature: { draggable: true, coordinates: { midpoints: true, draggable: true, deletable: true } } },
              },
            }),
          ],
        });
        draw.start();
        draw.setMode("freehand");
        draw.on("finish", () => setPreview(null));
        drawRef.current = draw;
      });
    })();
    return () => {
      cancelled = true;
      drawRef.current?.stop();
      mapRef.current?.remove();
    };
  }, []);

  // Load the district's service locations whenever the district changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!districtId) return;
    let stop = false;
    (async () => {
      const res = await fetch(`/api/operator/locations?district=${districtId}`);
      if (!res.ok || stop) return;
      const fc = await res.json();
      const apply = () => {
        const m = mapRef.current;
        if (!m) return;
        const src = m.getSource("locations") as { setData?: (d: unknown) => void } | undefined;
        if (src?.setData) src.setData(fc);
        else {
          m.addSource("locations", { type: "geojson", data: fc });
          m.addLayer({
            id: "locations",
            type: "circle",
            source: "locations",
            paint: {
              "circle-radius": 6,
              "circle-stroke-width": 1.5,
              "circle-stroke-color": "#ffffff",
              "circle-color": ["case", ["get", "subscribed"], "#1d6fd1", "#9aa3ad"],
            },
          });
        }
        const coords: [number, number][] = fc.features.map(
          (f: { geometry: { coordinates: [number, number] } }) => f.geometry.coordinates,
        );
        if (coords.length > 0) {
          const lngs = coords.map((c) => c[0]);
          const lats = coords.map((c) => c[1]);
          m.fitBounds(
            [
              [Math.min(...lngs), Math.min(...lats)],
              [Math.max(...lngs), Math.max(...lats)],
            ],
            { padding: 60, maxZoom: 15, duration: 0 },
          );
        }
      };
      if (map?.isStyleLoaded()) apply();
      else map?.once("load", apply);
    })();
    return () => {
      stop = true;
    };
  }, [districtId]);

  const zone = useCallback(() => {
    const features = drawRef.current?.getSnapshot() ?? [];
    const polys = features
      .filter((f) => f.geometry.type === "Polygon")
      .map((f) => f.geometry.coordinates);
    if (polys.length === 0) return null;
    return { type: "MultiPolygon", coordinates: polys };
  }, []);

  function changeMode(m: typeof mode) {
    setMode(m);
    drawRef.current?.setMode(m);
  }

  function clearDrawing() {
    drawRef.current?.clear();
    setPreview(null);
  }

  async function runPreview() {
    setNotice(null);
    const z = zone();
    if (!z) return setNotice({ kind: "err", text: "Draw the affected area on the map first." });
    setBusy(true);
    const res = await fetch("/api/operator/alerts/preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ districtId, zone: z }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) return setNotice({ kind: "err", text: json.error ?? "Preview failed." });
    setPreview(json);
  }

  async function send() {
    const z = zone();
    if (!z || !preview) return;
    const ok = window.confirm(
      `Send this alert to ${preview.count} address${preview.count === 1 ? "" : "es"}?` +
        (sandbox ? "\n\n(Dev mode: texts go to the Twilio Virtual Phone, not real customers.)" : ""),
    );
    if (!ok) return;
    setBusy(true);
    const res = await fetch("/api/operator/alerts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ districtId, zone: z, message }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) return setNotice({ kind: "err", text: json.error ?? "Send failed." });
    setNotice({
      kind: json.failed ? "err" : "ok",
      text: `Sent ${json.sent} of ${json.recipients}${json.failed ? `, ${json.failed} failed` : ""}.`,
    });
  }

  return (
    <div className="console">
      <aside className="panel">
        <h1>Send an alert</h1>
        {sandbox && (
          <p className="banner">Dev mode: all texts go to the Twilio Virtual Phone.</p>
        )}
        {!twilioReady && <p className="banner warn">Twilio isn&apos;t connected yet. Preview works; sending doesn&apos;t.</p>}

        {districts.length > 1 && (
          <label>
            District
            <select value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div>
          <p className="label">1. Draw the affected area</p>
          <div className="seg">
            <button className={mode === "freehand" ? "on" : ""} onClick={() => changeMode("freehand")}>
              Freehand
            </button>
            <button className={mode === "polygon" ? "on" : ""} onClick={() => changeMode("polygon")}>
              Point-by-point
            </button>
            <button className={mode === "select" ? "on" : ""} onClick={() => changeMode("select")}>
              Adjust
            </button>
            <button onClick={clearDrawing}>Clear</button>
          </div>
          <p className="hint">Blue dots have someone signed up; gray dots don&apos;t.</p>
        </div>

        <label>
          2. Message
          <textarea
            rows={4}
            maxLength={300}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Water main break on Sample Rd. Service off until about 3 PM."
          />
          <span className="hint">
            Texts start with the district name and end with &quot;Reply STOP to opt out.&quot;
          </span>
        </label>

        <button onClick={runPreview} disabled={busy}>
          3. Preview who gets it
        </button>

        {preview && (
          <div className="preview">
            <p>
              <strong>{preview.count}</strong> address{preview.count === 1 ? "" : "es"} will get this
              text.
            </p>
            <ul>
              {preview.recipients.slice(0, 50).map((r, i) => (
                <li key={i}>
                  {r.address} — {r.phone}
                </li>
              ))}
            </ul>
            <button className="primary" onClick={send} disabled={busy || !message.trim() || preview.count === 0}>
              4. Send alert
            </button>
          </div>
        )}

        {notice && <p className={notice.kind}>{notice.text}</p>}
      </aside>
      <div ref={mapDiv} className="map" />
    </div>
  );
}
