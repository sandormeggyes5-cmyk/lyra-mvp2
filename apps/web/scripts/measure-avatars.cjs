// Vermisst alle Übungs-Animationen automatisch für den Workout-Modus:
//   - Gesamtdauer des Clips
//   - wie viele Wiederholungen der Clip enthält (Periodenerkennung)
//   - Halteposition: Zeitpunkt der größten Auslenkung innerhalb einer Wiederholung
//
// Aufruf (Vite-Dev-Server muss laufen, z. B. auf Port 5199):
//   node scripts/measure-avatars.cjs http://localhost:5199
//   node scripts/measure-avatars.cjs http://localhost:5199 bicep-curl   (nur diese Schlüssel, Rest bleibt)
// Ergebnis: src/lib/avatarTiming.generated.json – danach auf /avatar-pruefung kontrollieren.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const base = process.argv[2] ?? 'http://localhost:5199';
const root = path.resolve(__dirname, '..');
const repoRoot = path.resolve(root, '../..');
const src = fs.readFileSync(path.join(root, 'src/components/ExerciseAvatar3D.tsx'), 'utf8');

// Schlüssel → FBX-Pfad der Standardvariante aus der EXERCISES-Tabelle
const exercises = [];
const blockRe = /\n  '([a-z0-9-]+)': \{\n    label: '([^']+)',[\s\S]*?variants: \{([^}]*)\},\n    defaultVariant: '([a-z-]+)'/g;
for (const m of src.matchAll(blockRe)) {
  const [, key, label, variantsSrc, def] = m;
  const vm = new RegExp(`'?${def}'?: '([^']+\\.fbx)'`).exec(variantsSrc);
  if (vm) exercises.push({ key, label, path: vm[1] });
}
if (exercises.length === 0) throw new Error('Keine Übungen gefunden – Regex prüfen');
const only = process.argv[3] ? new Set(process.argv[3].split(',')) : null;
const todo = only ? exercises.filter((e) => only.has(e.key)) : exercises;
if (only && todo.length !== only.size) throw new Error('Unbekannter Schlüssel in ' + process.argv[3]);

const loaderUrl = `${base}/@fs${repoRoot}/node_modules/three/examples/jsm/loaders/FBXLoader.js`;
const threeUrl = `${base}/@fs${repoRoot}/node_modules/three/build/three.module.js`;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto(base);
  const results = {};
  for (const ex of todo) {
    const r = await page.evaluate(async ({ ex, loaderUrl, threeUrl }) => {
      const THREE = await import(threeUrl);
      const { FBXLoader } = await import(loaderUrl);
      const fbx = await new FBXLoader().loadAsync(ex.path);
      const clip = fbx.animations.find((a) => a.tracks.length > 0) ?? fbx.animations[0];
      if (!clip) return { error: 'kein Clip' };
      const mixer = new THREE.AnimationMixer(fbx);
      const action = mixer.clipAction(clip);
      action.play();
      const bones = [];
      fbx.traverse((o) => { if (o.isBone) bones.push(o); });
      const fps = 30;
      const n = Math.max(2, Math.floor(clip.duration * fps));
      const poses = [];
      const box = new THREE.Box3();
      let scale = 1;
      for (let i = 0; i < n; i++) {
        action.time = (i / n) * clip.duration;
        mixer.update(0);
        fbx.updateMatrixWorld(true);
        if (i === 0) { box.setFromObject(fbx); scale = Math.max(1e-6, box.max.y - box.min.y); }
        const v = [];
        const p = new THREE.Vector3();
        for (const b of bones) { b.getWorldPosition(p); v.push(p.x / scale, p.y / scale, p.z / scale); }
        poses.push(v);
      }
      const dist = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += (a[k] - b[k]) ** 2; return Math.sqrt(s / (a.length / 3)); };
      // Mittlere Abweichung der Pose zu sich selbst um `lag` Frames verschoben
      const maxLag = Math.floor(n * 0.75);
      const D = [];
      for (let lag = 1; lag <= maxLag; lag++) {
        let s = 0, c = 0;
        for (let t = 0; t + lag < n; t++) { s += dist(poses[t], poses[t + lag]); c++; }
        D.push(c ? s / c : Infinity);
      }
      const motion = Math.max(...poses.map((p) => dist(p, poses[0])));
      let period = null;
      const dMax = Math.max(...D.filter(Number.isFinite));
      for (let i = 2; i < D.length - 2; i++) {
        const isMin = D[i] <= D[i - 1] && D[i] <= D[i + 1] && D[i] <= D[i - 2] && D[i] <= D[i + 2];
        if (isMin && D[i] < 0.3 * dMax && (i + 1) >= n * 0.15) { period = i + 1; break; }
      }
      const reps = period ? Math.max(1, Math.round(n / period)) : 1;
      const repFrames = Math.floor(n / reps);
      // Halteposition: größte Abweichung von der Startpose innerhalb der ersten Wiederholung
      let peak = 0, peakI = Math.floor(repFrames / 2);
      for (let i = 0; i < repFrames; i++) { const d = dist(poses[i], poses[0]); if (d > peak) { peak = d; peakI = i; } }
      // Eingebaute Haltephase: zusammenhängender Bereich um den Höhepunkt, in dem
      // sich die Pose kaum ändert. Beim Halten springt der Avatar von hier nach dort.
      const near = (i) => dist(poses[i], poses[peakI]) < Math.max(0.1 * peak, 0.002);
      let hs = peakI, he = peakI;
      while (hs > 0 && near(hs - 1)) hs--;
      while (he < repFrames - 1 && near(he + 1)) he++;
      const r2 = (x) => Math.round(x * 100) / 100;
      return {
        duration: Math.round(clip.duration * 1000) / 1000,
        reps,
        holdAt: r2(peakI / repFrames),
        holdStart: r2(hs / repFrames),
        holdEnd: r2(he / repFrames),
        confidence: period ? Math.round((1 - D[period - 1] / dMax) * 100) / 100 : 0,
        motion: Math.round(motion * 1000) / 1000,
      };
    }, { ex, loaderUrl, threeUrl }).catch((e) => ({ error: String(e).slice(0, 200) }));
    results[ex.key] = { label: ex.label, path: ex.path, ...r };
    console.log(ex.key.padEnd(32), JSON.stringify(r));
  }
  await browser.close();
  const out = path.join(root, 'src/lib/avatarTiming.generated.json');
  const merged = only ? { ...JSON.parse(fs.readFileSync(out, 'utf8')), ...results } : results;
  fs.writeFileSync(out, JSON.stringify(merged, null, 2) + '\n');
  console.log(`\n${Object.keys(results).length} Übungen → ${out}`);
})();
