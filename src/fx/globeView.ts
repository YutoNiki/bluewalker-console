import { GeoPoint, GlobeStop, Vec3 } from '../data/globeRoutes';

export const GLOBE_FOV = 36;

const RAD = Math.PI / 180;
const DWELL_MS = 7000;
/** After touching the globe, leave it alone for a while before the tour goes on */
const HOLD_MS = 6000;
const MAX_PITCH = 1.25;

export interface Projected {
  x: number;
  y: number;
  /** False when the planet is in the way */
  visible: boolean;
}

const wrapAngle = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * Camera around the globe. Tours the stops of the current theatre, locks on to a target,
 * and yields to the operator's hand. Everything is one damped spring, so hand-overs are seamless.
 */
export class GlobeView {
  yaw: number;
  pitch: number;
  dist = 4;
  w = 0;
  h = 0;
  /** Screen position and radius (CSS pixels) of the planet */
  cx = 0;
  cy = 0;
  radius = 0;
  dragging = false;

  private focal = 1;
  private zoom: number;
  private vYaw = 0;
  private vPitch = 0;
  private vZoom = 0;
  private stops: GlobeStop[];
  private index = 0;
  private nextStopAt = 0;
  private lock: GlobeStop | null = null;
  private glanceStop: GlobeStop | null = null;
  private glanceUntil = 0;
  private holdUntil = 0;

  constructor(stops: GlobeStop[]) {
    this.stops = stops;
    // Start a third of a turn away: the globe spins into place when the window opens
    this.yaw = -Math.PI / 2 - stops[0].lon * RAD - 2.1;
    this.pitch = 0.1;
    this.zoom = 0.75;
  }

  setStops(stops: GlobeStop[]) {
    if (this.stops === stops) return;
    this.stops = stops;
    this.index = 0;
    this.nextStopAt = 0;
    this.holdUntil = 0;
  }

  setLock(target: GeoPoint | null) {
    this.lock = target && { lat: target.lat, lon: target.lon, zoom: 1.55 };
    this.holdUntil = 0;
  }

  /** Looks at one place for a while, then resumes */
  glance(at: GeoPoint, zoom: number, now: number) {
    this.glanceStop = { lat: at.lat, lon: at.lon, zoom };
    this.glanceUntil = now + DWELL_MS;
    this.holdUntil = 0;
  }

  dragBy(dx: number, dy: number, dtMs: number) {
    const perPixel = 1 / Math.max(60, this.radius);
    this.yaw += dx * perPixel;
    this.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, this.pitch + dy * perPixel));
    const dt = Math.max(0.008, dtMs / 1000);
    this.vYaw += ((dx * perPixel) / dt - this.vYaw) * 0.4;
    this.vPitch += ((dy * perPixel) / dt - this.vPitch) * 0.4;
  }

  zoomBy(factor: number, now: number) {
    this.zoom = Math.min(2.8, Math.max(0.7, this.zoom * factor));
    this.vZoom = 0;
    this.holdUntil = now + HOLD_MS;
  }

  release(now: number) {
    this.dragging = false;
    this.holdUntil = now + HOLD_MS;
  }

  update(now: number, dtMs: number, w: number, h: number) {
    const dt = Math.min(0.05, dtMs / 1000);
    if (this.dragging) {
      // The hand has it
    } else if (now < this.holdUntil) {
      const friction = Math.exp(-dt * 2.4);
      this.yaw += this.vYaw * dt;
      this.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, this.pitch + this.vPitch * dt));
      this.vYaw *= friction;
      this.vPitch *= friction;
    } else {
      if (now > this.nextStopAt) {
        if (this.nextStopAt > 0) this.index = (this.index + 1) % this.stops.length;
        this.nextStopAt = now + DWELL_MS;
      }
      const glance = now < this.glanceUntil ? this.glanceStop : null;
      const stop = glance ?? this.lock ?? this.stops[this.index];
      const sway = Math.sin(now * 0.00031) * 0.09;
      const stiffness = 1.7;
      const pull = (gap: number, v: number) => (stiffness * stiffness * gap - 2 * stiffness * v) * dt;
      this.vYaw += pull(wrapAngle(-Math.PI / 2 - stop.lon * RAD + sway - this.yaw), this.vYaw);
      this.vPitch += pull(stop.lat * RAD * 0.75 - this.pitch, this.vPitch);
      this.vZoom += pull(stop.zoom - this.zoom, this.vZoom);
      this.yaw += this.vYaw * dt;
      this.pitch += this.vPitch * dt;
      this.zoom += this.vZoom * dt;
    }

    // Fit the planet into the shorter side, whatever shape the window has
    const tanHalf = Math.tan((GLOBE_FOV / 2) * RAD);
    const half = Math.atan(tanHalf * Math.min(1, w / h));
    this.w = w;
    this.h = h;
    this.dist = Math.max(1.35, 1 / Math.sin(half * 0.78) / this.zoom);
    this.focal = h / 2 / tanHalf;
    // Wide windows carry a route panel on the left: give the planet the free side
    this.cx = w / 2 + (w > 520 && w > h * 1.25 ? Math.min(w * 0.09, 90) : 0);
    this.cy = h / 2;
    this.radius = this.focal * Math.tan(Math.asin(1 / this.dist));
  }

  project([x, y, z]: Vec3): Projected {
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const sp = Math.sin(this.pitch);
    const cp = Math.cos(this.pitch);
    const px = x * cy + z * sy;
    const pz = z * cy - x * sy;
    const py = y * cp - pz * sp;
    const depth = y * sp + pz * cp;
    const scale = this.focal / (this.dist - depth);

    // Does the line of sight from the camera (0, 0, dist) hit the planet first?
    const dz = depth - this.dist;
    const length2 = px * px + py * py + dz * dz;
    const t = (-this.dist * dz) / length2;
    const near2 = (px * t) ** 2 + (py * t) ** 2 + (this.dist + dz * t) ** 2;
    return {
      x: this.cx + px * scale,
      y: this.cy - py * scale,
      visible: t >= 1 || near2 > 0.985,
    };
  }

  /** Geographic position in the middle of the picture */
  center(): GeoPoint {
    const lon = wrapAngle(-Math.PI / 2 - this.yaw) / RAD;
    return { lat: this.pitch / RAD, lon };
  }
}
