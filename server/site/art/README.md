# The woodcut prints

`scene.glsl` describes the robot, books and padlock as 3D shapes. `render.mjs` draws their light, and `woodcut.py` turns it into black cuts on paper.

```sh
npm install --prefix <any folder> playwright-core
node render.mjs <that folder> <layers folder>
python woodcut.py <layers folder> ../../public/art read reader give away lock books grain
python woodcut.py <layers folder> ../../public/art icon
```

Needs Chrome, and Python with `numpy` and `Pillow`.
