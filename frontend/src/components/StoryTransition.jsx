import { SoundExamples } from './explorer/SoundLesson'
import { nightLights } from '../data/earthStories'
import { nightLightsDataset } from '../data/mlDatasets'

const imageOf = year => nightLightsDataset.getRecord(year)?.image

export default function StoryTransition() {
  return <section id="story" className="story" aria-labelledby="story-title">
    <div className="shell story-content">
      <p className="instrument-label">FROM PICTURE TO SOUND</p>
      <h2 id="story-title" className="story-heading">Every picture has its own <span>sound</span></h2>
      <p className="story-copy max-w-xl">AEVYRA turns NASA images of Earth into music. Play these two years of city lights and listen for the difference: more light means higher, louder notes.</p>
      <div className="story-examples"><SoundExamples kind={nightLights.sonificationId} labels={nightLights.timeline} imageOf={imageOf} /></div>
    </div>
  </section>
}
