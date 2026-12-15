import {
  AdditiveAnimationBlendMode, AnimationAction, AnimationClip, AnimationMixer, AnimationUtils, Group, LoopOnce, LoopRepeat,
  type BufferGeometry, type Material, type Mesh, type MeshToonMaterial, type Object3D, type Texture,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toonFromStandard } from '../render/toon.ts';

/**
 * 인물(actor) 적재: Blender 에서 내보낸 스킨 메시 glb → 공용 툰 재질 + 포즈 클립 + 표정(morph target).
 * 인물은 Blender -Y(glTF +Z)를 보고, 발이 원점이다. 무대 마커의 앞(Blender +Y = glTF -Z)과 맞추는 일은 배치하는 쪽이 한다.
 * 툰 재질(MeshToonMaterial)은 스키닝·morph 를 재질이 아니라 메시(SkinnedMesh·morphTargetInfluences)에서 정하므로 그대로 동작한다.
 */

export interface ActorSource {
  scene: Object3D;
  animations: AnimationClip[];
}

export interface ActorOptions {
  /** 포즈 클립 이름 접두사 ('kneel' → 'kneel_Actor rig' 도 맞음). 없으면 포즈 없이 둔다 */
  pose?: string;
  /** 대기 동작(숨쉬기) 접두사. 포즈 위에 더해진다. 기본 'idle'. null 이면 끈다 */
  idle?: string | null;
}

export interface Actor {
  id: string;
  /** 장면에 붙이는 뿌리. 앞(+Z)·발 원점 그대로 */
  root: Group;
  mixer: AnimationMixer;
  /** 지금 쓰는 포즈 클립 이름 (없으면 '') */
  poseName: string;
  /** 포즈를 바꾼다. 접두사에 맞는 클립이 없으면 false */
  setPose(prefix: string): boolean;
  /** 표정 morph 값. 이름이 없는 메시는 건너뛴다. 하나라도 바꿨으면 true */
  setExpression(name: string, weight: number): boolean;
  /** 프레임당 호출: mixer 갱신만 한다 (할당 없음) */
  update(dt: number): void;
  /** 이 인물이 만든 지오메트리·재질·텍스처(공용 제외)를 해제한다. 두 번 불러도 안전 */
  dispose(): void;
}

/** 이름이 접두사로 시작하는 첫 클립. 정확히 같은 이름이 있으면 그것을 먼저 쓴다 (Blender 내보내기가 'kneel_Actor rig' 로 붙이기도 함) */
export function findClip(clips: readonly AnimationClip[], prefix: string): AnimationClip | null {
  for (let i = 0; i < clips.length; i++) if (clips[i].name === prefix) return clips[i];
  for (let i = 0; i < clips.length; i++) if (clips[i].name.startsWith(prefix)) return clips[i];
  return null;
}

/** 받아 온 glTF 로 인물을 짓는다 (네트워크 없음 — 테스트에서 직접 부른다). */
export function buildActor(id: string, src: ActorSource, opts: ActorOptions = {}): Actor {
  const root = new Group();
  root.name = `actor:${id}`;
  root.add(src.scene);

  const toon = new Map<Material, MeshToonMaterial>();
  const morphMeshes: Mesh[] = [];
  src.scene.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // 스킨 메시의 경계가 뼈 움직임을 따라가지 않는다
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((m) => toonFromStandard(m, toon))
      : toonFromStandard(mesh.material, toon);
    if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) morphMeshes.push(mesh);
  });
  for (const s of toon.keys()) s.dispose(); // 텍스처는 툰 재질이 이어 쓴다

  const mixer = new AnimationMixer(src.scene);
  let disposed = false;
  let pose: AnimationAction | null = null;
  let idleAction: AnimationAction | null = null;
  const clips = src.animations;

  const actor: Actor = {
    id, root, mixer, poseName: '',
    setPose(prefix) {
      const clip = findClip(clips, prefix);
      if (!clip) return false;
      pose?.stop();
      pose = mixer.clipAction(clip);
      pose.setLoop(LoopOnce, 1);
      pose.clampWhenFinished = true;
      pose.reset().play();
      actor.poseName = clip.name;
      mixer.update(0); // 첫 화면부터 자세가 잡히게
      return true;
    },
    setExpression(name, weight) {
      let changed = false;
      for (let i = 0; i < morphMeshes.length; i++) {
        const m = morphMeshes[i];
        const k = m.morphTargetDictionary![name];
        if (k === undefined) continue;
        m.morphTargetInfluences![k] = weight;
        changed = true;
      }
      return changed;
    },
    update(dt) {
      mixer.update(dt);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(src.scene);
      root.removeFromParent();
      disposeActorTree(root);
    },
  };

  if (opts.pose) actor.setPose(opts.pose);
  const idleName = opts.idle === undefined ? 'idle' : opts.idle;
  if (idleName) {
    const clip = findClip(clips, idleName);
    if (clip) {
      // 포즈 위에 더하는 숨쉬기: 첫 프레임을 기준으로 한 변화량만 쓴다 (원본 클립은 건드리지 않는다)
      const add = AnimationUtils.makeClipAdditive(clip.clone(), 0);
      idleAction = mixer.clipAction(add);
      idleAction.setLoop(LoopRepeat, Infinity);
      idleAction.blendMode = AdditiveAnimationBlendMode;
      idleAction.play();
    }
  }
  return actor;
}

/** `<url>` 의 glb 를 받아 인물을 짓는다. */
export async function loadActor(id: string, url: string, opts: ActorOptions = {}): Promise<Actor> {
  const g = await new GLTFLoader().loadAsync(url);
  return buildActor(id, { scene: g.scene, animations: g.animations }, opts);
}

/** 공용 텍스처(userData.shared, 툰 계단 등)는 남기고 나머지를 해제한다. 스켈레톤의 뼈 텍스처도. */
export function disposeActorTree(root: Object3D): void {
  const geos = new Set<BufferGeometry>();
  const mats = new Set<Material>();
  const texs = new Set<Texture>();
  const skels = new Set<{ dispose(): void }>();
  root.traverse((o) => {
    const mesh = o as Mesh & { skeleton?: { dispose(): void } };
    if (!mesh.isMesh) return;
    geos.add(mesh.geometry);
    if (mesh.skeleton) skels.add(mesh.skeleton);
    const mm = mesh.material;
    if (Array.isArray(mm)) for (const x of mm) mats.add(x);
    else mats.add(mm);
  });
  for (const mat of mats) {
    for (const v of Object.values(mat)) {
      if (v && (v as Texture).isTexture && !(v as Texture).userData.shared) texs.add(v as Texture);
    }
  }
  for (const s of skels) s.dispose();
  for (const g of geos) g.dispose();
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
}
