import QRCode from "qrcode";
import type { Listing } from "./api";
import { BUYER, SELLER, WORD_1, WORD_2 } from "./Logo";

/** Draw a WhatsApp Status flyer (1080x1920) for one gig and download it. */
export async function downloadFlyer(listing: Listing, siteUrl: string) {
  const W = 1080, H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const cream = "#f7f5ee", ink = "#14201a", green = "#0f7a3d", muted = "#5f6f66";

  ctx.fillStyle = cream; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = green; ctx.fillRect(0, 0, W, 28);

  ctx.save();
  ctx.translate(80 - 12 * 0.95, 80 - 10 * 0.95);
  ctx.scale(0.95, 0.95);
  for (const [path, color] of [[SELLER, green], [BUYER, ink], [WORD_1, green], [WORD_2, ink]]) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  ctx.restore();

  ctx.fillStyle = green;
  ctx.font = "800 38px Inter, system-ui, sans-serif";
  ctx.fillText(listing.category.toUpperCase(), 80, 262);

  ctx.fillStyle = ink;
  ctx.font = "900 92px Inter, system-ui, sans-serif";
  wrap(ctx, listing.title, 80, 375, W - 160, 104, 4);

  ctx.fillStyle = green;
  ctx.font = "900 120px Inter, system-ui, sans-serif";
  ctx.fillText(`₦${listing.price.toLocaleString("en-NG")}`, 80, 820);

  ctx.fillStyle = muted;
  ctx.font = "500 44px Inter, system-ui, sans-serif";
  wrap(ctx, listing.description, 80, 920, W - 160, 58, 4);

  ctx.fillStyle = ink;
  ctx.font = "700 46px Inter, system-ui, sans-serif";
  ctx.fillText(`by ${listing.seller}${listing.location ? ` · ${listing.location}` : ""}`, 80, 1180);
  if (listing.completedJobs > 0) {
    ctx.fillStyle = green;
    ctx.fillText(`✓ ${listing.completedJobs} job${listing.completedJobs === 1 ? "" : "s"} completed on HustleBoard`, 80, 1245);
  }

  const url = `${siteUrl}?gig=${listing.id}`;
  const qr = await QRCode.toDataURL(url, { width: 520, margin: 2, color: { dark: ink, light: "#ffffff" } });
  const img = new Image();
  await new Promise((resolve) => { img.onload = resolve; img.src = qr; });
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, (W - 540) / 2, 1290, 540, 540, 36); ctx.fill();
  ctx.strokeStyle = ink; ctx.lineWidth = 4;
  roundRect(ctx, (W - 540) / 2, 1290, 540, 540, 36); ctx.stroke();
  ctx.drawImage(img, (W - 460) / 2, 1330, 460, 460);

  // Footer strip overlaps card bottom on purpose: keep text below card.
  ctx.fillStyle = ink;
  ctx.font = "800 44px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Scan to chat on HustleBoard", W / 2, H - 44);
  ctx.textAlign = "left";

  const a = document.createElement("a");
  a.download = `hustleboard-${listing.id.slice(0, 8)}.png`;
  a.href = canvas.toDataURL("image/png");
  a.click();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines: number) {
  const words = text.split(/\s+/);
  let line = "", lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      line = word; lines += 1;
      if (lines >= maxLines) return;
    } else line = test;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}
