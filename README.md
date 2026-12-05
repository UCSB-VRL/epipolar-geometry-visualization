# Epipolar Geometry Explorer

See how two cameras turn a 3D scene into two images. Move the orange point or change the cameras, then watch the projections update. Built for UCSB ECE / CMPSC 181.

**[Open the live demo](https://vision.ece.ucsb.edu/epipolar/)**

![Lesson 3 depth sweep with a 3D scene and both camera images. Camera 1's pixel stays fixed while Camera 2's pixel moves along the purple epipolar line.](docs/epipolar-line.gif)

*In the depth sweep, the orange point moves along Camera 1's ray. It stays at one pixel in Camera 1 and traces the purple line in Camera 2.* [Try Lesson 3](https://vision.ece.ucsb.edu/epipolar/#lesson-3)

## Classroom lessons

| Lesson | What to try |
| --- | --- |
| [1. Perspective projection](https://vision.ece.ucsb.edu/epipolar/#lesson-1) | Move the point farther away and watch how its image changes. |
| [2. Depth from one image](https://vision.ece.ucsb.edu/epipolar/#lesson-2) | Slide the point along a ray and see why one pixel can come from many depths. |
| [3. The epipolar line](https://vision.ece.ucsb.edu/epipolar/#lesson-3) | Play the depth sweep and turn on the epipolar plane. |
| [4. Epipoles](https://vision.ece.ucsb.edu/epipolar/#lesson-4) | Switch between the camera presets and see where the epipolar lines meet. |
| [5. Disparity and depth](https://vision.ece.ucsb.edu/epipolar/#lesson-5) | Change the depth, baseline, or focal length and compare the two images. |

In **Explore Lab**, drag the cameras or enter their settings directly. Click a point or camera in the 3D scene to inspect its coordinates. [Open Explore Lab](https://vision.ece.ucsb.edu/epipolar/#lab)

## Run it locally

For offline use, download [`stereo_geometry_explorer.html`](./stereo_geometry_explorer.html) and open it in your browser. The single file contains the app and its assets. The 3D view uses WebGL 2. The camera images and calculations are also available on devices without it.

To work on the source, install Node.js and Python 3, then run these commands in the repo.

```sh
npm ci
npm run build
python3 -m http.server 8765 --bind 127.0.0.1
```

Open [localhost:8765](http://127.0.0.1:8765). Run `npm test` for the geometry checks. With the local server running and Chrome installed, run `npm run test:browser` for the interactive lessons, mobile layout, and offline file. Set `EXPLORER_URL` for a different test URL or `EXPLORER_BROWSER` for a different Playwright browser channel.

`npm run build` bundles the app into `stereo_geometry_explorer.html`. Commit the regenerated HTML with source changes. GitHub Pages serves `index.html` and the HTML build from the root of `main`.

## Find the code

| File | What’s here |
| --- | --- |
| [`js/geometry.js`](js/geometry.js) | Camera projections, epipoles, epipolar lines, and stereo depth |
| [`js/lessons.js`](js/lessons.js) | Lesson text, camera presets, and the points on the viewing ray |
| [`js/world.js`](js/world.js) and [`js/sensor.js`](js/sensor.js) | The 3D scene and the two camera images |
| [`js/app.js`](js/app.js) and [`js/readouts.js`](js/readouts.js) | Controls, navigation, inspector, and calculation panels |
| [`explorer.template.html`](explorer.template.html) and [`css/explorer.css`](css/explorer.css) | Page layout and styling |
| [`tests/`](tests/) and [`scripts/build.mjs`](scripts/build.mjs) | Geometry and browser checks, plus the standalone build |

<details>
<summary>Camera and coordinate conventions</summary>

- The neutral world and camera axes are right-handed. Positive X points right, positive Y points down, and positive Z points forward. Positions use world units, and yaw, pitch, and roll use degrees. The camera-to-world basis is `Ry(yaw) Rx(pitch) Rz(roll)`. The renderer maps `(x, y, z)` to `(x, −y, −z)` for Three.js.
- A 3D point X maps to camera coordinates `Xc = R(X − C)`, where C is the camera center. The projection matrix is `P = K[R | t]` with `t = −RC`. The normalized ray `K⁻¹p` is `(Xc/Zc, Yc/Zc, 1)`. Pixel u increases rightward, and v increases downward. The 3D drawing places each virtual image plane at a fixed depth and sizes it from the camera intrinsics.
- Relative pose uses `R₂₁ = R₂R₁ᵀ` and `t₂₁ = t₂ − R₂₁t₁`. The essential matrix is `E = [t₂₁]×R₂₁` and the fundamental matrix is `F = K₂⁻ᵀEK₁⁻¹`. The epipolar lines are `ℓ₂ = Fp₁` and `ℓ₁ = Fᵀp₂`. The inspector displays their coefficients and the residual `p₂ᵀFp₁`.
- An epipole is the projection of the other camera's center. A zero homogeneous denominator represents a point at infinity. Coincident camera centers make the baseline and epipolar geometry undefined. The image panels report when a projection falls outside the sensor or a point lies behind the camera.
- The disparity formula `Z = fx·B/(u₁ − u₂)` uses a signed baseline along camera +X. It applies to parallel cameras with matching intrinsics. The pixel-error control lets you compare the estimated depth with the point's actual depth.

</details>

Created by Awsaf Rahman. Three.js and OrbitControls are bundled locally. [Third-party notices](THIRD_PARTY_NOTICES.md) · [VRL logo](https://vision.ece.ucsb.edu/img/logos/vrl-logo.png) · [Stereo vision reference](https://visionbook.mit.edu/3d_scene_understanding_stereo.html)
