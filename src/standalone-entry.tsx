import { createRoot } from 'react-dom/client';
import { BunnyWorldsGame } from './components/BunnyWorldsGame';
import bunnyCover from './assets/images/bunny_worlds_2d_cover_1797252360341.jpg';

createRoot(document.getElementById('root')!).render(
  <BunnyWorldsGame
    coverImage={bunnyCover}
    onClose={() => {}}
    standaloneMode
  />
);
