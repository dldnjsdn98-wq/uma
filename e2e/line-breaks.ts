/**
 * 지금 화면의 줄바꿈을 잰다(T30). `page.evaluate(measureLines)`로 브라우저 안에서 돌므로 바깥 값을 쓰지 않는다.
 *  - broken: 한글 낱말 가운데에서 줄이 바뀐 글(`스태/미나`). 칸보다 긴 낱말 하나는 끊을 수밖에 없어 뺀다.
 *    일본어는 띄어쓰기가 없어 글자 사이에서 끊는 것이 맞으므로 보지 않는다
 *  - split: 수와 단위, 월과 일, 붙임표로 이은 날짜가 갈라진 글(`12월/13일`, `12-/27`)
 *  - over: 화면이나 자기 칸을 가로로 넘친 글과 상자
 */
export function measureLines(): { broken: string[]; split: string[]; over: string[] } {
  const broken = new Set<string>();
  const split = new Set<string>();
  const over = new Set<string>();
  const WORD = /[\p{Script=Hangul}\p{Script=Latin}\p{N}]/u;
  const HANGUL = /\p{Script=Hangul}/u;
  const UNIT = /^(쥬얼|개|명|장|일|턴|연|회|위|점|종|주|등급|Pt|HP|m|%|★)/;
  /** 이만큼 짧은 낱말이 칸보다 길면 낱말이 아니라 칸이 문제다 */
  const LONG_PX = 120;
  const page = document.documentElement;

  const where = (e: Element) => {
    const named = e.closest('[class]');
    const cls = named?.getAttribute('class')?.split(' ')[0];
    return cls ? `.${cls}` : e.tagName.toLowerCase();
  };
  const boxOf = (e: Element) => {
    let box = e;
    while (box.parentElement && getComputedStyle(box).display.startsWith('inline')) {
      if (getComputedStyle(box).display !== 'inline') break;
      box = box.parentElement;
    }
    return box;
  };
  /** 스스로 스크롤하거나 잘라 보이는 상자 안에 있으면 그 상자의 일이다 */
  const contained = (e: Element) => {
    for (let p: Element | null = e; p && p !== document.body; p = p.parentElement)
      if (getComputedStyle(p).overflowX !== 'visible') return true;
    return false;
  };

  if (page.scrollWidth > page.clientWidth + 1)
    over.add(`페이지가 ${page.scrollWidth - page.clientWidth}px 넘침`);

  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const text = node.textContent!;
    const parent = node.parentElement!;
    if (!text.trim() || parent.closest('.uma-visually-hidden, script, style, noscript')) continue;
    if (!parent.checkVisibility({ visibilityProperty: true })) continue;
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    if (!rects.length) continue;

    const at = (i: number) => {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      return range.getBoundingClientRect();
    };
    const box = boxOf(parent);
    const cell = box.getBoundingClientRect();
    const edge = Math.min(cell.right, page.clientWidth) + 1.5;
    if (rects.some((r) => r.right > edge) && !contained(parent)) {
      // 줄 끝에 걸친 공백(전각 공백 포함)은 보이지 않으므로 글자만 다시 잰다
      const right = Math.max(
        ...Array.from({ length: text.length }, (_, i) => (/\s/.test(text[i]!) ? 0 : at(i).right)),
      );
      if (right > edge)
        over.add(`${where(parent)} "${text.trim().slice(0, 24)}" +${Math.round(right - edge)}px`);
    }

    if (Math.max(...rects.map((r) => r.top)) - rects[0]!.top < rects[0]!.height / 2) continue;
    const style = getComputedStyle(box);
    if (getComputedStyle(parent).wordBreak === 'break-all') continue;
    const room =
      cell.width - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0');
    const around = (i: number) =>
      `${where(parent)} "${text.slice(Math.max(0, i - 10), i)}/${text.slice(i, i + 10)}"`.replace(
        /\s+/g,
        ' ',
      );
    let last: { i: number; top: number; height: number } | null = null;
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i]!)) continue;
      const r = at(i);
      if (!r.width) continue;
      if (last && r.top > last.top + last.height / 2) {
        if (last.i === i - 1 && WORD.test(text[i]!) && WORD.test(text[i - 1]!)) {
          let from = i;
          let to = i;
          while (from > 0 && WORD.test(text[from - 1]!)) from--;
          while (to < text.length && WORD.test(text[to]!)) to++;
          let width = 0;
          for (let k = from; k < to; k++) width += at(k).width;
          if (HANGUL.test(text.slice(from, to)) && (width <= room || width < LONG_PX))
            broken.add(around(i));
        } else if (last.i === i - 1 && /\d[-~]$/.test(text.slice(0, i)) && /\d/.test(text[i]!)) {
          split.add(around(i));
        } else if (last.i < i - 1) {
          const before = text.slice(0, last.i + 1);
          const after = text.slice(i);
          if (
            (/\d월$/.test(before) && /^\d+일/.test(after)) ||
            (/\d$/.test(before) && UNIT.test(after))
          )
            split.add(around(i));
        }
      }
      last = { i, top: r.top, height: r.height };
    }
  }
  return { broken: [...broken], split: [...split], over: [...over] };
}
