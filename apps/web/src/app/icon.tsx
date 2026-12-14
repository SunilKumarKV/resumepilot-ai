import { ImageResponse } from "next/og";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%",
      background: "#10392d", color: "#e6f6a8", borderRadius: 15, fontSize: 42, fontWeight: 700 }}>
      ↗
    </div>, size,
  );
}
