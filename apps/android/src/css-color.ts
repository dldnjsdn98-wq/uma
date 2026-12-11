/** "rgb(r, g, b)" 또는 "rgba(...)" → "#rrggbb"와 밝기(0~1). 투명하거나 읽을 수 없으면 null */
export function parseCssColor(css: string): { hex: string; luminance: number } | null {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/.exec(css);
  if (!m) return null;
  if (m[4] !== undefined && Number(m[4]) === 0) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map((v) => Math.min(255, Number(v)));
  const hex = '#' + [r, g, b].map((v) => v!.toString(16).padStart(2, '0')).join('');
  const luminance = (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255;
  return { hex, luminance };
}
