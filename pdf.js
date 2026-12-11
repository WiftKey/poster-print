"use strict";
// All geometry is in millimetres until the final PDF coordinate conversion.
function layoutPoster(width, height, landscape, margin, overlap) {
  const [paperWidth, paperHeight] = landscape ? [297, 210] : [210, 297];
  function axis(length, paper) {
    const usable = paper - 2 * margin;
    // Adjacent sheets share a strip. Only the first adds a full sheet of coverage.
    const count = Math.max(
      1,
      Math.ceil((length - overlap) / (usable - overlap) - 1e-9),
    );
    const step = count === 1 ? length : (length - overlap) / count;
    const span = count === 1 ? length : step + overlap;
    return { count, step, span, padding: (paper - span) / 2, paper };
  }
  const x = axis(width, paperWidth),
    y = axis(height, paperHeight);
  return { width, height, x, y, overlap, count: x.count * y.count };
}

async function makePDF(img, plan, progress) {
  const { x, y, width, height, selected, marks, numbers } = plan;
  const count = selected.length;
  const pt = (mm) => Number(((mm * 72) / 25.4).toFixed(5));
  const parts = [];
  const offsets = [0];
  let size = 0;
  const encoder = new TextEncoder();
  function write(data) {
    const chunk = typeof data === "string" ? encoder.encode(data) : data;
    parts.push(chunk);
    size += chunk.size ?? chunk.byteLength;
  }
  function object(id, body, stream) {
    offsets[id] = size;
    write(id + " 0 obj\n<< " + body);
    if (stream !== undefined) {
      write(" /Length " + (stream.size ?? stream.byteLength) + " >>\nstream\n");
      write(stream);
      write("\nendstream");
    } else write(" >>");
    write("\nendobj\n");
  }
  write("%PDF-1.4\n");
  object(
    1,
    "/Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >>",
  );
  const pages = Array.from({ length: count }, (_, i) => 4 + 2 * i);
  object(
    2,
    "/Type /Pages /Count " +
      count +
      " /Kids [" +
      pages.map((n) => n + " 0 R").join(" ") +
      "]",
  );
  object(3, "/Type /Font /Subtype /Type1 /BaseFont /Helvetica");
  // Encode each source region once. Pages reference the same image objects at seams.
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const tiles = [];
  const limit = 3072;
  const { w: W, h: H, left: sourceX, top: sourceY } = plan.area;
  const tileCount = Math.ceil(W / limit) * Math.ceil(H / limit);
  for (let top = 0; top < H; top += limit) {
    for (let left = 0; left < W; left += limit) {
      progress(tiles.length, tileCount);
      const w = (canvas.width = Math.min(limit, W - left));
      const h = (canvas.height = Math.min(limit, H - top));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, sourceX + left, sourceY + top, w, h, 0, 0, w, h);
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.97),
      );
      if (!blob) throw Error("Image encoding failed");
      const id = 4 + count * 2 + tiles.length;
      object(
        id,
        "/Type /XObject /Subtype /Image /Width " +
          w +
          " /Height " +
          h +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",
        blob,
      );
      tiles.push({
        id,
        left: (left * width) / W,
        top: (top * height) / H,
        w: (w * width) / W,
        h: (h * height) / H,
      });
    }
  }
  canvas.width = canvas.height = 1;
  const L = x.padding,
    B = y.padding,
    R = L + x.span,
    T = B + y.span;
  for (const [page, id] of pages.entries()) {
    const index = selected[page];
    const col = index % x.count,
      row = Math.floor(index / x.count);
    const ox = col * x.step,
      oy = row * y.step;
    let content = "q " + [L, B, x.span, y.span].map(pt).join(" ") + " re W n\n";
    let resources = "";
    for (const t of tiles) {
      if (
        t.left + t.w <= ox ||
        t.top + t.h <= oy ||
        t.left >= ox + x.span ||
        t.top >= oy + y.span
      )
        continue;
      resources += "/I" + t.id + " " + t.id + " 0 R ";
      content +=
        "q " +
        pt(t.w) +
        " 0 0 " +
        pt(t.h) +
        " " +
        pt(L + t.left - ox) +
        " " +
        pt(T + oy - t.top - t.h) +
        " cm /I" +
        t.id +
        " Do Q\n";
    }
    content += "Q\n";
    if (marks) {
      content += "0.2 G 0.45 w\n";
      function line(ax, ay, bx, by) {
        content +=
          pt(ax) + " " + pt(ay) + " m " + pt(bx) + " " + pt(by) + " l S\n";
      }
      for (const [a, sx] of [
        [L, -1],
        [R, 1],
      ]) {
        for (const [b, sy] of [
          [B, -1],
          [T, 1],
        ]) {
          line(a, b, a + sx * Math.min(5, L), b);
          line(a, b, a, b + sy * Math.min(5, B));
        }
      }
    }
    if (numbers) {
      const label =
        index + 1 + " / " + plan.count + "    R" + (row + 1) + " C" + (col + 1);
      content +=
        "BT /F 8 Tf 0.25 g " +
        pt(x.paper / 2 - 14) +
        " " +
        pt(B / 2 - 1) +
        " Td (" +
        label +
        ") Tj ET\n";
    }
    object(
      id,
      "/Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        pt(x.paper) +
        " " +
        pt(y.paper) +
        "] /Resources << /XObject << " +
        resources +
        ">> /Font << /F 3 0 R >> >> /Contents " +
        (id + 1) +
        " 0 R",
    );
    object(id + 1, "", encoder.encode(content));
  }
  const start = size;
  write("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1))
    write(String(offset).padStart(10, "0") + " 00000 n \n");
  write(
    "trailer\n<< /Size " +
      offsets.length +
      " /Root 1 0 R >>\nstartxref\n" +
      start +
      "\n%%EOF\n",
  );
  return new Blob(parts, { type: "application/pdf" });
}
