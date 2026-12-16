import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "ResumePilot AI. Understand how your resume matches a job.";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#102f25", color: "#f6f8f0", padding: 68,
      flexDirection: "column", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 32, fontWeight: 700 }}>
        <div style={{ display: "flex", background: "#d9ee96", color: "#102f25", borderRadius: 14, padding: "4px 12px", fontSize: 34 }}>↗</div>
        ResumePilot AI
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 30 }}>
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 625, fontSize: 68, fontWeight: 700, lineHeight: 1.04 }}>
          <span>Know what to improve</span>
          <span style={{ color: "#d9ee96" }}>before you apply.</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: 350, padding: 26, gap: 15, borderRadius: 24, background: "#1e4637", border: "2px solid #608d76" }}>
          <span style={{ fontSize: 25, fontWeight: 700 }}>Example match report</span>
          {["Required skills", "Preferred skills", "Skill gaps"].map((label, index) => (
            <div key={label} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 22, color: "#e5f3e8" }}>
              <span style={{ width: 12, height: 12, borderRadius: 6, background: index === 2 ? "#ffca8c" : "#d9ee96" }} />
              {label}
            </div>
          ))}
        </div>
      </div>
      <div style={{ fontSize: 28, color: "#c7d9ce" }}>Resume analysis and explainable job matching for students</div>
    </div>, size,
  );
}
