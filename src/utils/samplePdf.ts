/**
 * Generates a real, valid, single-page PDF document in-memory containing study
 * notes on Cellular Respiration & ATP Synthesis so users can test the real
 * PDF-to-Gemini pipeline even if they don't have a PDF file on hand.
 */
export function createSampleLecturePdfFile(): File {
  const lines = [
    'Biology 101 Lecture Notes: Cellular Respiration and ATP Synthesis',
    '',
    '1. Overview of Cellular Respiration',
    'Cellular respiration is the metabolic pathway cells use to convert chemical',
    'energy from glucose into adenosine triphosphate (ATP). The overall balanced',
    'equation is C6H12O6 + 6 O2 -> 6 CO2 + 6 H2O + ATP + heat.',
    'In eukaryotic cells, respiration begins in the cytosol and finishes inside',
    'the mitochondria. The three core stages are glycolysis, the citric acid',
    'cycle (Krebs cycle), and oxidative phosphorylation.',
    '',
    '2. Glycolysis (Cytosol)',
    'Glycolysis splits one 6-carbon glucose molecule into two 3-carbon pyruvate',
    'molecules. It occurs in the cytosol and does not require oxygen (anaerobic).',
    'Net yield per glucose: 2 ATP (via substrate-level phosphorylation) and',
    '2 NADH electron carriers. Phosphofructokinase (PFK) is the key allosteric',
    'pacemaker enzyme regulated by ATP and citrate levels.',
    '',
    '3. Pyruvate Oxidation and the Citric Acid Cycle (Mitochondrial Matrix)',
    'When oxygen is present, pyruvate enters the mitochondrial matrix and is',
    'converted into acetyl-CoA, releasing CO2 and generating NADH. Each turn of',
    'the citric acid cycle oxidizes acetyl-CoA to release 2 CO2 molecules and',
    'produces 3 NADH, 1 FADH2, and 1 GTP/ATP per acetyl group (doubled per glucose).',
    '',
    '4. Oxidative Phosphorylation (Inner Mitochondrial Membrane)',
    'NADH and FADH2 donate high-energy electrons to the electron transport chain',
    '(Complexes I-IV). As electrons move toward the terminal electron acceptor',
    'oxygen (forming water), protons (H+) are pumped into the intermembrane space.',
    'This proton-motive force drives ATP synthase via chemiosmosis, yielding',
    'roughly 26 to 28 ATP per glucose, for a total yield near 30 to 32 ATP.',
    '',
    '5. Fermentation When Oxygen Is Absent',
    'Without oxygen, the electron transport chain stalls. Fermentation',
    'regenerates NAD+ from NADH so glycolysis can continue producing 2 ATP.',
    'Yeast performs alcohol fermentation (ethanol + CO2), while human muscle',
    'cells perform lactic acid fermentation during intense sprinting.',
  ];

  const escapePdfText = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const streamOps: string[] = ['BT', '/F1 10.5 Tf', '54 745 Td', '14 TL'];
  lines.forEach((line, idx) => {
    if (idx === 0) {
      streamOps.push(`/F2 13 Tf (${escapePdfText(line)}) Tj /F1 10.5 Tf`);
    } else if (line === '') {
      streamOps.push('T*');
    } else {
      streamOps.push(`T* (${escapePdfText(line)}) Tj`);
    }
  });
  streamOps.push('ET');

  const contentStream = streamOps.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new TextEncoder().encode(pdf);
  return new File([bytes], 'Cellular_Respiration_Lecture_Notes.pdf', {
    type: 'application/pdf',
  });
}
