// QA 도구 공용: Vite 빌드와 미리보기 서버를 같은 프로세스 안에서 돌린다.
// (npx 를 자식 프로세스로 띄우면 Windows 에서 셸이 필요하고, 셸째 띄운 서버는 kill() 로 꺼지지 않아 포트가 남는다)
import { build, preview } from 'vite';

export async function buildApp(root) {
  await build({ root, logLevel: 'warn' });
}

/** 미리보기 서버를 띄운다. 쓰고 나면 반드시 close(). */
export async function startPreview(root, port) {
  const server = await preview({ root, logLevel: 'warn', preview: { port, strictPort: true, host: '127.0.0.1' } });
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() };
}
