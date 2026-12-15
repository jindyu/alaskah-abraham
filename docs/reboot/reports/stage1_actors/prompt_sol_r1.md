작업 폴더(현재 디렉터리)의 `brief.md`를 읽고 그대로 수행하라. 산출물 `make_actors.py`를 이 폴더에 만든다.

- Blender 4.0.2 실행 파일: `<BLENDER_PATH>`. 실행해서 스크립트가 오류 없이 끝나는지, `out/` 폴더에 glb 2개와 blend 2개가 생기는지 확인하라:
  `& "<BLENDER_PATH>" -b --factory-startup --python make_actors.py -- --out out`
- 그다음 검수 틀로 렌더해 삼각형 수·액션·셰이프 키를 확인하라(파일은 고치지 말 것):
  `... -b --factory-startup --python render_actor.py -- out\esau.glb shots` (abraham_old 도 같이)
  렌더 이미지(`shots/*.png`)를 볼 수 있으면 보고 형태를 고쳐라. 최소 두 번은 "보고 → 가장 나쁜 곳 고치기"를 반복하라.
- 이 폴더 밖은 쓰지 않는다.
