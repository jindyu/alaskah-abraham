# 작업 분배 규칙 (전역)

Claude(나)가 총괄·관리하고, 플러그인이 설치돼 있으면 아래처럼 일을 나눈다.
플러그인이 설치돼 있지 않으면 이 규칙은 건너뛰고 Claude가 직접 처리한다 (설치를 시도하거나 우회하지 않는다).

## 역할

**Claude (총괄)**
- 요구 해석, 계획, 코드 편집, 빌드, 테스트, 배포, 커밋·푸시
- 위임한 결과의 검토와 최종 판단 (위임 결과를 검증 없이 그대로 반영하지 않는다)
- 되돌리기 어려운 작업(배포, 푸시, 삭제, 외부 서비스 전송)은 항상 Claude가 직접 수행

**Codex** (`/codex:*`, 플러그인 `codex@openai-codex`)
- `/codex:review`, `/codex:adversarial-review`: 변경분 코드 리뷰, 설계 가정 검증 (읽기 전용)
- `/codex:rescue`: 원인을 못 찾는 버그, 막힌 문제의 독립 조사 (오래 걸리면 배경 실행)
- `/codex:status`, `/codex:result`, `/codex:cancel`: 배경 작업 관리

**Antigravity** (`/agy:*`, 플러그인 `antigravity@marcosnahuel-antigravity`, `agy` CLI 필요)
- `/agy:research`, `/agy:deep-research`: 웹 리서치 (출처 확인 필수)
- `/agy:doc-to-md`, `/agy:transcribe`, `/agy:media`, `/agy:scrape`: 문서 변환, 전사, 스크래핑
- `/agy:design-review`, `/agy:review`: 화면 검토, 두 번째 의견
- 컨텍스트를 많이 쓰는 대용량 읽기·조사 작업을 맡겨 Claude의 컨텍스트를 아낀다

## 분배 원칙
- 작은 일(파일 한두 개 수정, 단순 조회)은 위임하지 않고 Claude가 바로 한다.
- 독립적인 일은 병렬로 위임하고, 서로 의존하는 일은 순서대로 한다.
- 같은 저장소의 같은 파일을 둘 이상이 동시에 수정하게 하지 않는다. 위임은 읽기·조사·리뷰를 우선한다.
- `/codex:rescue` 처럼 파일을 고칠 수 있는 위임은 결과를 diff로 확인한 뒤에만 반영한다.
- 리뷰 지적은 그대로 따르지 않고 실제 코드로 재현·확인한 뒤 고친다.

## 하지 않는 것
- Codex `--enable-review-gate`(Stop 훅으로 리뷰 통과까지 멈추지 못하게 하는 옵션)는 켜지 않는다. 사용량 소진과 무한 루프 위험.
- `/codex:transfer` 는 세션 기록(`~/.claude/projects`)을 외부로 보내므로, 사용자가 요청할 때만 쓴다.
- 자격 증명·비밀 값·개인정보가 든 파일은 외부 에이전트(Codex, agy)에 넘기지 않는다.
- 외부 에이전트에게 배포·푸시·삭제를 시키지 않는다.
- 위임 결과가 틀렸거나 실패했으면 사실대로 보고한다 (성공으로 포장하지 않는다).
