import { ImageResponse } from "next/og";
import { BrandMark } from "../components/brand-mark";

const size = { width: 1200, height: 630 };
const contentType = "image/png";
const alt = "ResumePilot AI. Understand how your resume matches a job.";
const palettes = {
  light: { canvas: "#f4f6f0", ink: "#173329", muted: "#425b4f", emphasis: "#17614a",
    accent: "#ddefa1", panel: "#ffffff", border: "#9eafa0", warning: "#8a5108" },
  dark: { canvas: "#102f25", ink: "#f6f8f0", muted: "#c7d9ce", emphasis: "#d9ee96",
    accent: "#d9ee96", panel: "#1e4637", border: "#608d76", warning: "#ffca8c" },
};

export function generateImageMetadata() {
  return ["dark", "light"].map((id) => ({ id, size, contentType, alt: `${alt} ${id === "dark" ? "Dark" : "Light"} preview.` }));
}

export default async function OpenGraphImage({ id }: { id: Promise<string> }) {
  const colors = (await id) === "light" ? palettes.light : palettes.dark;
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: colors.canvas, color: colors.ink, padding: 68,
      flexDirection: "column", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 32, fontWeight: 700 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 50, height: 50,
          background: colors.accent, color: "#102f25", borderRadius: 14 }}><BrandMark size={32} /></div>
        ResumePilot AI
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 30 }}>
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 625, fontSize: 68, fontWeight: 700, lineHeight: 1.04 }}>
          <span>Know what to improve</span>
          <span style={{ color: colors.emphasis }}>before you apply.</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: 350, padding: 26, gap: 15, borderRadius: 24,
          background: colors.panel, border: `2px solid ${colors.border}` }}>
          <span style={{ fontSize: 25, fontWeight: 700 }}>Example match report</span>
          {["Required skills", "Preferred skills", "Skill gaps"].map((label, index) => (
            <div key={label} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 22, color: colors.ink }}>
              <span style={{ width: 12, height: 12, borderRadius: 6, background: index === 2 ? colors.warning : colors.emphasis }} />
              {label}
            </div>
          ))}
        </div>
      </div>
      <div style={{ fontSize: 28, color: colors.muted }}>Resume analysis and explainable job matching for students</div>
    </div>, size,
  );
}
