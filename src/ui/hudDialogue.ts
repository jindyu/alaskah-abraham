import { GLOW_BANDS, type Hud, type DialogueChoice } from './hud';
import type { CaptionState } from '../systems/cutscene/cutscene';
import { dev, frame, snapRect } from './uiScale';
import { centerY, densityOf, drawDigits } from './pixelText';
import { ACCENT, ACCENT_LIGHT, CREAM, INK, INK_SOFT, INK_WARM, OUTLINE, PAPER, PAPER_LIGHT, PAPER_SHADOW, RULE, WOOD, WOOD_LIGHT } from './theme';
import { tr } from '../i18n/tr';
import { avoidPrompt, NARRATION_PX, NARRATION_LINE_H, SPEECH_PX, SPEECH_LINE_H } from './dialogueLayout';
import { touchClusterTopCss } from './touchControls';
import { drawPortrait, resolvePortraitKey } from './portraits';
import { minigameRect } from './hudMinigame';

/** 대사 패널·선택지·자막·시네마틱 제목 그리기 (hud.ts 에서 분리). Hud 의 공개 멤버만 쓴다. */

/** 대사 패널 아래 여백: 안전 영역 + (터치 세로 화면이면) 스틱·단추 무리 위까지 — 조작부가 대사를 덮지 않게 */
export function dockBottom(h: Hud): number {
  const portrait = h.cssH > h.cssW * 1.15;
  return h.edge.bottom + (h.touch && portrait ? Math.ceil((touchClusterTopCss(h.cssH, true) + 8) / h.cssScale) : 0);
}

/** kit 자막(대사)과 위젯 사이 틈 (UI 칸) */
export const CAPTION_GAP = 8;

/** 세로 화면에서 대사창이 차지할 수 있는 화면 높이 비율 */
const PORTRAIT_DIALOGUE_MAX = 0.28;

/** 자막(컷신 이야기꾼·초상화 자막) 글자의 화면상 최소 크기 (CSS px) */
const CAPTION_MIN_CSS_PX = 16;
/** 자막 기본 글자 크기: UI 칸이 작은 화면(폰 세로 등)에서는 화면 기준 최소 크기가 되도록 키운다 */
function captionBase(h: Hud, base: number): number {
  return Math.max(base, Math.min(24, Math.ceil(CAPTION_MIN_CSS_PX / Math.max(0.3, h.cssScale))));
}

/** 프레임마다 쓰는 임시 버퍼 — 그리기 함수 안에서 배열을 새로 만들지 않기 위해 (CLAUDE.md: 프레임당 할당 금지) */
const scratchEls: HTMLCanvasElement[] = [];
/** 시네마틱 제목의 줄 나누기는 글이 바뀔 때만 다시 한다 */
let titleSrc = '';
let titleLines: string[] = [''];

export function drawCinematicTitle(h: Hud, titleText: string): void {
  const g = h.ctx;
  if (titleText !== titleSrc) { titleSrc = titleText; titleLines = titleText.split('\n'); }
  const lines = titleLines;
  const base = 22;
  const lh = 32;
  const totalH = lines.length * lh + 20;
  let maxLine = 0;
  for (let i = 0; i < lines.length; i++) maxLine = Math.max(maxLine, h.tw(h.txt(lines[i], base, '#ffd700')));
  const maxW = maxLine + 40;
  const x = Math.round(h.w / 2 - maxW / 2);
  const y = Math.round(h.h / 2 - totalH / 2);

  g.fillStyle = 'rgba(10, 8, 6, 0.75)';
  g.fillRect(0, y - 10, h.w, totalH + 20);

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const isHeader = i === 0 && lines.length > 1;
    const size = isHeader ? 14 : base;
    const col = isHeader ? '#d0c8b0' : '#ffe484';
    const c = h.txt(l, size, col);
    const lx = Math.round(h.w / 2 - h.tw(c) / 2);
    const ly = y + 10 + i * lh;
    h.put(c, lx, ly);
  }
}

/** 주인공 캐릭터 아래 대사 패널 렌더링 ("대사가 주인공 캐릭터 아래쪽으로 좀 아래에 좀크게 나오게") */
export function drawDialogue(h: Hud, dt: number): void {
  if (!h.activeDialogue) { h.dialogueRect.h = 0; return; }
  const d = h.activeDialogue;
  d.age += dt;
  if (d.age >= d.life) {
    h.activeDialogue = null; h.dialogueRect.h = 0;
    h.nextQueuedDialogue?.(); // 차례를 기다리던 대사가 있으면 다음 프레임부터 그린다
    return;
  }

  const g = h.ctx;
  const e = h.edge;

  // 1) 주인공 캐릭터의 화면 투영 좌표 (markerFrom)
  const p = h.project(h.markerFrom.x, 0, h.markerFrom.z);

  // 2) 대사 글자 크기 (16px) 및 줄바꿈
  // 화자 없는 안내(이야기꾼·전승 표기)는 작고 낮게, 화자 있는 대사는 크게
  const narration = !d.speaker;
  // 손맛 kit 위젯이 떠 있으면 대사는 위젯 바로 위의 자막: E·탭을 받지 않고(input.ts) 읽기 시간이 지나면 저절로 사라진다 — 위젯을 덮지 않는다
  const caption = !!h.minigame && !h.letterbox && minigameRect.h > 0;
  const baseFontSize = narration ? NARRATION_PX : SPEECH_PX;
  const cleanText = d.text.trim();
  const maxInnerW = narration ? Math.min(560, Math.round(h.w * 0.8) - 40) : Math.min(520, Math.round(h.w * 0.82) - 40);
  // 세로 화면(폰): 대사창은 화면 높이의 약 28% 이하, 2~3줄, 안쪽 여백도 작게 — 월드와 조작부를 덜 가린다
  const portrait = h.cssH > h.cssW * 1.15;
  const lineH = (narration ? NARRATION_LINE_H : SPEECH_LINE_H) + h.grow(baseFontSize);
  const padTop = d.speaker ? (portrait ? 14 : 18) : (portrait ? 6 : 8);
  const padBottom = portrait ? 6 : narration ? 8 : 12;
  let maxLines = portrait ? Math.max(2, Math.min(3, Math.floor((h.h * PORTRAIT_DIALOGUE_MAX - padTop - padBottom) / lineH))) : 3;
  // 자막 자리: 위젯 위 ~ 화면 위 HUD 아래. 자리가 모자라면 줄 수를 줄인다 (최소 2줄)
  if (caption) maxLines = Math.max(2, Math.min(maxLines, Math.floor((minigameRect.y - CAPTION_GAP - (32 + e.top) - padTop - padBottom) / lineH)));
  const lines = h.wrapMemo(cleanText, maxInnerW, baseFontSize, maxLines);

  const lineElements = scratchEls;
  lineElements.length = 0;
  let maxTextW = 0;
  for (let i = 0; i < lines.length; i++) {
    const el = h.txt(lines[i], baseFontSize, INK);
    lineElements.push(el);
    maxTextW = Math.max(maxTextW, h.tw(el));
  }

  let speakerW = 0;
  let badgeTextEl: HTMLCanvasElement | null = null;
  if (d.speaker) {
    badgeTextEl = h.txt(d.speaker, 13, '#ffe484', '#1f1308');
    speakerW = h.tw(badgeTextEl) + 24;
  }

  const panelW = Math.max(Math.max(speakerW + 36, 240), Math.min(maxInnerW + 36, Math.ceil(maxTextW) + 36));
  const textH = lines.length * lineH;
  const panelH = padTop + textH + padBottom;

  // 3) X 좌표: 캐릭터 수평 중심에 배치, 화면 가장자리 벗어나지 않게 클램핑
  let panelX = Math.round(p.x - panelW / 2);
  const minX = 20 + e.left;
  const maxX = h.w - panelW - 20 - e.right;
  panelX = Math.max(minX, Math.min(maxX, panelX));

  // 4) Y 좌표: 주인공 캐릭터의 아래쪽으로 좀 아래에, 하단에서 어느 정도 떨어진 곳
  // p.y = 발 위치. 캐릭터 아래쪽으로 40px
  const pBelowChar = Math.round(p.y + 40);
  // 화면 하단(h.h - e.bottom)에서 적어도 48px 이상 띄워 하단 여유 확보
  const maxPanelY = h.h - panelH - 48 - dockBottom(h);
  // 캐릭터가 화면 중앙 근처일 때 자연스러운 위치(0.58*h)와 캐릭터 아래쪽 위치 중 알맞은 곳 선택
  const preferredY = Math.max(pBelowChar, Math.round(h.h * 0.58));
  let panelY = preferredY;
  if (panelY > maxPanelY) panelY = maxPanelY;
  if (panelY < 32 + e.top) panelY = 32 + e.top;
  // 안내는 화면 맨 아래 띠로 내려 장면을 덜 가리고, E 프롬프트 상자는 절대 덮지 않는다
  const minPanelY = 32 + e.top;
  // 세로 터치 화면은 화자가 있는 대사도 조작부 바로 위에 붙인다 (화면 중간에 떠서 장면을 가리지 않게)
  const dockLow = narration || (h.touch && h.cssH > h.cssW * 1.15);
  if (caption) {
    // 위젯 바로 위, 위젯 가운데에 맞춤 (화자 뱃지가 패널 위로 10 칸 올라오므로 그만큼 더 띄운다)
    const mr = minigameRect;
    panelX = Math.max(minX, Math.min(maxX, Math.round(mr.x + mr.w / 2 - panelW / 2)));
    panelY = Math.max(minPanelY, mr.y - panelH - CAPTION_GAP);
  } else {
    if (dockLow) panelY = Math.max(minPanelY, h.h - panelH - 14 - dockBottom(h));
    const maxPanelY2 = Math.max(minPanelY, h.h - panelH - 4 - dockBottom(h));
    panelY = avoidPrompt(panelY, panelX, panelW, panelH, minPanelY, maxPanelY2, h.promptRect);
  }

  // 5) 부드러운 페이드인 / 페이드아웃 및 팝업 애니메이션
  const fadeIn = Math.min(1, d.age / 0.15);
  const fadeOut = Math.min(1, (d.life - d.age) / 0.35);
  const alpha = fadeIn * fadeOut;
  if (alpha <= 0) return;

  g.save();
  g.globalAlpha = alpha;

  // 위로 살짝 부드럽게 안착
  const slideOffset = Math.round((1 - fadeIn) * 4);
  const curY = panelY + slideOffset;

  { const r = h.dialogueRect; r.x = panelX; r.y = curY; r.w = panelW; r.h = panelH; }
  // 6) 대화 패널 본체 (우아한 양피지/원목 패널)
  h.panel(panelX, curY, panelW, panelH);

  // 7) 캐릭터를 향하는 말풍선 꼬리 포인터
  const pointerX = Math.max(panelX + 24, Math.min(panelX + panelW - 24, Math.round(p.x)));
  if (!caption && curY > p.y + 10) {
    g.fillStyle = WOOD;
    g.fillRect(pointerX - 4, curY - 3, 8, 3);
    g.fillRect(pointerX - 2, curY - 5, 4, 2);
    g.fillStyle = CREAM;
    g.fillRect(pointerX - 2, curY - 2, 4, 2);
  }

  // 8) 화자 뱃지 (있을 때만)
  if (d.speaker && badgeTextEl) {
    const bw = Math.round(h.tw(badgeTextEl)) + 18;
    const bh = 22;
    const bx = panelX + 14;
    const by = curY - 10;

    const f = h.frame(bx, by, bw, bh);
    h.fillIn(OUTLINE, f, 1, 0, 1, 0);
    h.fillIn(OUTLINE, f, 0, 1, 0, 1);
    h.fillIn('#382315', f, 1, 1, 1, 1);
    h.put(badgeTextEl, bx + 9, centerY(badgeTextEl, by, by + bh - 1));
  }

  // 9) 본문 텍스트 (16px, INK)
  const textStartX = panelX + 18;
  const textStartY = curY + padTop + 2;

  for (let idx = 0; idx < lineElements.length; idx++) h.put(lineElements[idx], textStartX, textStartY + idx * lineH);

  g.restore();
}

export function drawDialoguePanel(h: Hud, d: { speaker: string; text: string; portrait: string | null }): void {
  const e = h.edge;
  const panelW = Math.min(600, Math.round(h.w * 0.92));
  const panelH = 96;
  const x = Math.round((h.w - panelW) / 2);
  const y = h.h - panelH - 16 - dockBottom(h);

  h.panel(x, y, panelW, panelH);

  // 초상화 해석: d.portrait 우선 확인 후, 없거나 해석 불가 시 d.speaker 로 확인
  const portraitKey = resolvePortraitKey(d.portrait) ?? resolvePortraitKey(d.speaker);
  const hasPortrait = portraitKey !== null;

  // 화자 뱃지
  if (d.speaker) {
    const badgeText = h.txt(d.speaker, 12, '#ffffff');
    const bw = Math.round(h.tw(badgeText)) + 18;
    const bh = 22;
    const bx = x + 12;
    const by = y - 12;

    const f = h.frame(bx, by, bw, bh);
    h.fillIn(OUTLINE, f, 1, 0, 1, 0);
    h.fillIn(OUTLINE, f, 0, 1, 0, 1);
    h.fillIn('#3d2817', f, 1, 1, 1, 1);
    h.put(badgeText, bx + 9, centerY(badgeText, by, by + bh - 1));
  }

  // 초상화 액자 및 렌더링 (초상화가 있을 때만 좌측에 표시)
  if (hasPortrait && portraitKey) {
    const boxSize = 48;
    const boxX = x + 16;
    const boxY = y + Math.round((panelH - boxSize) / 2);

    const f = h.frame(boxX, boxY, boxSize, boxSize);
    h.fillIn(OUTLINE, f, 1, 0, 1, 0);
    h.fillIn(OUTLINE, f, 0, 1, 0, 1);
    h.fillIn('#3d2817', f, 1, 1, 1, 1);
    h.fillIn('#1a120b', f, 2, 2, 2, 2);

    drawPortrait(h.ctx, boxX + 4, boxY + 4, portraitKey, 56);
  }

  // 본문 텍스트 (줄바꿈): 초상화가 있으면 오른쪽으로 밀고 너비를 줄임. 없으면 기존 레이아웃 유지
  const contentX = hasPortrait ? x + 76 : x + 20;
  const contentY = y + 18;
  const maxTextW = hasPortrait ? panelW - 96 : panelW - 40;
  const lines = h.wrapMemo(d.text, maxTextW, 14, 3);

  for (let idx = 0; idx < lines.length; idx++) {
    const l = lines[idx];
    const t = h.txt(l, 14, INK);
    h.put(t, contentX, contentY + idx * 22);
  }

  // 다음 대사 넘기기 힌트
  const advanceHint = h.txt(h.touch ? '▼ 탭' : '▼ Enter / 클릭', 10, INK_SOFT);
  h.put(advanceHint, x + panelW - h.tw(advanceHint) - 16, y + panelH - 18);
}

/** 선택지 글자 크기·줄 간격·한 답의 최대 줄 수 */
const CHOICE_PX = 12, CHOICE_MAX_LINES = 4;
/** 선택지 한 답(카드)의 최소 높이 — 한 줄짜리 답은 예전과 같은 44(카드 38 + 틈 6) */
const CHOICE_MIN_CARD_H = 38, CHOICE_GAP = 6;
/** 이보다 좁으면 뱃지를 답 글 위 한 줄로 올린다 (좁은 세로 화면에서 뱃지가 글 폭을 다 먹지 않게) */
const CHOICE_STACK_BADGE_W = 200;
/** 답마다의 배치 (프레임마다 새 배열을 만들지 않게 재사용) */
const choiceCardH: number[] = [];
const choiceLines: (readonly string[])[] = [];
const choiceBadgeW: number[] = [];
const choiceStack: boolean[] = [];

/**
 * 선택지 패널. 긴 답은 카드 폭에 맞춰 줄바꿈하고 카드 높이를 줄 수에 맞춘다.
 * 클릭 영역(choiceOptionRects)은 그린 카드와 같은 사각형 — 그리기 전에 높이를 먼저 모두 재어 패널 높이를 정한다.
 */
export function drawChoicePanel(h: Hud, ch: DialogueChoice): void {
  const g = h.ctx;
  const n = ch.options.length;

  const headerH = 32;
  const footerH = 20;
  const panelW = Math.min(580, Math.round(h.w * 0.94));
  const x = Math.round((h.w - panelW) / 2);
  const ox = x + 14;
  const ow = panelW - 28;
  const lineH = 16 + h.grow(CHOICE_PX);

  // 1) 답마다 줄바꿈·카드 높이 재기 (선택 여부와 상관없이 같은 폭 — 고를 때마다 줄이 바뀌지 않게)
  let listH = 0;
  for (let idx = 0; idx < n; idx++) {
    const opt = ch.options[idx];
    let bw = 0;
    if (opt.badge) bw = Math.round(h.tw(h.txt(opt.badge, 10, '#ffffff'))) + 12;
    const textLeft = 16;
    const inlineW = ow - textLeft - (bw ? bw + 8 : 0) - 10;
    const stack = bw > 0 && inlineW < CHOICE_STACK_BADGE_W;
    const textW = stack ? ow - textLeft - 10 : inlineW;
    const lines = h.wrapMemo(tr(opt.text), Math.max(40, textW), CHOICE_PX, CHOICE_MAX_LINES);
    const textH = lines.length * lineH;
    const cardH = Math.max(CHOICE_MIN_CARD_H, textH + 12 + (stack ? 22 : 0));
    choiceCardH[idx] = cardH; choiceLines[idx] = lines; choiceBadgeW[idx] = bw; choiceStack[idx] = stack;
    listH += cardH + CHOICE_GAP;
  }

  const panelH = headerH + listH + footerH + 8;
  // 대사창 바로 위에 가지런히 배치
  const y = Math.max(16, h.h - panelH - (h.dialogue ? 116 : 28) - dockBottom(h));

  h.panel(x, y, panelW, panelH);

  // 제목/상황 프롬프트 바 (패널 폭을 넘으면 말줄임 대신 폭 안에서 자른 첫 줄만 — 아래 답 카드는 가리지 않는다)
  const promptLines = h.wrapMemo(tr(ch.prompt || '아브람의 대답 선택'), panelW - 48, 11, 1, '#ffffff');
  const pTitle = h.txt(promptLines[0] ?? '', 11, '#ffffff');
  const bw = Math.round(h.tw(pTitle)) + 20;
  const bh = 22;
  const bx = x + 14;
  const by = y - 11;
  const f = h.frame(bx, by, bw, bh);
  h.fillIn(OUTLINE, f, 1, 0, 1, 0);
  h.fillIn(OUTLINE, f, 0, 1, 0, 1);
  h.fillIn('#4a2e1b', f, 1, 1, 1, 1);
  h.put(pTitle, bx + 10, centerY(pTitle, by, by + bh - 1));

  // 2) 선택지 카드 (클릭 영역 객체는 재사용 — 프레임마다 만들지 않음)
  const rects = h.choiceOptionRects;
  let oy = y + headerH;
  for (let idx = 0; idx < n; idx++) {
    const opt = ch.options[idx];
    const isSel = idx === ch.selectedIndex;
    const oh = choiceCardH[idx];

    if (idx < rects.length) { const r = rects[idx]; r.x = ox; r.y = oy; r.w = ow; r.h = oh; }
    else rects.push({ x: ox, y: oy, w: ow, h: oh });

    // 카드 배경
    g.fillStyle = isSel ? '#fff7e4' : '#ede2ce';
    g.fillRect(ox, oy, ow, oh);

    // 테두리
    g.strokeStyle = isSel ? '#d48236' : '#c8b69c';
    g.lineWidth = isSel ? 2 : 1;
    g.strokeRect(ox, oy, ow, oh);

    // 선택 인디케이터
    if (isSel) {
      g.fillStyle = '#d48236';
      g.fillRect(ox, oy, 4, oh);
    }

    // 뱃지 (예: [미드라시 풍자] / [성경적 직언]) — 좁으면 글 위 한 줄
    const lines = choiceLines[idx];
    const stack = choiceStack[idx];
    const textH = lines.length * lineH;
    let textX = ox + 16;
    let textY = oy + Math.round((oh - textH) / 2) + 1;
    if (opt.badge) {
      const badgeColor = opt.badgeColor || (idx === 0 ? '#b85422' : '#28629e');
      const bText = h.txt(opt.badge, 10, '#ffffff');
      const bW = choiceBadgeW[idx];
      const bH = 18;
      const bY = stack ? oy + 6 : oy + Math.round((oh - bH) / 2);
      g.fillStyle = badgeColor;
      g.fillRect(textX, bY, bW, bH);
      h.put(bText, textX + 6, bY + 3);
      if (stack) textY = oy + 6 + bH + 4;
      else textX += bW + 8;
    }

    // 옵션 본문 (줄바꿈된 여러 줄)
    const col = isSel ? '#2a1a10' : INK;
    for (let li = 0; li < lines.length; li++) h.put(h.txt(lines[li], CHOICE_PX, col), textX, textY + li * lineH);

    oy += oh + CHOICE_GAP;
  }
  rects.length = n;

  // 하단 키 안내
  const hintText = h.txt(h.touch ? '[탭] 답을 골라 결정' : '[위/아래] 선택  ·  [1, 2] 단축키  ·  [Enter / 클릭] 결정', 10, INK_SOFT);
  h.put(hintText, x + Math.round((panelW - h.tw(hintText)) / 2), y + panelH - 17);
}

/** 초상 없이 '하늘의 음성'으로 그릴 화자 */
const DIVINE_SPEAKERS = new Set(['여호와', '하나님', '음성', '여호와의 음성', '하나님의 음성']);

export function isDivineVoice(c: { speaker?: string | null; style?: string | null }): boolean {
  return c.style === 'voice' && !!c.speaker && DIVINE_SPEAKERS.has(c.speaker.trim());
}

/**
 * 자막. voice = 하늘의 음성: 화면 가운데 금빛 글자, 사람 이름·초상 없이 (빛과 글로만 표현)
 * narration = 이야기꾼: 아래 레터박스 안 크림색 글자
 */
export function drawCaption(h: Hud, c: CaptionState) {
  const g = h.ctx;
  // 하나님의 음성은 초상 없이 화면 가운데 금빛 글자로 (천사·사람 화자는 초상 대화창을 쓴다)
  const portraitKey = c.speaker && !isDivineVoice(c) ? resolvePortraitKey(c.speaker) : null;

  if (portraitKey) {
    // 글자는 어느 화면에서든 화면 기준 CAPTION_MIN_CSS_PX 이상으로 (UI 1칸이 작은 폰·저해상도에서도 읽히게)
    const base = captionBase(h, 13), size = h.fs(base);
    const lh = size + 6;
    const textLeft0 = Math.max(16, h.edge.left + 20) + 64 + 14;
    const maxTextW0 = h.w - textLeft0 - Math.max(16, h.edge.right + 20);
    const lines = h.wrapMemo(c.text, maxTextW0, base, 3, '#000000');
    const bh = Math.round(h.h * 0.12 * h.letterbox);
    const barH = Math.max(bh, 76, 15 + 4 + lines.length * lh + 8);
    const textH = Math.max(76, barH - h.edge.bottom);
    const barTop = h.h - h.edge.bottom - textH;

    if (h.letterbox <= 0 || bh < barH) {
      g.fillStyle = '#0a0806';
      g.fillRect(0, barTop, h.w, textH + h.edge.bottom);
    }

    const a = c.age < 0.15 ? 0.5 : c.hold - c.age < 0.25 ? 0.5 : 1;
    g.globalAlpha = a;

    const boxSize = 64;
    const padLeft = Math.max(16, h.edge.left + 20);
    const boxX = padLeft;
    const boxY = barTop + Math.max(2, Math.round((textH - boxSize) / 2));

    const f = h.frame(boxX, boxY, boxSize, boxSize);
    h.fillIn(OUTLINE, f, 1, 0, 1, 0);
    h.fillIn(OUTLINE, f, 0, 1, 0, 1);
    h.fillIn('#3d2817', f, 1, 1, 1, 1);
    h.fillIn('#1a120b', f, 2, 2, 2, 2);

    drawPortrait(h.ctx, boxX + 4, boxY + 4, portraitKey, 40);

    const textLeft = boxX + boxSize + 14;
    const displayName = tr(c.speaker!);
    const speakerTxt = h.txt(displayName, 12, ACCENT, OUTLINE);

    const totalH = 15 + 4 + lines.length * lh - 6;
    const textY0 = Math.max(barTop + 4, boxY + Math.round((boxSize - totalH) / 2));
    h.put(speakerTxt, textLeft, textY0);

    let n = Math.min(c.text.length, Math.floor(c.age * 26));
    const dialY0 = textY0 + 17;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (n <= 0) continue;
      const cnt = Math.min(n, line.length);
      n -= line.length + 1;
      const t = h.txt(line, base, '#ffe7a8', OUTLINE);
      const y = dialY0 + i * lh;
      if (cnt >= line.length) {
        h.put(t, textLeft, y);
      } else {
        g.save();
        g.beginPath();
        const cr = snapRect(textLeft, y - 2, Math.ceil((h.tw(t) * cnt) / Math.max(1, line.length)) + 1, size + 8, h.d), dd = h.d;
        g.rect(cr.x0 / dd, cr.y0 / dd, (cr.x1 - cr.x0) / dd, (cr.y1 - cr.y0) / dd);
        g.clip();
        h.put(t, textLeft, y);
        g.restore();
      }
    }

    g.globalAlpha = 1;
    return;
  }

  const title = c.style === 'title';
  const voice = c.style === 'voice' || title;
  // 제목: 크게, 화면 한가운데. base = 보통 단계 크기 (음성 16 · 이야기꾼 13 — 글자 크기 단계는 정책이 키움), size = 실제 UI 크기
  const base = title ? 30 : voice ? Math.max(16, captionBase(h, 16)) : captionBase(h, 13), size = h.fs(base);
  let lay = h.captionLayout.get(c);
  if (!lay || lay.w !== h.w) {
    lay = h.layoutCaption(c, base, voice, title);
    h.captionLayout.set(c, lay);
  }
  const lines = lay.lines;
  // 글자가 한 자씩 나오고, 들어올 때·나갈 때 두 단계로 흐려짐
  let n = Math.min(c.text.length, Math.floor(c.age * (voice ? 16 : 26)));
  if (n <= 0) return;
  const a = c.age < 0.15 ? 0.5 : c.hold - c.age < 0.25 ? 0.5 : 1;
  const lh = size + 8;
  const bh = Math.round(h.h * 0.12 * h.letterbox);
  // 이야기꾼 자막은 아래 안전 영역(둥근 모서리·제스처 막대) 위의 띠 안에 가운데 맞춤 (여백이 0 이면 예전과 같음)
  // 줄 수에 맞춰 띠 높이를 키운다 (두 줄 자막이 화면 아래로 잘리지 않게) — 레터박스가 없을 때는 어두운 바탕을 깔아 장면 위에서도 읽히게
  const needH = lines.length * lh - 8 + 18;
  const barH = Math.max(bh, 30, voice ? 0 : needH), textH = Math.max(30, barH - h.edge.bottom), barTop = h.h - h.edge.bottom - textH;
  if (!voice && bh < barH) { // 레터박스가 들어오는 중이거나 자막이 띠보다 길 때도 읽히게 바탕을 깐다
    g.globalAlpha = a * 0.6;
    g.fillStyle = '#0a0806';
    g.fillRect(0, barTop, h.w, textH + h.edge.bottom);
  }
  const y0 = title ? Math.round(h.h * 0.45 - (lines.length * lh - 8) / 2) : voice ? Math.round(h.h * 0.2)
    : lines.length === 1 ? barTop + Math.round((textH - 16 - h.grow(13)) / 2) : barTop + Math.max(0, Math.round((textH - (lines.length * lh - 8)) / 2));
  g.globalAlpha = a;
  if (voice) {
    // 글자 뒤 은은한 빛 띠 (계단진 세 겹)
    // 높이: 마지막 줄 뒤 줄 간격(8)은 빼서 위아래 여백을 같게. 화면이 어두워지면(엔딩 검은 화면) 띠가 상자처럼 보이므로 흐리게
    const bandW = lay.maxW + 40, bandH = lines.length * lh - 8 + 14;
    const glow = 1 - Math.min(1, h.fade) * 0.85;
    // 부르심의 흰 빛기둥처럼 밝은 배경 위에서도 읽히게 어두운 바탕을 먼저 깖 (금빛 띠는 그 위에서 따뜻한 기운만 더함)
    g.globalAlpha = a * 0.55 * glow;
    g.fillStyle = '#140c06';
    g.fillRect(Math.round(h.w / 2 - bandW / 2) - 10, y0 - 7 - 5, bandW + 20, bandH + 10);
    for (let bi = 0; bi < GLOW_BANDS.length; bi++) {
      const pad = GLOW_BANDS[bi][0], al = GLOW_BANDS[bi][1];
      g.globalAlpha = a * al * glow;
      g.fillStyle = '#ffd98a';
      g.fillRect(Math.round(h.w / 2 - bandW / 2) - pad, y0 - 7 - pad / 2, bandW + pad * 2, bandH + pad);
    }
    g.globalAlpha = a;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (n <= 0) continue;
    const cnt = Math.min(n, line.length);
    n -= line.length + 1;
    // 줄 전체를 한 번만 그려 캐시하고 보이는 만큼만 잘라 냄 (글자마다 새 글자판을 만들지 않음 — 대화창 본문과 같은 방식)
    const t = h.txt(line, base, voice ? '#ffe7a8' : '#f0e2c0', voice ? '#6a4818' : OUTLINE);
    const x = Math.round(h.w / 2 - lay.widths[i] / 2), y = y0 + i * lh;
    if (cnt >= line.length) h.put(t, x, y);
    else {
      g.save();
      g.beginPath();
      // 자르는 선도 장치 픽셀에 맞춤 (흐린 반 픽셀 열이 생기지 않게)
      const cr = snapRect(x, y - 2, Math.ceil((h.tw(t) * cnt) / Math.max(1, line.length)) + 1, size + 8, h.d), dd = h.d;
      g.rect(cr.x0 / dd, cr.y0 / dd, (cr.x1 - cr.x0) / dd, (cr.y1 - cr.y0) / dd);
      g.clip();
      h.put(t, x, y);
      g.restore();
    }
  }
  g.globalAlpha = 1;
}
