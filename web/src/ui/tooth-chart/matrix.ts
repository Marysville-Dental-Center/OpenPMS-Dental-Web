// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: ChartMatrix in SparksToothChart/Wpf3D/ToothScene.cs (see NOTICE).

export type Point3 = { readonly x: number; readonly y: number; readonly z: number };

/**
 * A movement in space: turning, stretching, shifting. As in the Windows program a point is a row, [x y z 1] * M, so `xy` is what x gives to
 * the new y, and `after(a, b)` does a first. The fourth column is always 0 0 0 1 here and is left out.
 */
export type Matrix = {
  readonly xx: number;
  readonly xy: number;
  readonly xz: number;
  readonly yx: number;
  readonly yy: number;
  readonly yz: number;
  readonly zx: number;
  readonly zy: number;
  readonly zz: number;
  readonly tx: number;
  readonly ty: number;
  readonly tz: number;
};

export const unmoved: Matrix = { xx: 1, xy: 0, xz: 0, yx: 0, yy: 1, yz: 0, zx: 0, zy: 0, zz: 1, tx: 0, ty: 0, tz: 0 };

export function shift(x: number, y: number, z: number): Matrix {
  return { ...unmoved, tx: x, ty: y, tz: z };
}

export function stretch(x: number, y: number, z: number): Matrix {
  return { ...unmoved, xx: x, yy: y, zz: z };
}

export function turnX(degrees: number): Matrix {
  const { cos, sin } = circle(degrees);
  return { ...unmoved, yy: cos, yz: sin, zy: -sin, zz: cos };
}

export function turnY(degrees: number): Matrix {
  const { cos, sin } = circle(degrees);
  return { ...unmoved, xx: cos, xz: -sin, zx: sin, zz: cos };
}

export function turnZ(degrees: number): Matrix {
  const { cos, sin } = circle(degrees);
  return { ...unmoved, xx: cos, xy: sin, yx: -sin, yy: cos };
}

function circle(degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  return { cos: Math.cos(angle), sin: Math.sin(angle) };
}

/** All of them, one after the other, the first one first. */
export function inOrder(...steps: readonly Matrix[]): Matrix {
  return steps.reduce(after, unmoved);
}

function after(a: Matrix, b: Matrix): Matrix {
  const row = (x: number, y: number, z: number) => ({
    x: x * b.xx + y * b.yx + z * b.zx,
    y: x * b.xy + y * b.yy + z * b.zy,
    z: x * b.xz + y * b.yz + z * b.zz,
  });
  const x = row(a.xx, a.xy, a.xz);
  const y = row(a.yx, a.yy, a.yz);
  const z = row(a.zx, a.zy, a.zz);
  const t = row(a.tx, a.ty, a.tz);
  return {
    xx: x.x,
    xy: x.y,
    xz: x.z,
    yx: y.x,
    yy: y.y,
    yz: y.z,
    zx: z.x,
    zy: z.y,
    zz: z.z,
    tx: t.x + b.tx,
    ty: t.y + b.ty,
    tz: t.z + b.tz,
  };
}

export function move(matrix: Matrix, point: Point3): Point3 {
  const { x, y, z } = point;
  return {
    x: x * matrix.xx + y * matrix.yx + z * matrix.zx + matrix.tx,
    y: x * matrix.xy + y * matrix.yy + z * matrix.zy + matrix.ty,
    z: x * matrix.xz + y * matrix.yz + z * matrix.zz + matrix.tz,
  };
}

/** True when it mirrors, as in a looking glass: then the corners of each triangle run the other way round. */
export function isMirroring(m: Matrix): boolean {
  const size =
    m.xx * (m.yy * m.zz - m.yz * m.zy) - m.xy * (m.yx * m.zz - m.yz * m.zx) + m.xz * (m.yx * m.zy - m.yy * m.zx);
  return size < 0;
}

/** For the graphics card, which takes the rows of this kind of matrix as its columns. */
export function forGraphicsCard(m: Matrix): Float32Array {
  return new Float32Array([m.xx, m.xy, m.xz, 0, m.yx, m.yy, m.yz, 0, m.zx, m.zy, m.zz, 0, m.tx, m.ty, m.tz, 1]);
}
