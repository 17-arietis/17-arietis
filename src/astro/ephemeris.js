// Keplerian orbital elements: Paul Schlyter, https://stjarnhimlen.se/comp/ppcomp.html
// Geocentric J2000 directions. No perturbations, refraction, proper motion or light-time.
export const DEG = Math.PI / 180;
export const J2000_OBLIQUITY = 23.4393;
export const wrap = (n) => ((n % 360) + 360) % 360;
const sin = (n) => Math.sin(n * DEG),
  cos = (n) => Math.cos(n * DEG);
export function solveKepler(mean, eccentricity) {
  const m = wrap(mean) * DEG;
  let e = m;
  for (let i = 0; i < 15; i++) {
    const step =
      (e - eccentricity * Math.sin(e) - m) / (1 - eccentricity * Math.cos(e));
    e -= step;
    if (Math.abs(step) < 1e-12) break;
  }
  return e;
}
function orbit([N, i, w, a, e, M]) {
  const E = solveKepler(M, e),
    x = a * (Math.cos(E) - e),
    y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(y, x) / DEG,
    r = Math.hypot(x, y);
  return [
    r * (cos(N) * cos(v + w) - sin(N) * sin(v + w) * cos(i)),
    r * (sin(N) * cos(v + w) + cos(N) * sin(v + w) * cos(i)),
    r * sin(v + w) * sin(i),
  ];
}
export function solarSystem(date) {
  const d = (new Date(date).getTime() - Date.UTC(1999, 11, 31)) / 86400000;
  const sun = [
    0,
    0,
    282.9404 + 4.70935e-5 * d,
    1,
    0.016709 - 1.151e-9 * d,
    356.047 + 0.9856002585 * d,
  ];
  const rows = [
    ["sun", "太阳", "#ffe4a0", sun],
    [
      "moon",
      "月球",
      "#dce9ec",
      [
        125.1228 - 0.0529538083 * d,
        5.1454,
        318.0634 + 0.1643573223 * d,
        60.2666,
        0.0549,
        115.3654 + 13.0649929509 * d,
      ],
    ],
    [
      "mercury",
      "水星",
      "#cabda8",
      [
        48.3313 + 3.24587e-5 * d,
        7.0047 + 5e-8 * d,
        29.1241 + 1.01444e-5 * d,
        0.387098,
        0.205635 + 5.59e-10 * d,
        168.6562 + 4.0923344368 * d,
      ],
    ],
    [
      "venus",
      "金星",
      "#fff0cc",
      [
        76.6799 + 2.4659e-5 * d,
        3.3946 + 2.75e-8 * d,
        54.891 + 1.38374e-5 * d,
        0.72333,
        0.006773 - 1.302e-9 * d,
        48.0052 + 1.6021302244 * d,
      ],
    ],
    [
      "mars",
      "火星",
      "#efaa81",
      [
        49.5574 + 2.11081e-5 * d,
        1.8497 - 1.78e-8 * d,
        286.5016 + 2.92961e-5 * d,
        1.523688,
        0.093405 + 2.516e-9 * d,
        18.6021 + 0.5240207766 * d,
      ],
    ],
    [
      "jupiter",
      "木星",
      "#e6cbaa",
      [
        100.4542 + 2.76854e-5 * d,
        1.303 - 1.557e-7 * d,
        273.8777 + 1.64505e-5 * d,
        5.20256,
        0.048498 + 4.469e-9 * d,
        19.895 + 0.0830853001 * d,
      ],
    ],
    [
      "saturn",
      "土星",
      "#ddd0a1",
      [
        113.6634 + 2.3898e-5 * d,
        2.4886 - 1.081e-7 * d,
        339.3939 + 2.97661e-5 * d,
        9.55475,
        0.055546 - 9.499e-9 * d,
        316.967 + 0.0334442282 * d,
      ],
    ],
    [
      "uranus",
      "天王星",
      "#97d5df",
      [
        74.0005 + 1.3978e-5 * d,
        0.7733 + 1.9e-8 * d,
        96.6612 + 3.0565e-5 * d,
        19.18171 - 1.55e-8 * d,
        0.047318 + 7.45e-9 * d,
        142.5905 + 0.011725806 * d,
      ],
    ],
    [
      "neptune",
      "海王星",
      "#7f9de1",
      [
        131.7806 + 3.0173e-5 * d,
        1.77 - 2.55e-7 * d,
        272.8461 - 6.027e-6 * d,
        30.05826 + 3.313e-8 * d,
        0.008606 + 2.15e-9 * d,
        260.2471 + 0.005995147 * d,
      ],
    ],
  ];
  const s = orbit(sun);
  return rows.map(([id, name, color, elements]) => {
    let [x, y, z] = orbit(elements);
    if (id !== "sun" && id !== "moon") {
      x += s[0];
      y += s[1];
      z += s[2];
    }
    // Bring date ecliptic coordinates back to catalog J2000 before obliquity rotation.
    const angle = -3.82394e-5 * d,
      xx = x * cos(angle) - y * sin(angle),
      yy = x * sin(angle) + y * cos(angle);
    const equY = yy * cos(J2000_OBLIQUITY) - z * sin(J2000_OBLIQUITY),
      equZ = yy * sin(J2000_OBLIQUITY) + z * cos(J2000_OBLIQUITY);
    return {
      id,
      name,
      color,
      ra: wrap(Math.atan2(equY, xx) / DEG) / 15,
      dec: Math.atan2(equZ, Math.hypot(xx, equY)) / DEG,
      type: "太阳系天体",
      mag: id === "sun" ? -26 : id === "moon" ? -12 : 0,
    };
  });
}
export function direction(raHours, declination) {
  const ra = raHours * 15 * DEG,
    dec = declination * DEG;
  // Inside the celestial sphere: north is up, increasing RA lies to the left.
  return [
    Math.cos(dec) * Math.cos(ra),
    Math.sin(dec),
    -Math.cos(dec) * Math.sin(ra),
  ];
}
// J2000 ecliptic -> the same north-up Three.js axes as the star catalogue.
// Rotation reference: https://ssd.jpl.nasa.gov/planets/approx_pos.html
export function eclipticDirection(longitude) {
  return [
    cos(longitude),
    sin(longitude) * sin(J2000_OBLIQUITY),
    -sin(longitude) * cos(J2000_OBLIQUITY),
  ];
}
export function siderealDegrees(date, longitude = 0) {
  const days = (new Date(date).getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000;
  return wrap(280.46061837 + 360.98564736629 * days + longitude);
}
