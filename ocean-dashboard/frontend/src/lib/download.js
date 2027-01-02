export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const FONT = "'Segoe UI', system-ui, sans-serif";

// Draw a graph, with its title and legend, as a picture at three times the screen size.
export async function saveGraph(svg, { title, subtitle, legend, theme, type, filename }) {
  const { width, height } = svg.getBoundingClientRect();
  const copy = svg.cloneNode(true);
  copy.querySelectorAll(".recharts-tooltip-cursor").forEach((n) => n.remove());
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", width); copy.setAttribute("height", height);
  copy.setAttribute("style", `font-family: ${FONT}; font-size: 12px`);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await img.decode();

  const pad = 20, scale = 3, canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  // place the legend entries first, because they decide how tall the picture is
  ctx.font = `12px ${FONT}`;
  let x = pad, y = 78;
  const entries = legend.map((item) => {
    const w = 24 + ctx.measureText(item.name).width;
    if (x > pad && x + w > width + pad) { x = pad; y += 20; }
    const at = { ...item, x, y };
    x += w + 18;
    return at;
  });
  const top = entries.length ? y + 14 : 68;
  canvas.width = (width + pad * 2) * scale;
  canvas.height = (top + height + pad) * scale;
  ctx.scale(scale, scale);
  ctx.fillStyle = theme.surface;      // JPG has no transparency, so the background is always painted
  ctx.fillRect(0, 0, width + pad * 2, top + height + pad);
  ctx.fillStyle = theme.text;
  ctx.font = `600 17px ${FONT}`;
  ctx.fillText(title, pad, 34, width);
  ctx.fillStyle = theme.muted;
  ctx.font = `12px ${FONT}`;
  ctx.fillText(subtitle, pad, 54, width);
  for (const e of entries) {
    ctx.fillStyle = e.color; ctx.fillRect(e.x, e.y - 5, 16, 3);
    ctx.fillStyle = theme.text; ctx.fillText(e.name, e.x + 22, e.y);
  }
  ctx.drawImage(img, pad, top, width, height);
  const blob = await new Promise((done) => canvas.toBlob(done, type === "jpg" ? "image/jpeg" : "image/png", 0.94));
  if (!blob) throw new Error("The picture could not be made.");
  saveBlob(blob, `${filename}.${type}`);
}
