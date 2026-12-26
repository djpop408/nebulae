// Each entry describes a published observation, never a sample from the shader.
const muse = ['Mc Leod et al. · 2015', 'https://arxiv.org/pdf/1504.03323'];
const shells = ['Lieb et al. · §4.1', 'https://arxiv.org/pdf/2502.02738#page=4'];
const studies = {
  M16: {
    topic: 'How starlight erodes a cloud',
    model: 'The glowing edges illustrate erosion. Their brightness does not measure temperature.',
    views: [
      {
        tab: 'Ionized gas', instrument: 'VLT · MUSE',
        observed: 'MUSE split the light from each part of the pillars into a spectrum. Different ions shine most strongly in different layers at the tips.',
        inferred: 'Comparing emission-line strengths reveals the conditions at the ionized tips. These estimates apply only to that outer gas.',
        rows: [['Electron temperature', '8,000–10,000 K'], ['Electron density', '>2,000 cm⁻³']],
        sources: [muse, ['ESO · MUSE maps', 'https://www.eso.org/public/news/eso1518/']]
      },
      {
        tab: 'Erosion', instrument: 'VLT · MUSE',
        observed: 'Sulfur emission traces gas flowing off the pillars. Ultraviolet light from nearby stars heats the exposed surface.',
        inferred: 'The team estimated how quickly the flow carries material away. The lifetime estimate assumes a steady rate and a total mass of about 200 Suns.',
        rows: [['Mass lost per million years', '≈70 solar masses'], ['Estimated time left', '≈3 million years']],
        sources: [muse, ['ESO · Evaporation', 'https://www.eso.org/public/news/eso1518/']]
      }
    ]
  },
  M1: {
    topic: 'A pulsar and its magnetic field',
    model: 'The copper filaments and blue core are artistic colors. They do not map specific wavelengths or field directions.',
    views: [
      {
        tab: 'X-rays', instrument: 'IXPE · 2–8 keV',
        observed: 'X-ray polarization measures how strongly the light waves share an orientation. Some regions show a much stronger signal than the nebula as a whole.',
        measurements: [['Whole nebula', '≈20%'], ['Highest local values', '≈45–50%']],
        inferred: 'The pattern suggests that much of the magnetic field wraps around the pulsar’s spin axis.',
        sources: [['Bucciantini et al. · IXPE', 'https://arxiv.org/abs/2207.05573']]
      },
      {
        tab: 'Infrared', instrument: 'Webb · NIRCam & MIRI',
        observed: 'In Webb’s composite, red-orange threads trace doubly ionized sulfur. Yellow-white and green loops show where dust collects.',
        inferred: 'Webb also detects a pale glow between filaments. It comes from electrons spiraling through magnetic fields at nearly the speed of light. This is synchrotron radiation.',
        sources: [['NASA · Webb composite', 'https://science.nasa.gov/asset/webb/crab-nebula-nircam-and-miri-image/']]
      }
    ]
  },
  'WR 140': {
    topic: 'Dust shells in motion',
    model: 'The rings suggest successive dust layers. Their spacing and motion are artistic choices.',
    // Section 4.1 gives filter-specific medians. The abstract reports an average.
    views: [
      ['7.7', '332 ± 20', '2,586 ± 152'],
      ['15', '302 ± 14', '2,350 ± 109'],
      ['21', '327 ± 8', '2,547 ± 61']
    ].map(([band, motion, speed]) => ({
      tab: band + ' μm', instrument: 'Webb · MIRI, 2022–23',
      observed: 'Webb tracked the same bright feature (C1) across about 16 shells over 14 months. Compare infrared wavelengths to see the median motion on the sky.',
      measurements: [['Angular motion', motion + ' mas/yr']],
      inferred: 'At an assumed distance of 1.64 kiloparsecs, that angular change gives the speed across our line of sight. The two stars form carbon-rich dust near each close approach.',
      rows: [['Projected speed', speed + ' km/s'], ['Dust cycle', '≈8 years']],
      note: 'mas/yr means milliarcseconds per year.',
      sources: [shells, ['NASA · Dust cycle', 'https://science.nasa.gov/missions/webb/webb-watches-carbon-rich-dust-shells-form-expand-in-star-system/']]
    }))
  }
};

const science = $('science'), notes = $('notes'), entry = $('entry');
const studyFor = index => studies[scenes[index][1]];
function toggleNotes(open) {
  notes.hidden = !open;
  science.setAttribute('aria-expanded', String(open));
  if (open) {
    closeChoices();
    renderStudy();
    $('dismiss').focus({preventScroll:true});
  } else if (notes.contains(document.activeElement)) science.focus({preventScroll:true});
}
function showEvidence(view) {
  const values = pairs => pairs ? '<dl>' + pairs.map(([label, value]) =>
    `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('') + '</dl>' : '';
  $('evidence').innerHTML = `
    <h3>Observed <span>${view.instrument}</span></h3>
    <p>${view.observed}</p>${values(view.measurements)}
    ${view.note ? `<small>${view.note}</small>` : ''}
    <h3>Inferred</h3><p>${view.inferred}</p>${values(view.rows)}
    <h3>Simulated</h3><p>${studyFor(scene).model}</p>
    <footer aria-label="Sources">${view.sources.map(([name,url]) =>
      `<a target="_blank" rel="noopener noreferrer" href="${url}">${name} ↗</a>`).join('')}</footer>`;
}
function renderStudy(indexOnly = false) {
  if (notes.hidden) return;
  const study = studyFor(scene);
  const directory = indexOnly || !study;
  $('studyTitle').textContent = directory ? 'Science studies' : scenes[scene][0];
  $('directory').hidden = directory;
  notes.scrollTop = 0;
  if (directory) {
    entry.innerHTML = '<p>Explore what telescopes reveal about three of the objects in this collection.</p>';
    scenes.forEach(([name], i) => {
      const item = studyFor(i);
      if (!item) return;
      const link = document.createElement('button');
      link.className = 'case';
      link.innerHTML = `<img src="${previews[i]}" alt=""><span>${name}<small>${item.topic}</small></span>`;
      link.onclick = () => {
        $('dismiss').focus({preventScroll:true});
        if (i === scene && requestedScene === scene) renderStudy();
        else showScene(i);
      };
      entry.append(link);
    });
    return;
  }
  entry.innerHTML = `<p class="subject">${study.topic}</p>
    <div id="bands" role="group" aria-label="Observation"></div>
    <div id="evidence" aria-live="polite"></div>`;
  study.views.forEach((view, i) => {
    const button = document.createElement('button');
    button.textContent = view.tab;
    button.setAttribute('aria-pressed', String(i === 0));
    button.onclick = () => {
      for (const b of $('bands').children) b.setAttribute('aria-pressed', String(b === button));
      showEvidence(view);
    };
    $('bands').append(button);
  });
  showEvidence(study.views[0]);
}
science.onclick = () => toggleNotes(notes.hidden);
$('dismiss').onclick = () => toggleNotes(false);
$('directory').onclick = () => {
  renderStudy(true);
  entry.querySelector('button').focus({preventScroll:true});
};
