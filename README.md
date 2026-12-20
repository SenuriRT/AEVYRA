# AEVYRA: Hear the Earth. Feel the Change.

AEVYRA turns NASA images of Earth into music. See how our planet changes, hear the difference, and feel it through vibration on supported phones.

Built for the [Earth Information Jukebox](https://www.spaceappschallenge.org/2026/challenges/the-earth-information-jukebox/) challenge at the NASA Space Apps Challenge 2026.

**Live demo:** ADD-YOUR-VERCEL-LINK-HERE

## Earth stories

Each story has 12 images from NASA's Scientific Visualization Studio (SVS).

| Story | What it shows | Period | What you hear |
| --- | --- | --- | --- |
| **Night Lights** | City lights around the world | One image per year, 2012 to 2023 | Warm strings, piano and small sparkles |
| **GEOS Aerosols** | Modeled dust, smoke, sea salt and sulfates | August to September 2024 | A breathy flute, soft pads and wind |
| **DYAMOND Carbon Dioxide** | Modeled carbon dioxide moving around the globe | January to March 2020 | Slow, low strings with faint high glints |

## Features

- **Learn the sound first:** two short examples in each story show what to listen for.
- **Play through time:** move between images, change the speed, pause or mute.
- **Sound layers:** switch parts of the music on and off, and see what each one follows.
- **Explore by region:** choose a region on an interactive globe or from a list.
- **Then vs Now:** compare two years of Night Lights by sight and sound.
- **Spoken guide:** a voice describes each change while the music pauses.
- **Listen mode:** use AEVYRA without looking at the screen, at `/listen`.
- **Vibration:** feel the notes on supported Android phones.

## How it works

```mermaid
flowchart LR
    A[NASA images] --> B[Python image analysis]
    B --> C[features.json]
    C --> D[Sound mapping rules]
    D --> E[Music in the browser]
    C --> F[Images, captions and figures]
    E --> G[Interactive story]
    F --> G
```

1. **Select the images.** Night Lights uses all 12 yearly maps. The other two stories use 12 images picked at random with a fixed seed, so the choice is repeatable.
2. **Measure the colors and brightness.** Python scripts use K-means clustering to group similar pixels, then calculate how much of each picture every group covers.
3. **Save the results.** Each story has a `features.json` file that the website reads.
4. **Turn the numbers into sound.** Fixed rules map those features to pitch, loudness, rhythm, tone and stereo position. The same data always follows the same rules.
5. **Play the music.** The browser calculates the music in a background worker before playing it, which keeps playback smooth. Tone.js handles playback.

### What the sound follows

| Story | Main feature | What changes in the sound |
| --- | --- | --- |
| Night Lights | Share of the picture that is lit | More light brings higher, louder notes and more sparkles |
| Aerosols | Share of each aerosol color | Each aerosol has its own voice, louder when it covers more |
| Carbon Dioxide | Share of hot colors in the picture | More hot color makes the sound brighter and fuller |

In every story, soft pulses follow how much the picture's data changed since the previous image. The harmony is a musical choice, and the quiet drone in Carbon Dioxide is atmosphere only. The app labels it that way.

Full details are in the [sonification mapping](docs/SONIFICATION_MAPPING.md) and the [musical specification](docs/SONIFICATION_MUSICAL_SPECIFICATION.md).

## Accessibility

- Listen mode has a large play button, spoken steps, picture descriptions and keyboard shortcuts.
- Listeners can choose between the page's voice and their own screen reader.
- Controls have text labels and work with a keyboard.
- Animations are reduced for people who ask their device for less motion.
- Vibration is optional, and everything works without it.

The spoken voice depends on the browser and device. We have not yet tested AEVYRA with blind or low-vision people. Our [test plan](docs/ACCESSIBILITY_TEST.md) is ready for that step.

## Scientific limits

AEVYRA is a science communication project, not a measuring instrument.

- All values describe **colors and brightness in NASA's images**. They are not measurements of light, aerosols or carbon dioxide.
- Aerosols and Carbon Dioxide come from computer model visualizations, not photographs.
- The Aerosols and Carbon Dioxide images are not evenly spaced in time.
- Very faint lights are not counted in Night Lights.
- The carbon dioxide globe rotates, so some changes come from which side of Earth is facing the viewer. Its regions are approximate.
- The carbon dioxide images come from a compressed video, which can slightly change the colors.
- The sounds are created by AEVYRA. They are not recordings of Earth or space.

## Run it locally

You need [Node.js](https://nodejs.org/) 20.19 or newer in version 20, or 22.12 or newer.

```bash
git clone https://github.com/SenuriRT/AEVYRA.git
cd AEVYRA/frontend
npm install
npm run dev
```

Open the address shown in the terminal. The processed images and data are included, so you don't need Python to run the website.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the local site |
| `npm test` | Runs the automated tests |
| `npm run build` | Creates the production build in `frontend/dist` |
| `npm run preview` | Previews the production build |


You need Python 3 and `curl`. The original NASA files are large and are not stored in this repository.

```bash
# Night Lights, about 780 MB
cd ml
pip install -r requirements.txt
cd scripts
python download.py
python crop_check.py
python build_features.py
```

For the other stories, start again from the main folder and use `ml_aerosols` (about 320 MB) or `ml_co2` (about 70 MB). Run `python verify_inputs.py` instead of `crop_check.py`.

Each folder's `OUTPUT_FORMAT.md` explains its method, fields and limits. Run `python run_twice_check.py` to confirm that two runs give the same results.

## Project structure

```text
AEVYRA/
├── frontend/       Website, sound engine and tests
├── ml/             Night Lights analysis and data
├── ml_aerosols/    Aerosols analysis and data
├── ml_co2/         Carbon Dioxide analysis and data
└── docs/           Sound mapping and accessibility test plan
```

## Built with

- **Website:** React, Vite, Tailwind CSS, GSAP, Three.js and react-globe.gl
- **Sound:** Tone.js and the Web Audio API
- **Speech and vibration:** Web Speech API and Vibration API
- **Image analysis:** Python, NumPy, Pillow, scikit-learn and OpenCV

## Data and credits

| Story | NASA source |
| --- | --- |
| Night Lights | [NASA SVS 5276](https://svs.gsfc.nasa.gov/5276/) |
| GEOS Aerosols | [NASA SVS 5572](https://svs.gsfc.nasa.gov/5572/) |
| DYAMOND Global Carbon Dioxide | [NASA SVS 5196](https://svs.gsfc.nasa.gov/5196/) |

- Globe texture: [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/), NASA Earth Observatory
- Hero photograph: Abhishek Mishra via Unsplash
- Fonts: Inter and IBM Plex Mono, under the SIL Open Font License

AEVYRA is an independent project and is not endorsed by NASA. Thank you to NASA's visualization teams and the open-source community.

## AI assistance

Parts of the code, data processing scripts and documentation were written with AI assistance. The values behind the sounds come from analyzing NASA's images with the scripts in this repository. They were not generated by an AI text model.


---

Created by the **AEVYRA team**.
