import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { Drivetrain, Robot } from '@bossingyourbot/protocol';
import type { MassSummary } from '@bossingyourbot/physics';
import { finish, smooth } from './smooth';
import { interpolate, type Snaps } from './sim/useSim';

export interface Pose2 {
  x: number;
  y: number;
  heading: number;
}

export type CameraMode = 'chase' | 'top' | 'driver' | 'orbit';

const axle = new THREE.Vector3();
/** Sim (Z-up) to Three (Y-up) — matches <ZUp>. */
const toThree = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

/**
 * Draws the robot at the interpolated physics pose. The GLB is authored in the robot body frame (Z-up, metres);
 * wheel nodes are named "wheel:<id>" with their origin on the axle.
 * "joint:<id>" nodes sit on the joint's axis, a child joint inside its parent's node.
 */
export function RobotView({
  snapsRef,
  poseRef,
  ...props
}: {
  robot: Robot;
  mass: MassSummary;
  glbUrl?: string;
  snapsRef: MutableRefObject<Snaps>;
  poseRef: MutableRefObject<Pose2>;
  overlays: boolean;
  /** Low graphics: flat faces and no shadow. */
  low: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const drivetrain = props.robot.mechanisms.find((m): m is Drivetrain => m.type === 'drivetrain');
  const wheels = useRef<Record<string, THREE.Object3D | undefined>>({});
  const rollers = useRef<Record<string, THREE.Object3D | undefined>>({});
  const axes = useMemo(
    () => new Map(props.robot.rollers.map((r) => [r.id, new THREE.Vector3(...r.axis).normalize()])),
    [props.robot.rollers],
  );
  const joints = useRef<Record<string, { node: THREE.Object3D; home: THREE.Vector3 } | undefined>>({});
  const jointAxes = useMemo(
    () => props.robot.joints.map((j) => ({ ...j, dir: new THREE.Vector3(...j.axis).normalize() })),
    [props.robot.joints],
  );
  const arrows = useRef<Record<string, THREE.ArrowHelper>>({});

  useFrame(() => {
    const p = interpolate(snapsRef.current, performance.now());
    if (!p || !group.current) return;
    group.current.position.set(p.x, p.y, 0);
    group.current.rotation.set(0, 0, p.heading);
    poseRef.current = { x: p.x, y: p.y, heading: p.heading };
    for (const r of p.state.rollers) {
      const node = rollers.current[r.id];
      const axis = axes.get(r.id);
      // node origins sit on the axle and carry no rotation of their own, so the angle is the whole rotation
      if (node && axis) node.quaternion.setFromAxisAngle(axis, r.angle);
    }
    for (const { id, kind, dir } of jointAxes) {
      const j = joints.current[id];
      const q = p.state.joints[id];
      if (!j || q === undefined) continue;
      if (kind === 'prismatic') j.node.position.copy(j.home).addScaledVector(dir, q);
      else j.node.quaternion.setFromAxisAngle(dir, q);
    }
    for (const w of p.state.wheels) {
      const def = drivetrain?.wheels.find((d) => d.id === w.id);
      const node = wheels.current[w.id];
      // the axle is a quarter turn left of the way the wheel rolls
      if (node && def)
        node.quaternion.setFromAxisAngle(axle.set(-def.forward[1], def.forward[0], 0), w.angle);
      const a = arrows.current[w.id];
      if (a) {
        const len = Math.hypot(w.force[0], w.force[1]);
        a.visible = len > 0.5;
        if (a.visible) {
          a.setDirection(new THREE.Vector3(w.force[0] / len, w.force[1] / len, 0));
          a.setLength(Math.min(len * 0.01, 0.6), 0.05, 0.03); // 1 cm per newton
          a.setColor(w.slipping ? '#ff5050' : '#ffd23f');
        }
      }
    }
  });

  const c = props.robot.collider;
  return (
    <group ref={group}>
      {props.glbUrl ? (
        <RobotModel
          low={props.low}
          url={props.glbUrl}
          wheelsRef={wheels}
          rollersRef={rollers}
          jointsRef={joints}
        />
      ) : (
        <mesh position={c.center}>
          <boxGeometry args={[c.halfExtents[0] * 2, c.halfExtents[1] * 2, c.halfExtents[2] * 2]} />
          <meshStandardMaterial color="#888" />
        </mesh>
      )}
      {/* The shadow comes from this unseen box: a real robot has too many faces to draw twice. */}
      {!props.low && (
        <mesh position={c.center} castShadow>
          <boxGeometry args={[c.halfExtents[0] * 1.8, c.halfExtents[1] * 1.8, c.halfExtents[2] * 1.8]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} />
        </mesh>
      )}
      {props.overlays && (
        <>
          <mesh position={[c.center[0], c.center[1], Math.max(c.center[2], c.halfExtents[2])]}>
            <boxGeometry args={[c.halfExtents[0] * 2, c.halfExtents[1] * 2, c.halfExtents[2] * 2]} />
            <meshBasicMaterial color="#00e5ff" wireframe />
          </mesh>
          <mesh position={props.mass.com}>
            <sphereGeometry args={[0.02, 16, 12]} />
            <meshBasicMaterial color="#ff00ff" depthTest={false} />
          </mesh>
          {drivetrain?.wheels.map((w) => (
            <primitive
              key={w.id}
              object={
                (arrows.current[w.id] ??= new THREE.ArrowHelper(
                  new THREE.Vector3(1, 0, 0),
                  new THREE.Vector3(w.position[0], w.position[1], 0.01),
                  0.1,
                  '#ffd23f',
                ))
              }
            />
          ))}
        </>
      )}
    </group>
  );
}

function RobotModel({
  low,
  url,
  wheelsRef,
  rollersRef,
  jointsRef,
}: {
  low: boolean;
  url: string;
  wheelsRef: MutableRefObject<Record<string, THREE.Object3D | undefined>>;
  rollersRef: MutableRefObject<Record<string, THREE.Object3D | undefined>>;
  jointsRef: MutableRefObject<Record<string, { node: THREE.Object3D; home: THREE.Vector3 } | undefined>>;
}) {
  const gltf = useGLTF(url);
  const scene = useMemo(() => {
    if (!low) smooth(gltf.scene);
    finish(gltf.scene);
    return gltf.scene.clone(true);
  }, [gltf.scene, low]);
  useEffect(() => {
    const found: Record<string, THREE.Object3D> = {};
    const spun: Record<string, THREE.Object3D> = {};
    const jointed: typeof jointsRef.current = {};
    scene.traverse((o) => {
      // GLTFLoader strips ':' from node names; the original name is kept in userData.name.
      const name = String(o.userData.name ?? o.name);
      if (name.startsWith('wheel:')) found[name.slice(6)] = o;
      else if (name.startsWith('roller:') && !name.endsWith(' mesh')) spun[name.slice(7)] = o;
      else if (name.startsWith('joint:') && !name.endsWith(' mesh'))
        jointed[name.slice(6)] = { node: o, home: o.position.clone() };
    });
    wheelsRef.current = found;
    rollersRef.current = spun;
    jointsRef.current = jointed;
  }, [scene, wheelsRef, rollersRef, jointsRef]);
  return <primitive object={scene} />;
}

/** Keys 1–4. Chase/top/driver are scripted each frame; orbit hands the camera to the mouse. */
const SKY = new THREE.Vector3(0, 1, 0);
const FAR_SIDE = new THREE.Vector3(0, 0, -1);

export function CameraRig({
  mode,
  poseRef,
  backwards = false,
}: {
  mode: CameraMode;
  poseRef: MutableRefObject<Pose2>;
  /** The robot shoots over its back now: chase looks from its front, or the camera would be inside the HIVE. */
  backwards?: boolean;
}) {
  const three = useThree();
  const { camera } = three;
  // Dev only: lets automated checks place the camera (orbit mode) without dragging the mouse.
  useEffect(() => {
    if (import.meta.env.DEV) (globalThis as { __three?: unknown }).__three = three;
  }, [three]);
  const smoothed = useRef(new THREE.Vector3(3.2, 3, 3.2));
  const up = useRef(new THREE.Vector3(0, 1, 0));
  const look = useRef(new THREE.Matrix4());
  useFrame((_, dt) => {
    const p = poseRef.current;
    const target = toThree(p.x, p.y, 0.15);
    let eye: THREE.Vector3;
    if (mode === 'chase') {
      // look 2 m ahead at waist height, so the HIVEs and FLOWERs stay in view with the robot in the lower third
      const heading = p.heading + (backwards ? Math.PI : 0);
      const [c, s] = [Math.cos(heading), Math.sin(heading)];
      eye = toThree(p.x - c * 1.8, p.y - s * 1.8, 0.9);
      target.copy(toThree(p.x + c * 2, p.y + s * 2, backwards ? 0.9 : 0.45));
    } else if (mode === 'top') {
      eye = new THREE.Vector3(0, 6.5, 0.001);
      target.set(0, 0, 0);
    } else if (mode === 'driver') {
      // ASSUMPTION: red drivers stand behind the −x wall at eye height ~1.6 m. Check against the field drawings.
      eye = toThree(-2.6, 0, 1.6);
      target.set(0, 0, 0);
    } else return;
    const k = 1 - Math.exp(-dt * 8);
    smoothed.current.lerp(eye, k);
    camera.position.copy(smoothed.current);
    // Straight down, "up" must be a direction on the field, or the view twists on the way in. Not camera.up: the orbit
    // controls read that one.
    up.current.lerp(mode === 'top' ? FAR_SIDE : SKY, k);
    camera.quaternion.setFromRotationMatrix(look.current.lookAt(camera.position, target, up.current));
  });
  // Start every switch from where the camera is, so the move is smooth.
  useEffect(() => void smoothed.current.copy(camera.position), [mode, camera]);
  return mode === 'orbit' ? <OrbitControls makeDefault maxPolarAngle={Math.PI / 2 - 0.05} /> : null;
}
