/** RGBA 그림({ width, height, data })에 직접 그리는 도우미. 외부 의존 없음. 화면 전체를 픽셀마다 도므로 배열을 만들지 않고 칸마다 바로 쓴다 */

/** 한 색으로 채운 그림 */
export function image(width, height, rgb) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let o = 0; o < data.length; o += 4) {
    data[o] = rgb[0];
    data[o + 1] = rgb[1];
    data[o + 2] = rgb[2];
    data[o + 3] = 255;
  }
  return { width, height, data };
}

/** 네모 채우기(반올림한 좌표, 그림 밖은 자른다). 불투명도는 바꾸지 않는다 */
export function fill(img, x, y, w, h, rgb) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(img.width, Math.round(x + w));
  const y1 = Math.min(img.height, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) {
      const o = (yy * img.width + xx) * 4;
      img.data[o] = rgb[0];
      img.data[o + 1] = rgb[1];
      img.data[o + 2] = rgb[2];
    }
}

/** src를 dst의 (x, y)에 복사 */
export function blit(dst, src, x, y) {
  for (let yy = 0; yy < src.height; yy++) {
    const ty = y + yy;
    if (ty < 0 || ty >= dst.height) continue;
    const from = yy * src.width * 4;
    dst.data.set(src.data.subarray(from, from + src.width * 4), (ty * dst.width + x) * 4);
  }
}

/** 긴 그림 content를 offset부터 height줄만큼 잘라 dst의 top 줄에 놓는다(스크롤 창, 폭이 같은 그림끼리) */
export function blitWindow(dst, content, offset, top, height) {
  const stride = dst.width * 4;
  for (let y = 0; y < height; y++) {
    const sy = offset + y;
    if (sy < 0 || sy >= content.height) continue;
    dst.data.set(content.data.subarray(sy * stride, (sy + 1) * stride), (top + y) * stride);
  }
}

/** 마름모(서포트 돌파 표시) */
export function diamond(img, cx, cy, r, rgb) {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) if (Math.abs(x) + Math.abs(y) <= r) fill(img, cx + x, cy + y, 1, 1, rgb);
}

/** 오각별 */
export function star(img, cx, cy, r, rgb) {
  // 점이 다각형 안에 있는지로 칠한다
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) fill(img, x, y, 1, 1, rgb);
    }
}
