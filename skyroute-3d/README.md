# SkyRoute · Interactive 3D Flight Map

[Download Flight-Map.html](https://github.com/fxstudiomumbai/fxstudiomumbai/raw/refs/heads/main/skyroute-3d/Flight-Map.html)

Open the downloaded file in a browser with WebGL 2 enabled. The globe, place data and controls are bundled for offline use.

Choose **London → Sydney** and press **Take off**. Turn on **Follow plane** to travel along the route, or drag the globe to watch from a fixed viewpoint. Try the eight-stop world tour to compare routes.

SkyRoute simulates flights. Distances use a spherical Earth model and travel times are estimates. The app has no live aircraft feed.

## Run from source

Use Node.js 22.12+ and npm. From the repository root, run

```sh
cd skyroute-3d
npm ci
npm run dev
```

Open the local address Vite prints. Run `npm run build` to produce a self-contained `dist/index.html`. Copy that output to `Flight-Map.html` to refresh the download. Keep the source entry point `index.html` unchanged.

## Explore the code

- [React controls](src/App.tsx) manage route selection and playback.
- [Three.js engine](src/lib/flightEngine.ts) draws the globe and animates the flight.
- [Place search and distance calculations](src/data/places.ts) use world-atlas geography and city coordinates.
