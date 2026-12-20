import { ArrowUpRight, AudioLines, Plus, RadioTower, ScanLine } from 'lucide-react'
import { project } from '../data/project'
import { earthStories } from '../data/earthStories'

const stages = [
  [RadioTower, 'We Observe Earth', 'NASA Earth visualizations reveal patterns across our changing planet.'],
  [ScanLine, 'We Interpret the Data', 'Machine learning groups pixels by brightness or color to extract features from the Night Lights, Aerosols, and Carbon Dioxide images.'],
  [AudioLines, 'We Turn Data Into Sound', 'Sonification maps those features to pitch, loudness, rhythm, and tone color, so each image shapes the sound you hear.'],
]

const questions = [
  ['What is Aevyra?', 'Aevyra is an interactive project that explores changes on Earth through NASA imagery, image analysis, and sound.'],
  ['How does Aevyra turn data into sound?', 'We measure features of each image, such as how much of it is lit. Fixed rules turn those numbers into notes, loudness, and rhythm. The harmony is our musical choice. Open Sound layers in any story to see which parts follow the data.'],
  ['Why did you choose these sounds?', 'Night Lights uses warm strings and piano, with small sparkles for the brightest lights. Aerosols uses a breathy flute and soft wind, because the particles travel through air. Carbon Dioxide uses slow, low strings for a gas we cannot see. We kept to gentle scales so the changes stay pleasant to hear.'],
  ['Can I use Aevyra without seeing the screen?', 'Yes. Listen mode speaks each step, teaches the sound first, and works with one large button, a keyboard, or a screen reader. Android phones can also vibrate with the notes.'],
  ['Are these sounds recorded by NASA?', 'No. Your browser creates the music on your device, using features our team extracted from NASA’s images. It is not a recording of Earth or space.'],
  ['Which Earth datasets are included?', 'Night Lights has annual global maps. GEOS Aerosols has selected frames from a model visualization. DYAMOND Global Carbon Dioxide has selected frames from a model visualization, shown with NASA’s original color scale. Each story has 12 images.'],
  ['What do the colors represent?', 'Each story explains its own colors below the playback controls. They show nighttime illumination, aerosol groups, or modeled carbon dioxide from NASA’s DYAMOND visualization.'],
  ['Where does the scientific information come from?', 'The credits link to NASA’s Scientific Visualization Studio. Our figures summarize pixels in those images. They are not direct measurements of light, aerosols, or carbon dioxide.'],
]

function FAQ() {
  return <div className="faq">
    <h3>Frequently asked questions</h3>
    <div className="faq-list">{questions.map(([question, answer]) =>
      <details key={question}><summary>{question}<Plus size={17} aria-hidden="true" /></summary><p>{answer}</p></details>,
    )}</div>
  </div>
}

export default function Science() {
  return <>
    <section id="science" className="shell science section-space" aria-labelledby="science-title">
      <div className="section-heading science-heading">
        <h2 id="science-title">How It Works</h2>
      </div>
      <ol className="process" aria-label="From Earth observations to sound">
        {stages.map(([Icon, label, description], index) => <li key={label}>
          <div className="angular-glass process-card h-full">
            <div className="process-step" aria-hidden="true">
              <span className="instrument-label">0{index + 1}</span>
              <Icon size={21} strokeWidth={1.45} />
            </div>
            <h3>{label}</h3>
            <p>{description}</p>
          </div>
        </li>)}
      </ol>
    </section>
    <div className="shell section-space">
      <div className="science-details">
        <FAQ />
        <div className="credits">
          <h3>Credits</h3>
          <p>Created by the {project.team} for the NASA Space Apps Challenge.</p>
          <p>Hero photograph by Abhishek Mishra via Unsplash. NASA Earth Observatory’s Blue Marble Next Generation provides the globe texture.</p>
          <a href={project.earthMapUrl}>Blue Marble map <ArrowUpRight size={14} aria-hidden="true" /></a>
          {earthStories.map(({ path, source }) => <a key={path} href={source.url}>{source.label} <ArrowUpRight size={14} aria-hidden="true" /></a>)}
        </div>
      </div>
    </div>
  </>
}
