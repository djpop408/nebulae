import { createDialKit, createDialRoot } from 'dialkit/vanilla';
import 'dialkit/vanilla/styles.css';
import tuning from './tuning.js';

const kit = createDialKit('Nebulae', tuning, { id: 'pillars-viewer' });
const root = createDialRoot({ position: 'top-right', theme: 'dark', defaultOpen: false });
const unsubscribe = kit.subscribe((values) => {
  viewerTuning = values;
  invalidate(true);
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    unsubscribe();
    kit.destroy();
    root.destroy();
  });
}
