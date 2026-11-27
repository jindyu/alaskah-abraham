#!/usr/bin/env node
// 녹음이 없거나 voice:'new' 인 대사를 뽑는다 (TTS 생성 입력용).
// 사용: node tools/voice/missing-lines.mjs [spec.json] [--csv|--json] [--all]
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const specPath = resolve(root, args.find((a) => !a.startsWith('--')) ?? 'src/data/chapterSpec/book1.json');
const asJson = flags.has('--json');

if (!existsSync(specPath)) {
  console.error(`명세 파일이 없습니다: ${specPath}`);
  process.exit(asJson ? 0 : 0);
}

const manifest = JSON.parse(readFileSync(resolve(root, 'src/data/voiceManifest.json'), 'utf8'));
const castPath = resolve(root, '../alaskah-bibles/godot/tools/tts/voice_cast.json');
const cast = existsSync(castPath) ? Object.keys(JSON.parse(readFileSync(castPath, 'utf8')).profiles) : [];

// 화자 이름 → voice_cast 역할 (audioManager.ts 의 ROLE_TO_ID 와 같은 뜻)
const SPEAKER = {
  '아브람': 'abram', '청년 아브람': 'abram', '아브라함': 'abraham', '사래': 'sarah', '사라': 'sarah',
  '롯': 'lot', '데라': 'terah', '하란': 'haran', '엘리에셀': 'eliezer', '이스마엘': 'ishmael', '이삭': 'isaac',
  '리브가': 'rebekah', '에브론': 'ephron', '멜기세덱': 'melchizedek', '아비멜렉': 'abimelech', '바로': 'pharaoh',
  '라반': 'laban', '에서': 'esau', '야곱': 'jacob', '하갈': 'hagar', '니므롯': 'nimrod', '노아': 'noah',
  '해설': 'narrator', '나레이터': 'narrator', '내레이터': 'narrator', '': 'narrator',
  '세관': 'customs', '세관 관리': 'customs', '병사': 'guard', '파수꾼': 'guard', '사자': 'messenger', '전령': 'messenger',
  '나그네': 'stranger', '손님': 'visitor', '신하': 'courtier', '대장장이': 'smith', '거지': 'beggar',
  '소돔 재판관': 'sodom_judge', '재판관': 'sodom_judge', '비골': 'phicol', '주민': 'local',
};
const ANGEL_GOD = new Set(['천사', '주의 사자', '하나님', '여호와', '음성']);

function suggest(speaker) {
  const s = (speaker ?? '').trim();
  if (SPEAKER[s]) return SPEAKER[s];
  if (cast.includes(s.toLowerCase())) return s.toLowerCase();
  if (ANGEL_GOD.has(s)) return 'narrator'; // 하나님·천사 음성은 별도 연출 (기본 낭독자로 표시만)
  return 'narrator';
}

function hasRecording(text, role, chapter) {
  const t = text.trim();
  const un = t.replace(/^["'“](.*)["'”]$/, '$1').trim();
  const id = SPEAKER[role] ?? role.toLowerCase();
  for (const x of [t, un]) {
    for (const c of [`${chapter}|${role}|${x}`, `${chapter}|${id}|${x}`, `*|${role}|${x}`, `*|${id}|${x}`, `*|*|${x}`]) {
      if (manifest[c]) return true;
    }
  }
  return false;
}

// 명세 형태를 가리지 않고 text 문자열을 가진 비트를 모두 찾는다
const rows = [];
function walk(node, chapter) {
  if (Array.isArray(node)) { for (const n of node) walk(n, chapter); return; }
  if (!node || typeof node !== 'object') return;
  const ch = node.chapter ?? node.chapterId ?? node.id ?? chapter;
  if (typeof node.text === 'string' && node.text.trim()) {
    const speaker = String(node.speaker ?? node.role ?? node.who ?? '');
    const role = String(node.role ?? node.speaker ?? node.who ?? '해설');
    const isNew = node.voice === 'new';
    const recorded = hasRecording(node.text, role, String(chapter ?? ''));
    if (isNew || (!recorded && node.voice !== 'none')) {
      rows.push({ chapter: String(chapter ?? ''), speaker, role, text: node.text.trim(), voice: node.voice ?? '', suggestedVoice: suggest(speaker || role) });
    }
  }
  for (const k of Object.keys(node)) if (node[k] && typeof node[k] === 'object') walk(node[k], typeof ch === 'string' ? ch : chapter);
}
walk(JSON.parse(readFileSync(specPath, 'utf8')), '');

if (asJson) console.log(JSON.stringify(rows, null, 2));
else {
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  console.log('chapter,speaker,role,text,voice,suggested_voice');
  for (const r of rows) console.log([r.chapter, r.speaker, r.role, r.text, r.voice, r.suggestedVoice].map(q).join(','));
}
console.error(`누락 ${rows.length}줄`);
