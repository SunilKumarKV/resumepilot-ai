import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "ResumePilot AI. Know what to improve before you apply.";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#102f25", color: "#f6f8f0", padding: 76,
      flexDirection: "column", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 700 }}>
        <div style={{ background: "#d9ee96", color: "#102f25", borderRadius: 14, padding: "2px 12px", fontSize: 36 }}>↗</div>
        ResumePilot AI
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.03 }}>Know what to improve</div>
        <div style={{ fontSize: 76, fontWeight: 700, color: "#d9ee96", lineHeight: 1.03 }}>before you apply.</div>
      </div>
      <div style={{ fontSize: 31, color: "#c7d9ce" }}>Resume analysis and explainable job matching</div>
    </div>, size,
  );
}
