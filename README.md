# Epipolar Geometry Explorer

An interactive lab for UCSB ECE / CMPSC 181. Move a point in a virtual camera rig, see where it lands in each image, and inspect the numbers behind the geometry.

**Students:** open the live explorer, or download [stereo_geometry_explorer.html](./stereo_geometry_explorer.html) and open it locally. It includes the entire app and needs no server or network connection. The 3D viewport uses WebGL 2. On devices without it, the camera images and calculations still work.

## Five classroom experiments

| Lesson | What to try |
| --- | --- |
| Perspective projection | Move the sphere in depth. Compare its apparent size and its offset from the principal point. |
| Depth from one image | Move through four candidates on one ray and check that Camera 1's pixel stays fixed. |
| The epipolar line | Play the depth sweep. Watch the match move along a line in Camera 2, then reveal the epipolar plane. |
| Epipoles | Compare inward-facing and parallel cameras. Move the object and check whether the epipoles move. |
| Disparity and depth | Compare the two images and the overlay. Change the baseline, focal length, or simulated pixel error. |

**Explore Lab** keeps a separate rig that you can edit with numeric inputs, sliders, or direct dragging. Change view and enlarge a panel without resetting the rig. Click a geometric component, or choose it from the inspector, to see its value.

## Run and test

Node.js is needed to edit or rebuild the project. The generated HTML is already checked in.

```sh
npm ci
npm test
npm run build
python3 -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765`. With the server running and Google Chrome installed, run `npm run test:browser` in another terminal. Set `EXPLORER_URL` to test a different origin or `EXPLORER_BROWSER` to select a Playwright browser channel. The smoke test also opens the standalone file offline.

For a static host, serve `index.html` and `stereo_geometry_explorer.html` together. GitHub Pages serves the root of `main` in this project. Run the build and commit the regenerated HTML with source changes. The app uses relative links at its entry point so it can be served under a lab website path.

## Source map

| Path | Role |
| --- | --- |
| `js/geometry.js` | Pure camera, projection, epipolar and disparity calculations |
| `js/lessons.js` | Guided experiments, presets, candidate depths, and derived scene data |
| `js/world.js` | Three.js viewport, orbit controls, selection, and dragging |
| `js/sensor.js` | Canvas images and disparity overlay projected from the same world vertices |
| `js/app.js`, `js/readouts.js` | Routing, controls, inspector, and numerical derivations |
| `explorer.template.html`, `css/explorer.css` | Page structure and styling |
| `tests/` | Numerical invariants and browser interaction checks |
| `scripts/build.mjs` | Bundles JavaScript and CSS into one portable HTML file |

## Geometry conventions

- World and camera axes are right-handed, with $+X$ right, $+Y$ down and $+Z$ forward in the neutral pose. Camera position $C$ is in world units. Yaw, pitch and roll are in degrees. The camera-to-world basis is `Ry(yaw) Rx(pitch) Rz(roll)`. The renderer applies `(x,y,z) → (x,−y,−z)` to enter Three.js coordinates.
- $R$ maps world directions into the camera frame. $X_c = R(X-C)$, $t = -RC$, and $P = K[R \mid t]$. The normalized ray is $K^{-1}p=(X_c/Z_c,Y_c/Z_c,1)$. Pixel $u$ increases rightward and $v$ downward. The 3D drawing places the virtual image rectangles at a fixed camera depth; the rectangle's extent follows the intrinsics.
- The relative pose is $R_{21} = R_2R_1^\top$ and $t_{21} = t_2 - R_{21}t_1$. Then $E=[t_{21}]_\times R_{21}$, $F=K_2^{-\top}EK_1^{-1}$, $\ell_2=Fp_1$, and $\ell_1=F^\top p_2$. The inspector reports raw line coefficients and the residual $p_2^\top Fp_1$.
- Each epipole is the corresponding projection of the other camera's center. A zero homogeneous denominator represents a direction at infinity. Coincident camera centers make the baseline and epipolar geometry undefined. Camera views report when a finite point lies behind the camera or outside its sensor.
- The horizontal disparity calculation $Z=f_xB/(u_1-u_2)$ uses a signed baseline along camera $+X$ and requires parallel cameras with matching intrinsics. The error control changes the measured disparity while the actual simulated point stays fixed.

The explorer extends the original Stereo Geometry Explorer prototype with a shared numerical model, projective camera frames, and guided lessons. Three.js and OrbitControls are bundled locally. See [Third-party notices](THIRD_PARTY_NOTICES.md) and the [Foundations of Computer Vision chapter on stereo vision](https://visionbook.mit.edu/3d_scene_understanding_stereo.html).

The header includes the [Vision Research Lab logo](https://vision.ece.ucsb.edu/img/logos/vrl-logo.png).
