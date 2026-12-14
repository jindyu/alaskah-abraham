# Claude Code 전역 설정 (컴퓨터마다 한 번)

이 저장소 작업에 쓰는 Claude Code 전역 설정. 저장소의 `CLAUDE.md`(프로젝트 지침)와 달리 **컴퓨터마다 따로** 두는 것이라 git으로 따라오지 않는다. 새 컴퓨터에서 아래 순서대로 한 번 해 둔다.

| 파일 | 내용 |
|---|---|
| [global-claude.md](global-claude.md) | 전역 지침 사본: 작업 분배 규칙(Claude 총괄, Codex·Antigravity 위임, 하지 않는 것). 원본 위치는 `~/.claude/CLAUDE.md` |

> 파일 이름이 `CLAUDE.md`가 아닌 것은 일부러다. 저장소 안에 `CLAUDE.md`라는 이름으로 두면 Claude Code가 이 폴더를 다룰 때 프로젝트 지침으로 읽어 버린다.
> 사본 기준일: 2026-12-14. 전역 지침을 고치면 이 사본도 같이 고친다.

## 1. 전역 지침 넣기

이미 `~/.claude/CLAUDE.md`가 있으면 덮어쓰지 말고 내용을 합친다.

**Windows (PowerShell, 저장소 폴더에서)**

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude" | Out-Null
if (Test-Path "$env:USERPROFILE\.claude\CLAUDE.md") { "이미 있음: 직접 합칠 것" } else { Copy-Item docs\claude\global-claude.md "$env:USERPROFILE\.claude\CLAUDE.md" }
```

**macOS (Terminal, 저장소 폴더에서)**

```bash
mkdir -p ~/.claude
[ -e ~/.claude/CLAUDE.md ] && echo "이미 있음: 직접 합칠 것" || cp docs/claude/global-claude.md ~/.claude/CLAUDE.md
```

## 2. 플러그인 (선택)

전역 지침은 플러그인이 **없으면 위임 규칙을 건너뛰고 Claude가 직접 처리**하게 되어 있다. 그래서 플러그인 없이도 작업은 이어진다. 쓰려면:

### Codex (코드 리뷰, 막힌 버그 조사)

1. Codex CLI 설치와 로그인 (ChatGPT 계정 또는 API 키):
   ```
   npm install -g @openai/codex
   codex login
   ```
2. Claude Code 안에서:
   ```
   /plugin marketplace add openai/codex-plugin-cc
   /plugin install codex@openai-codex
   /codex:setup
   ```
   `/codex:setup`은 준비 상태만 확인한다. 리뷰 게이트(`--enable-review-gate`)는 켜지 않는다 (전역 지침 "하지 않는 것").

### Antigravity (웹 리서치, 문서 변환, 화면 검토)

1. `agy` CLI 설치 (플러그인 안내서 기준), 새 창에서 `agy`를 한 번 실행해 Google 로그인:
   ```powershell
   # Windows (PowerShell)
   irm https://antigravity.google/cli/install.ps1 | iex
   ```
   ```bash
   # macOS
   curl -fsSL https://antigravity.google/cli/install.sh | bash
   ```
2. Claude Code 안에서:
   ```
   /plugin marketplace add MarcosNahuel/antigravity-plugin-cc
   /plugin install antigravity@marcosnahuel-antigravity
   /agy:setup
   ```

참고로 처음 설정한 Mac의 버전: Codex CLI 0.174.0, agy 1.5.25.

## 3. 확인

Claude Code를 새로 열고 "전역 지침 읽혔어?"라고 물어보면 작업 분배 규칙을 알고 있는지 바로 알 수 있다. 플러그인은 `/codex:setup`, `/agy:setup`이 둘 다 준비됨이라고 하면 된다.

Windows에서 Antigravity 플러그인은 Bash 전달 스크립트로 `agy`를 부른다 (Claude Code는 Windows에서 Git Bash를 쓴다). `/agy:setup`이 실패하면 플러그인 쪽 문제일 수 있으니, 그때는 Antigravity 없이 진행해도 된다.
