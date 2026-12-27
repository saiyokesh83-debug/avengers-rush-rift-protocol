import * as THREE from 'three';

export interface TelegraphCircle {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  radius: number;
  x: number;
  z: number;
  elapsed: number;
  duration: number;
  damage: number;
  color: string;
  onTrigger?: (x: number, z: number, radius: number) => void;
}

export interface TelegraphLine {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  length: number;
  width: number;
  elapsed: number;
  duration: number;
  damage: number;
  color: string;
}

export interface ActiveBeam {
  mesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export interface ShockwaveRing {
  mesh: THREE.Mesh;
  elapsed: number;
  duration: number;
  maxRadius: number;
}

export interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  gravity: number;
}

export interface SkyPillar {
  mesh: THREE.Mesh;
  elapsed: number;
  duration: number;
}

export interface SlashArc {
  mesh: THREE.Mesh;
  elapsed: number;
  duration: number;
  baseYaw: number;
  sweep: number;
  startScale: number;
}

/**
 * Reusable geometric VFX pools for combat readability, energy beams,
 * enemy attack warning telegraphs, melee slash arcs, shockwaves, and particle bursts.
 */
export class VfxManager {
  private group = new THREE.Group();
  private telegraphs: TelegraphCircle[] = [];
  private lines: TelegraphLine[] = [];
  private beams: ActiveBeam[] = [];
  private rings: ShockwaveRing[] = [];
  private sparks: SparkParticle[] = [];
  private pillars: SkyPillar[] = [];
  private slashes: SlashArc[] = [];

  private sparkGeo = new THREE.OctahedronGeometry(0.14, 0);
  private ringGeo = new THREE.RingGeometry(0.75, 1.0, 36);
  private beamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
  private pillarGeo = new THREE.CylinderGeometry(1.1, 1.6, 24, 16, 1, true);

  constructor(private scene: THREE.Scene) {
    this.beamGeo.rotateX(Math.PI / 2);
    this.scene.add(this.group);
  }

  public spawnTelegraphCircle(
    x: number,
    z: number,
    radius: number,
    duration: number,
    damage: number,
    color = '#ef4444',
    onTrigger?: (x: number, z: number, radius: number) => void
  ): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0.08, z);

    const outer = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.18, radius, 40),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    outer.rotation.x = -Math.PI / 2;
    grp.add(outer);

    const fillMesh = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 36),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.position.y = 0.01;
    fillMesh.scale.setScalar(0.05);
    grp.add(fillMesh);

    // Inner rune warning ring for crisp combat readability
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.45, radius * 0.51, 24),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.015;
    grp.add(innerRing);

    this.group.add(grp);
    this.telegraphs.push({
      group: grp,
      fillMesh,
      radius,
      x,
      z,
      elapsed: 0,
      duration,
      damage,
      color,
      onTrigger,
    });
  }

  public spawnTelegraphLine(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    length: number,
    width: number,
    duration: number,
    damage: number,
    color = '#f43f5e'
  ): void {
    const normDir = dir.clone().setY(0).normalize();
    const angle = Math.atan2(normDir.x, normDir.z);

    const grp = new THREE.Group();
    grp.position.set(origin.x, 0.09, origin.z);
    grp.rotation.y = angle;

    const frame = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    frame.rotation.x = -Math.PI / 2;
    frame.position.z = length * 0.5;
    grp.add(frame);

    const fillMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width * 0.92, length),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.position.set(0, 0.01, length * 0.5);
    fillMesh.scale.set(0.05, 1, 1);
    grp.add(fillMesh);

    this.group.add(grp);
    this.lines.push({
      group: grp,
      fillMesh,
      origin: origin.clone().setY(0),
      dir: normDir,
      length,
      width,
      elapsed: 0,
      duration,
      damage,
      color,
    });
  }

  public spawnBeam(
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: string,
    thickness = 0.22,
    duration = 0.16
  ): void {
    const dist = Math.max(0.2, from.distanceTo(to));
    const mid = from.clone().add(to).multiplyScalar(0.5);

    const matOuter = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.beamGeo, matOuter);
    mesh.position.copy(mid);
    mesh.scale.set(thickness, thickness, dist);
    mesh.lookAt(to);

    const matCore = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMesh = new THREE.Mesh(this.beamGeo, matCore);
    coreMesh.position.copy(mid);
    coreMesh.scale.set(thickness * 0.44, thickness * 0.44, dist);
    coreMesh.lookAt(to);

    this.group.add(mesh, coreMesh);
    this.beams.push({ mesh, coreMesh, life: 0, maxLife: duration });
  }

  public spawnShockwave(x: number, z: number, maxRadius: number, color: string, duration = 0.42): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.16, z);
    mesh.scale.setScalar(0.35);
    this.group.add(mesh);
    this.rings.push({ mesh, elapsed: 0, duration, maxRadius });
  }

  public spawnSkyPillar(x: number, z: number, color: string, duration = 0.52): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.pillarGeo, mat);
    mesh.position.set(x, 12, z);
    this.group.add(mesh);
    this.pillars.push({ mesh, elapsed: 0, duration });
  }

  public spawnSlashArc(
    origin: THREE.Vector3,
    yaw: number,
    radius: number,
    arcRad: number,
    color: string,
    duration = 0.18,
    tilt = 0,
    sweepDir = 1
  ): void {
    const geo = new THREE.RingGeometry(radius * 0.56, radius, 22, 1, -arcRad * 0.5, arcRad);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(origin.x, 1.32, origin.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = yaw + Math.PI * 0.5;
    mesh.rotation.x = -Math.PI * 0.5 + tilt;
    mesh.scale.setScalar(0.88);
    this.group.add(mesh);
    this.slashes.push({
      mesh,
      elapsed: 0,
      duration,
      baseYaw: yaw + Math.PI * 0.5,
      sweep: sweepDir * 0.65,
      startScale: 0.88,
    });
  }

  public spawnTrailNode(pos: THREE.Vector3, color: string, scale = 0.72): void {
    if (this.sparks.length > 180) return;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(this.sparkGeo, mat);
    m.position.copy(pos);
    m.scale.setScalar(scale);
    this.group.add(m);
    this.sparks.push({
      mesh: m,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 0.4,
        0.55 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.4
      ),
      life: 0,
      maxLife: 0.24,
      startScale: scale,
      gravity: 0.5,
    });
  }

  public spawnBurst(
    pos: THREE.Vector3,
    color: string,
    count = 12,
    speed = 7.5,
    scale = 1.0,
    gravity = 9.0
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < count; i++) {
      if (this.sparks.length > 190) break;
      const m = new THREE.Mesh(this.sparkGeo, mat.clone());
      m.position.copy(pos);
      const ang = Math.random() * Math.PI * 2;
      const elev = Math.random() * 0.9 + 0.1;
      const spd = speed * (0.45 + Math.random() * 0.8);
      const vel = new THREE.Vector3(Math.cos(ang) * spd, elev * spd * 0.85, Math.sin(ang) * spd);
      const s = scale * (0.65 + Math.random() * 0.9);
      m.scale.setScalar(s);
      this.group.add(m);
      this.sparks.push({
        mesh: m,
        vel,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.34,
        startScale: s,
        gravity,
      });
    }
  }

  public getActiveTelegraphCircles(): readonly TelegraphCircle[] {
    return this.telegraphs;
  }

  public update(
    dt: number,
    onCircleDetonate: (c: TelegraphCircle) => void,
    onLineDetonate: (l: TelegraphLine) => void
  ): void {
    // Circles
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const c = this.telegraphs[i];
      c.elapsed += dt;
      const t = Math.min(1, c.elapsed / c.duration);
      c.fillMesh.scale.setScalar(Math.max(0.05, t));
      const fMat = c.fillMesh.material as THREE.MeshBasicMaterial;
      fMat.opacity = 0.2 + t * 0.48;

      if (c.elapsed >= c.duration) {
        onCircleDetonate(c);
        c.onTrigger?.(c.x, c.z, c.radius);
        this.spawnShockwave(c.x, c.z, c.radius * 1.15, c.color, 0.38);
        this.disposeGroupChildren(c.group);
        this.group.remove(c.group);
        this.telegraphs.splice(i, 1);
      }
    }

    // Lines
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      l.elapsed += dt;
      const t = Math.min(1, l.elapsed / l.duration);
      l.fillMesh.scale.set(Math.max(0.05, t), 1, 1);

      if (l.elapsed >= l.duration) {
        onLineDetonate(l);
        const endPt = l.origin.clone().addScaledVector(l.dir, l.length);
        endPt.y = 1.4;
        const startPt = l.origin.clone();
        startPt.y = 1.4;
        this.spawnBeam(startPt, endPt, l.color, l.width * 0.42, 0.32);
        this.disposeGroupChildren(l.group);
        this.group.remove(l.group);
        this.lines.splice(i, 1);
      }
    }

    // Beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life += dt;
      const t = Math.min(1, b.life / b.maxLife);
      const fade = 1 - t;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = 0.65 * fade;
      (b.coreMesh.material as THREE.MeshBasicMaterial).opacity = 0.95 * fade;
      if (b.life >= b.maxLife) {
        (b.mesh.material as THREE.Material).dispose();
        (b.coreMesh.material as THREE.Material).dispose();
        this.group.remove(b.mesh, b.coreMesh);
        this.beams.splice(i, 1);
      }
    }

    // Shockwaves
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.elapsed += dt;
      const t = Math.min(1, r.elapsed / r.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.3 + eased * r.maxRadius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
      if (r.elapsed >= r.duration) {
        (r.mesh.material as THREE.Material).dispose();
        this.group.remove(r.mesh);
        this.rings.splice(i, 1);
      }
    }

    // Sky pillars
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      p.elapsed += dt;
      const t = Math.min(1, p.elapsed / p.duration);
      const pulse = 1 + Math.sin(t * Math.PI) * 0.6;
      p.mesh.scale.set(pulse * (1 - t * 0.4), 1, pulse * (1 - t * 0.4));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
      if (p.elapsed >= p.duration) {
        (p.mesh.material as THREE.Material).dispose();
        this.group.remove(p.mesh);
        this.pillars.splice(i, 1);
      }
    }

    // Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      const t = Math.min(1, s.life / s.maxLife);
      s.vel.y -= s.gravity * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += dt * 7;
      s.mesh.rotation.y += dt * 5;
      s.mesh.scale.setScalar(Math.max(0.01, s.startScale * (1 - t)));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      if (s.life >= s.maxLife) {
        (s.mesh.material as THREE.Material).dispose();
        this.group.remove(s.mesh);
        this.sparks.splice(i, 1);
      }
    }

    // Melee slash arcs
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const sl = this.slashes[i];
      sl.elapsed += dt;
      const t = Math.min(1, sl.elapsed / sl.duration);
      sl.mesh.rotation.y = sl.baseYaw + (t - 0.5) * sl.sweep;
      sl.mesh.scale.setScalar(sl.startScale + t * 0.28);
      (sl.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t * t);
      if (sl.elapsed >= sl.duration) {
        sl.mesh.geometry.dispose();
        (sl.mesh.material as THREE.Material).dispose();
        this.group.remove(sl.mesh);
        this.slashes.splice(i, 1);
      }
    }
  }

  public clearAll(): void {
    this.telegraphs.forEach((c) => {
      this.disposeGroupChildren(c.group);
      this.group.remove(c.group);
    });
    this.telegraphs = [];

    this.lines.forEach((l) => {
      this.disposeGroupChildren(l.group);
      this.group.remove(l.group);
    });
    this.lines = [];

    this.beams.forEach((b) => {
      (b.mesh.material as THREE.Material).dispose();
      (b.coreMesh.material as THREE.Material).dispose();
      this.group.remove(b.mesh, b.coreMesh);
    });
    this.beams = [];

    this.rings.forEach((r) => {
      (r.mesh.material as THREE.Material).dispose();
      this.group.remove(r.mesh);
    });
    this.rings = [];

    this.pillars.forEach((p) => {
      (p.mesh.material as THREE.Material).dispose();
      this.group.remove(p.mesh);
    });
    this.pillars = [];

    this.sparks.forEach((s) => {
      (s.mesh.material as THREE.Material).dispose();
      this.group.remove(s.mesh);
    });
    this.sparks = [];

    this.slashes.forEach((sl) => {
      sl.mesh.geometry.dispose();
      (sl.mesh.material as THREE.Material).dispose();
      this.group.remove(sl.mesh);
    });
    this.slashes = [];
  }

  private disposeGroupChildren(grp: THREE.Group): void {
    grp.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }

  public dispose(): void {
    this.clearAll();
    this.sparkGeo.dispose();
    this.ringGeo.dispose();
    this.beamGeo.dispose();
    this.pillarGeo.dispose();
    this.scene.remove(this.group);
  }
}
