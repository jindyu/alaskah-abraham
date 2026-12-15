# 개발 환경 준비 (Windows · macOS)

이 저장소를 새 컴퓨터에 받아서 이어 작업하는 방법. Windows와 macOS 둘 다 같은 명령으로 돌아가게 만들어 두었다.

> 검증 상태: macOS에서 전부 실행해 확인했다 (2026-12-14). **Windows 11에서도 [5. 첫 확인](#5-첫-확인) 넷과 `stage:make`·`stage:export`를 실제로 돌려 통과했다 (2026-12-15, Node 26, Python 3.10, 휴대용 Blender 4.0.2).** 막히는 곳이 있으면 오류 메시지를 그대로 Claude에게 보여 주면 된다.

## 1. 필요한 것

| 프로그램 | 버전 | 언제 필요한가 |
|---|---|---|
| Git | 아무 최신 | 항상 |
| Node.js | **24 이상** (LTS) | 항상 — 빌드, 테스트, 모든 도구 |
| Google Chrome | 최신 | 스크린샷·스모크 검사(`qa:*`) |
| Python 3 + Pillow | 3.10 이상 | 콘티 판 만들기(`qa:storyboard`)만 |
| Blender | 4.x (검증한 것은 4.0.2) | 무대를 다시 만들거나 내보낼 때만(`stage:make`, `stage:export`). 게임 실행과 스크린샷에는 필요 없다 |
| Claude Code | 최신 | 이어서 작업할 때 |

## 2. 설치

### Windows (PowerShell)

```powershell
winget install Git.Git OpenJS.NodeJS.LTS Google.Chrome Python.Python.3.12
winget install BlenderFoundation.Blender      # 무대를 고칠 때만
py -3 -m pip install pillow
```

- 설치 뒤 **PowerShell 창을 새로 연다** (PATH 반영).
- `python`을 치면 Microsoft Store가 열리는 경우: 위처럼 `py -3`를 쓰면 된다. 도구도 `py -3`를 먼저 찾는다.
- `winget`이 없는 PC: Blender는 휴대용 압축본(`https://download.blender.org/release/Blender4.0/blender-4.0.2-windows-x64.zip`)을 풀어 쓰면 된다.
- Blender를 기본 위치(`C:\Program Files\Blender Foundation\…`)가 아닌 곳(Steam, 휴대용 압축본 등)에 깔았으면 경로를 알려 준다:
  ```powershell
  setx BLENDER_PATH "D:\Tools\Blender\blender.exe"   # 새 창부터 적용
  ```

### macOS (Terminal)

```bash
brew install git node python
python3 -m pip install pillow
```

- Chrome, Blender는 공식 사이트에서 받아 `/Applications`에 둔다. 다른 곳이면 `export BLENDER_PATH=/경로/Blender.app/Contents/MacOS/Blender`.

## 3. 받기

```
git clone https://github.com/jindyu/alaskah-abraham
cd alaskah-abraham
npm ci
```

옛 복셀 버전을 참고용으로 볼 때만(선택):

```
git clone https://github.com/jindyu/alaskah-abraham-legacy ../alaskah-abraham-legacy
```

## 4. 자주 쓰는 명령 (두 운영체제 같음)

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 → http://localhost:5174/?stage=beersheba&shot=tent_close |
| `npm run build` | 형식 검사 + 테스트 + 빌드 (작업을 끝내기 전에 반드시) |
| `npm run qa:smoke` | 헤드리스 Chrome으로 무대가 뜨는지 확인 |
| `npm run qa:storyboard` | 단계 1 콘티 판 2장 다시 만들기 → `docs/reboot/shots/stage1/` |
| `npm run stage:check -- <무대 id>` | 무대 데이터 검사 (`test_dunes`, `beersheba`, `babel_plain`) |
| `npm run stage:make -- <무대 id>` | 스크립트로 `.blend` 만들기 (Blender) |
| `npm run stage:export -- <무대 id>` | `.blend` → `public/stages/<id>/` 내보내기 (Blender) |

뷰어 주소 인자: `stage=<id>`, `shot=<구도 id>`, `time=afternoon|dusk|night`, `clean=1`(표시 없이), 숫자 키 1~9로 구도 전환.

`tools/qa/shots.mjs`를 직접 부를 때는 쿼리에 `&`가 있으니 **큰따옴표**로 감싼다 (PowerShell·cmd·macOS 모두 됨):

```
npx vite build
node tools/qa/shots.mjs --out docs/reboot/shots/exp "a=stage=beersheba&shot=tent_mid&clean=1"
```

## 5. 첫 확인

받은 직후 아래 넷이 통과하면 준비 끝이다.

```
npm run build
npm run stage:check -- beersheba
npm run qa:smoke
npm run qa:storyboard
```

- `qa:smoke`가 Chrome을 못 찾으면: 환경 변수 `CHROME_PATH`에 `chrome.exe`(또는 macOS의 `…/Google Chrome.app/Contents/MacOS/Google Chrome`) 경로를 준다.
- `qa:storyboard`가 Python·Pillow를 못 찾으면: `pip install pillow`, 그래도 안 되면 `PYTHON`에 python 실행 파일 경로를 준다. 한글 글꼴을 못 찾으면 `KO_FONT`에 `.ttf` 경로.

## 6. git에 없는 것 (로컬 전용, 도구로 다시 만든다)

| 폴더 | 다시 만드는 법 |
|---|---|
| `docs/reboot/shots/` (스크린샷·콘티) | `qa:smoke`, `qa:storyboard`, `tools/qa/shots.mjs` |
| `art/stages/*.blend` (스크립트가 만든 무대 원본) | `npm run stage:make -- <id>` |
| `docs/reboot/reports/*_smoke.json` | `qa:smoke` |
| `node_modules/`, `dist/` | `npm ci`, `npm run build` |

손으로 편집한 `.blend`(스크립트로 다시 못 만드는 것)는 git에 넣는다 — `.gitignore`의 안내 참고 (결정 R18).

## 7. Claude Code로 이어 하기

1. 저장소 폴더에서 Claude Code를 연다.
2. "이어서 진행하자"라고 말한다. Claude는 `CLAUDE.md` → 현재 단계 계획(`docs/reboot/plans/stage<N>.md`)의 **"0. 진행 상황"** 을 읽고 멈춘 곳부터 잇는다.
3. 이전 컴퓨터의 대화 기록은 넘어오지 않는다. 남겨야 할 결정·상태는 늘 저장소 문서(결정 기록 `docs/reboot/README.md`, 단계 계획의 진행 상황)에 적는다.
4. 컴퓨터마다 따로 있는 것: 전역 지침 `~/.claude/CLAUDE.md`(Windows는 `%USERPROFILE%\.claude\CLAUDE.md`)와 Codex·Antigravity 플러그인. 사본과 설치 순서가 [`docs/claude/`](claude/README.md)에 있다 — 새 컴퓨터에서 한 번 해 둔다.

## 8. 줄바꿈·인코딩

- `.gitattributes`가 텍스트 파일을 저장소에서 LF로 고정하고, 무대 데이터(`.u8`, `.u16`, `.glb`)와 이미지는 바이너리로 다룬다. Windows에서 따로 설정할 것은 없다.
- 문서와 코드는 UTF-8이다. 편집기가 UTF-8로 여는지만 확인한다 (VS Code는 기본값).
