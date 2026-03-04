import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

const OUTPUT_PATH = path.resolve('public/PSISHIFT-Circuit-Diagrams.pdf');

const MARGIN = 72;
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;

const doc = new PDFDocument({
  size: 'LETTER',
  margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
  info: {
    Title: 'PSISHIFT-Eva: Quantum Circuit Diagrams',
    Author: 'Megan Middleton',
    Subject: 'Circuit diagrams for nonlinear QM experiments on IBM and IonQ quantum hardware',
  },
  bufferPages: true,
});

const stream = fs.createWriteStream(OUTPUT_PATH);
doc.pipe(stream);

const WIRE_SPACING = 40;
const GATE_SIZE = 28;
const METER_SIZE = 20;

function checkPageBreak(needed: number) {
  if (doc.y > PAGE_HEIGHT - MARGIN - needed) {
    doc.addPage();
  }
}

function drawWire(x1: number, y: number, x2: number, style: 'quantum' | 'classical' = 'quantum') {
  doc.save();
  if (style === 'classical') {
    doc.moveTo(x1, y - 1).lineTo(x2, y - 1).lineWidth(0.4).strokeColor('#000000').stroke();
    doc.moveTo(x1, y + 1).lineTo(x2, y + 1).lineWidth(0.4).strokeColor('#000000').stroke();
  } else {
    doc.moveTo(x1, y).lineTo(x2, y).lineWidth(0.8).strokeColor('#000000').stroke();
  }
  doc.restore();
}

function drawGateBox(x: number, y: number, label: string, w: number = GATE_SIZE, h: number = GATE_SIZE, color: string = '#ffffff') {
  doc.save();
  doc.rect(x - w / 2, y - h / 2, w, h).fillAndStroke(color, '#000000');
  doc.fillColor('#000000').font('Helvetica-Bold').fontSize(9);
  doc.text(label, x - w / 2, y - 5, { width: w, align: 'center' });
  doc.restore();
}

function drawControlDot(x: number, y: number) {
  doc.save();
  doc.circle(x, y, 4).fill('#000000');
  doc.restore();
}

function drawTargetCircle(x: number, y: number) {
  doc.save();
  doc.circle(x, y, 10).lineWidth(1.2).strokeColor('#000000').stroke();
  doc.moveTo(x - 10, y).lineTo(x + 10, y).lineWidth(0.8).stroke();
  doc.moveTo(x, y - 10).lineTo(x, y + 10).lineWidth(0.8).stroke();
  doc.restore();
}

function drawControlLine(x: number, y1: number, y2: number) {
  doc.save();
  doc.moveTo(x, y1).lineTo(x, y2).lineWidth(0.8).strokeColor('#000000').stroke();
  doc.restore();
}

function drawMeter(x: number, y: number) {
  const s = METER_SIZE;
  doc.save();
  doc.rect(x - s / 2, y - s / 2, s, s).fillAndStroke('#f8f8f8', '#000000');
  doc.save();
  const arcR = s * 0.3;
  const arcCx = x;
  const arcCy = y + 2;
  doc.path(`M ${arcCx - arcR} ${arcCy} A ${arcR} ${arcR} 0 0 1 ${arcCx + arcR} ${arcCy}`)
    .lineWidth(0.8).strokeColor('#000000').stroke();
  doc.moveTo(arcCx, arcCy).lineTo(arcCx + arcR * 0.7, arcCy - arcR * 0.9)
    .lineWidth(0.8).strokeColor('#000000').stroke();
  doc.restore();
  doc.restore();
}

function drawQubitLabel(x: number, y: number, label: string) {
  doc.save();
  doc.font('Helvetica').fontSize(10).fillColor('#000000');
  doc.text(label, x - 50, y - 5, { width: 45, align: 'right' });
  doc.restore();
}

function drawBraceAnnotation(x1: number, x2: number, y: number, label: string, above: boolean = false) {
  const midX = (x1 + x2) / 2;
  const tipY = above ? y - 8 : y + 8;
  const labelY = above ? tipY - 14 : tipY + 4;
  doc.save();
  doc.moveTo(x1, y).quadraticCurveTo(x1, tipY, midX, tipY);
  doc.quadraticCurveTo(x2, tipY, x2, y);
  doc.lineWidth(0.6).strokeColor('#666666').stroke();
  doc.font('Helvetica').fontSize(7).fillColor('#666666');
  doc.text(label, midX - 40, labelY, { width: 80, align: 'center' });
  doc.restore();
}

function addTitle(text: string) {
  doc.font('Helvetica-Bold').fontSize(16).fillColor('#000000');
  doc.text(text, MARGIN, doc.y, { width: CONTENT_WIDTH, align: 'center' });
  doc.moveDown(0.3);
}

function addSubtitle(text: string) {
  doc.font('Helvetica').fontSize(11).fillColor('#444444');
  doc.text(text, MARGIN, doc.y, { width: CONTENT_WIDTH, align: 'center' });
  doc.moveDown(0.5);
}

function addSectionTitle(text: string) {
  doc.moveDown(0.6);
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#000000');
  doc.text(text, MARGIN, doc.y, { width: CONTENT_WIDTH });
  doc.moveDown(0.3);
}

function addCaption(text: string) {
  doc.moveDown(0.2);
  doc.font('Helvetica').fontSize(8.5).fillColor('#333333');
  doc.text(text, MARGIN + 20, doc.y, { width: CONTENT_WIDTH - 40, align: 'center', lineGap: 2 });
  doc.moveDown(0.3);
}

function addBody(text: string) {
  doc.font('Helvetica').fontSize(10).fillColor('#000000');
  doc.text(text, MARGIN, doc.y, { width: CONTENT_WIDTH, lineGap: 3 });
  doc.moveDown(0.3);
}

function addEquation(text: string) {
  doc.font('Courier').fontSize(9.5).fillColor('#222222');
  doc.text(text, MARGIN + 30, doc.y, { width: CONTENT_WIDTH - 60, lineGap: 2 });
  doc.moveDown(0.3);
}

addTitle('PSISHIFT-Eva: Quantum Circuit Diagrams');
doc.moveDown(0.1);
doc.font('Helvetica').fontSize(11).fillColor('#000000');
doc.text('Megan Middleton', MARGIN, doc.y, { width: CONTENT_WIDTH, align: 'center' });
doc.moveDown(0.1);
const today = new Date();
const dateStr = today.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
doc.font('Helvetica').fontSize(10).fillColor('#666666');
doc.text(dateStr, MARGIN, doc.y, { width: CONTENT_WIDTH, align: 'center' });
doc.moveDown(0.6);

doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + CONTENT_WIDTH, doc.y).lineWidth(0.5).strokeColor('#cccccc').stroke();
doc.moveDown(0.6);

addBody('This document contains five quantum circuit diagrams for the PSISHIFT-Eva nonlinear quantum mechanics experiment: Bell state preparation, three encoding techniques for nonlinear evolution on linear hardware, and the full distributed QPU protocol. Each diagram shows the exact gate sequences, qubit roles, and measurement points as implemented on IBM and IonQ quantum processors.');

addSectionTitle('Circuit 1: Asymmetric Bell State Preparation');

addBody('This circuit prepares an entangled Bell state with configurable asymmetry. The asymmetry parameter (0 to 0.95) controls the relative amplitudes of the |00> and |11> components, producing states of the form |Phi+> = alpha|00> + beta|11> where alpha != beta.');

doc.moveDown(0.3);

checkPageBreak(180);
{
  const circLeft = MARGIN + 55;
  const circRight = MARGIN + CONTENT_WIDTH - 30;
  const wireLen = circRight - circLeft;
  const q0y = doc.y + 25;
  const q1y = q0y + WIRE_SPACING;

  drawQubitLabel(circLeft, q0y, '|0>');
  drawQubitLabel(circLeft, q1y, '|0>');

  drawWire(circLeft, q0y, circRight);
  drawWire(circLeft, q1y, circRight);

  const ryX = circLeft + wireLen * 0.12;
  drawGateBox(ryX, q0y, 'Ry(th)', 36, GATE_SIZE, '#e8f0fe');

  const hX = circLeft + wireLen * 0.28;
  drawGateBox(hX, q0y, 'H', GATE_SIZE, GATE_SIZE, '#e8f0fe');

  const cnotX = circLeft + wireLen * 0.46;
  drawControlDot(cnotX, q0y);
  drawControlLine(cnotX, q0y, q1y);
  drawTargetCircle(cnotX, q1y);

  const m1X = circLeft + wireLen * 0.65;
  drawMeter(m1X, q0y);

  const m2X = circLeft + wireLen * 0.80;
  drawMeter(m2X, q1y);

  doc.save();
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#cc3333');
  doc.text('Alice', m1X - 14, q0y - 24, { width: 28, align: 'center' });
  doc.fillColor('#3366cc');
  doc.text('Bob', m2X - 14, q1y + 14, { width: 28, align: 'center' });
  doc.restore();

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#888888');
  doc.text('qubit 0', circLeft - 50, q0y + 8, { width: 45, align: 'right' });
  doc.text('qubit 1', circLeft - 50, q1y + 8, { width: 45, align: 'right' });
  doc.restore();

  drawBraceAnnotation(ryX - 18, hX + 14, q0y - 20, 'State prep', true);
  drawBraceAnnotation(cnotX - 10, cnotX + 10, q1y + 16, 'Entangle');

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#666666');
  const stateX = cnotX + 20;
  doc.text('|Phi+> = alpha|00> + beta|11>', stateX, (q0y + q1y) / 2 - 4, { width: 120 });
  doc.restore();

  doc.y = q1y + 40;
}

addCaption('Figure 1: Asymmetric Bell State Preparation. Ry(theta) rotates qubit 0 to set the asymmetry parameter (theta = 2*arcsin(beta)), controlling the ratio alpha/beta. The Hadamard gate (H) creates superposition, and CNOT entangles the two qubits. The resulting state |Phi+> = alpha|00> + beta|11> is the input for all nonlinear evolution experiments. Alice measures qubit 0 in a chosen basis (Z or X); Bob measures qubit 1.');

doc.moveDown(0.3);
addBody('Gate details:');
addEquation('Ry(theta) = [[cos(theta/2), -sin(theta/2)], [sin(theta/2), cos(theta/2)]]');
addEquation('H = (1/sqrt(2)) [[1, 1], [1, -1]]');
addEquation('CNOT = [[1,0,0,0], [0,1,0,0], [0,0,0,1], [0,0,1,0]]');

doc.moveDown(0.3);
addBody('When theta = 0: symmetric Bell state (alpha = beta = 1/sqrt(2)). When theta > 0: asymmetric state with configurable alpha != beta. Asymmetry parameter range: 0 to 0.95.');

doc.addPage();

addSectionTitle('Circuit 2: Ancilla-Mediated Nonlinear Gate');

addBody('Standard quantum gates are linear unitary operators, making direct implementation of nonlinear evolution impossible. This circuit uses an ancilla qubit to create effective state-dependent coupling terms proportional to |c_i|^2 * |c_j|^2, encoding Weinberg-type nonlinear phase kicks on linear hardware.');

doc.moveDown(0.3);

checkPageBreak(220);
{
  const circLeft = MARGIN + 55;
  const circRight = MARGIN + CONTENT_WIDTH - 30;
  const wireLen = circRight - circLeft;
  const q0y = doc.y + 25;
  const q1y = q0y + WIRE_SPACING;
  const ancY = q1y + WIRE_SPACING;

  drawQubitLabel(circLeft, q0y, 'q0');
  drawQubitLabel(circLeft, q1y, 'q1');
  drawQubitLabel(circLeft, ancY, 'anc |0>');

  drawWire(circLeft, q0y, circRight);
  drawWire(circLeft, q1y, circRight);
  drawWire(circLeft, ancY, circRight);

  const cx1 = circLeft + wireLen * 0.08;
  drawControlDot(cx1, q0y);
  drawControlLine(cx1, q0y, ancY);
  drawTargetCircle(cx1, ancY);

  const tdagX = circLeft + wireLen * 0.19;
  drawGateBox(tdagX, ancY, 'Tdag', 28, GATE_SIZE, '#fff3e0');

  const cx2 = circLeft + wireLen * 0.30;
  drawControlDot(cx2, q1y);
  drawControlLine(cx2, q1y, ancY);
  drawTargetCircle(cx2, ancY);

  const tX = circLeft + wireLen * 0.41;
  drawGateBox(tX, ancY, 'T', 28, GATE_SIZE, '#fff3e0');

  const cx3 = circLeft + wireLen * 0.52;
  drawControlDot(cx3, q0y);
  drawControlLine(cx3, q0y, ancY);
  drawTargetCircle(cx3, ancY);

  const rz1 = circLeft + wireLen * 0.66;
  drawGateBox(rz1, q0y, 'Rz(phi)', 36, GATE_SIZE, '#e8f5e9');
  drawGateBox(rz1, q1y, 'Rz(phi)', 36, GATE_SIZE, '#e8f5e9');

  const mAncX = circLeft + wireLen * 0.82;
  drawMeter(mAncX, ancY);

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#888888');
  doc.text('data qubit', circLeft - 50, q0y + 8, { width: 45, align: 'right' });
  doc.text('data qubit', circLeft - 50, q1y + 8, { width: 45, align: 'right' });
  doc.text('ancilla', circLeft - 50, ancY + 8, { width: 45, align: 'right' });
  doc.restore();

  drawBraceAnnotation(cx1 - 12, cx3 + 12, ancY + 16, 'Toffoli decomposition');
  drawBraceAnnotation(rz1 - 18, rz1 + 18, q0y - 20, 'NL phase', true);

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#cc6600');
  doc.text('Creates |c_i|^2*|c_j|^2 coupling', cx2 - 50, ancY + 32, { width: 100, align: 'center' });
  doc.restore();

  doc.y = ancY + 50;
}

addCaption('Figure 2: Ancilla-Mediated Nonlinear Gate. The CNOT-Tdag-CNOT-T sequence (Toffoli decomposition) entangles the ancilla with both data qubits, creating an effective phase that depends on the product |c_i|^2 * |c_j|^2. The Rz gates then apply state-dependent phase rotations to the data qubits, encoding the Weinberg nonlinear phase kick c_i -> c_i * exp(-i*epsilon*chi*|c_i|^2). The ancilla is measured and discarded.');

doc.moveDown(0.3);
addBody('How this creates nonlinearity on linear hardware:');
addBody('1. The first CNOT copies qubit 0\'s state information onto the ancilla.');
addBody('2. Tdag (T-dagger) applies a -pi/8 phase rotation, conditioned on the ancilla state.');
addBody('3. The second CNOT entangles qubit 1 with the ancilla, creating a three-body correlation.');
addBody('4. T applies a +pi/8 phase rotation. The net Tdag-T sequence creates a phase that depends on BOTH qubit states simultaneously.');
addBody('5. The third CNOT uncomputes qubit 0\'s entanglement with the ancilla.');
addBody('6. Rz(phi) applies the accumulated state-dependent phase as a rotation on each data qubit, where phi = epsilon * chi * |c_i|^2.');

doc.moveDown(0.3);
addBody('The effective coupling term |c_i|^2 * |c_j|^2 is genuinely nonlinear \u2014 no single- or two-qubit linear gate can produce this dependence. The ancilla mediates it by temporarily entangling with both data qubits.');

doc.addPage();

addSectionTitle('Circuit 3: Iterative Feedback Protocol');

addBody('This circuit implements intra-evolution feedback: mid-circuit measurements extract state-dependent information, which is classically fed forward as gate parameters for the next evolution step. This creates effective nonlinearity through a classical-quantum hybrid loop.');

doc.moveDown(0.3);

checkPageBreak(250);
{
  const circLeft = MARGIN + 55;
  const circRight = MARGIN + CONTENT_WIDTH - 30;
  const wireLen = circRight - circLeft;
  const q0y = doc.y + 25;
  const q1y = q0y + WIRE_SPACING;
  const clY = q1y + WIRE_SPACING + 8;

  drawQubitLabel(circLeft, q0y, 'q0');
  drawQubitLabel(circLeft, q1y, 'q1');

  drawWire(circLeft, q0y, circRight);
  drawWire(circLeft, q1y, circRight);

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#888888');
  doc.text('classical', circLeft - 50, clY - 4, { width: 45, align: 'right' });
  doc.restore();

  const nl1X = circLeft + wireLen * 0.08;
  drawGateBox(nl1X, q0y, 'NL', 28, GATE_SIZE, '#fce4ec');
  drawGateBox(nl1X, q1y, 'NL', 28, GATE_SIZE, '#fce4ec');

  const m1X = circLeft + wireLen * 0.22;
  drawMeter(m1X, q0y);

  doc.save();
  doc.moveTo(m1X, q0y + METER_SIZE / 2 + 1).lineTo(m1X, clY)
    .lineWidth(0.5).strokeColor('#000000').stroke();
  doc.restore();

  drawWire(m1X, clY, circLeft + wireLen * 0.37 - 5, 'classical');

  doc.save();
  const arrowX = circLeft + wireLen * 0.37 - 5;
  doc.moveTo(arrowX - 4, clY - 2).lineTo(arrowX, clY).lineTo(arrowX - 4, clY + 2).lineWidth(0.5).strokeColor('#000000').stroke();
  doc.restore();

  const u1X = circLeft + wireLen * 0.37;
  drawGateBox(u1X, q0y, 'U(m1)', 36, GATE_SIZE, '#e3f2fd');
  drawGateBox(u1X, q1y, 'U(m1)', 36, GATE_SIZE, '#e3f2fd');

  doc.save();
  doc.moveTo(u1X, clY).lineTo(u1X, q1y + GATE_SIZE / 2 + 1)
    .lineWidth(0.5).strokeColor('#000000').dash(3, { space: 2 }).stroke();
  doc.restore();

  const nl2X = circLeft + wireLen * 0.52;
  drawGateBox(nl2X, q0y, 'NL', 28, GATE_SIZE, '#fce4ec');
  drawGateBox(nl2X, q1y, 'NL', 28, GATE_SIZE, '#fce4ec');

  const m2X = circLeft + wireLen * 0.66;
  drawMeter(m2X, q0y);

  doc.save();
  doc.moveTo(m2X, q0y + METER_SIZE / 2 + 1).lineTo(m2X, clY)
    .lineWidth(0.5).strokeColor('#000000').stroke();
  doc.restore();

  drawWire(m2X, clY, circLeft + wireLen * 0.81 - 5, 'classical');

  doc.save();
  const arrowX2 = circLeft + wireLen * 0.81 - 5;
  doc.moveTo(arrowX2 - 4, clY - 2).lineTo(arrowX2, clY).lineTo(arrowX2 - 4, clY + 2).lineWidth(0.5).strokeColor('#000000').stroke();
  doc.restore();

  const u2X = circLeft + wireLen * 0.81;
  drawGateBox(u2X, q0y, 'U(m2)', 36, GATE_SIZE, '#e3f2fd');
  drawGateBox(u2X, q1y, 'U(m2)', 36, GATE_SIZE, '#e3f2fd');

  doc.save();
  doc.moveTo(u2X, clY).lineTo(u2X, q1y + GATE_SIZE / 2 + 1)
    .lineWidth(0.5).strokeColor('#000000').dash(3, { space: 2 }).stroke();
  doc.restore();

  const mFinalX = circLeft + wireLen * 0.94;
  drawMeter(mFinalX, q0y);
  drawMeter(mFinalX, q1y);

  doc.save();
  doc.font('Helvetica-Bold').fontSize(7).fillColor('#666666');
  doc.text('Step 1', nl1X - 14, q1y + 20, { width: 28, align: 'center' });
  doc.text('Feedback 1', u1X - 22, q1y + 20, { width: 44, align: 'center' });
  doc.text('Step 2', nl2X - 14, q1y + 20, { width: 28, align: 'center' });
  doc.text('Feedback 2', u2X - 22, q1y + 20, { width: 44, align: 'center' });
  doc.text('Final', mFinalX - 14, q1y + 20, { width: 28, align: 'center' });
  doc.restore();

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#cc3333');
  doc.text('m1', m1X - 8, q0y + 16, { width: 16, align: 'center' });
  doc.text('m2', m2X - 8, q0y + 16, { width: 16, align: 'center' });
  doc.restore();

  doc.y = clY + 20;
}

addCaption('Figure 3: Iterative Feedback Protocol. NL gates apply nonlinear evolution (e.g., Weinberg phase kicks). Mid-circuit measurement extracts outcome m, which is classically forwarded (double lines) to parameterize the next unitary U(m). The gate parameters for step n+1 depend on measurement outcomes from step n, creating effective state-dependent evolution: |psi_(n+1)> = U(<psi_n|O|psi_n>) |psi_n>. Configurable from 1 to 1000 evolution steps; when steps > 1, epsilon is divided by N per step so feedback compounds.');

doc.moveDown(0.3);
addBody('The feedback loop creates effective nonlinearity:');
addBody('1. NL gates apply the initial nonlinear phase kicks to both qubits.');
addBody('2. Mid-circuit measurement on qubit 0 extracts state-dependent information (outcome m1).');
addBody('3. The measurement outcome m1 is a function of the current quantum state \u2014 specifically, it samples from the probability distribution |c_i|^2.');
addBody('4. U(m1) gates use m1 as a parameter: different measurement outcomes produce different gate angles.');
addBody('5. This means the evolution applied in step 2 depends on the state that existed in step 1 \u2014 exactly the definition of nonlinear evolution H[psi].');
addBody('6. The process repeats: measure again, feed forward m2, apply U(m2).');

doc.moveDown(0.3);
addBody('With N evolution steps, epsilon is divided by N per step (epsilon/N), allowing the feedback to compound across iterations. At N = 1, this reduces to a single application. At N = 100 or N = 1000, subtle nonlinear effects accumulate through repeated measurement-feedback cycles.');

doc.addPage();

addSectionTitle('Circuit 4: Multi-Controlled Phase Accumulation');

addBody('This technique uses chains of controlled-phase gates across qubit triplets to create higher-order (cubic) nonlinear terms that no single- or two-qubit gate can produce alone.');

doc.moveDown(0.3);

checkPageBreak(220);
{
  const circLeft = MARGIN + 55;
  const circRight = MARGIN + CONTENT_WIDTH - 30;
  const wireLen = circRight - circLeft;
  const q0y = doc.y + 25;
  const q1y = q0y + WIRE_SPACING;
  const q2y = q1y + WIRE_SPACING;

  drawQubitLabel(circLeft, q0y, 'q0');
  drawQubitLabel(circLeft, q1y, 'q1');
  drawQubitLabel(circLeft, q2y, 'q2');

  drawWire(circLeft, q0y, circRight);
  drawWire(circLeft, q1y, circRight);
  drawWire(circLeft, q2y, circRight);

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#888888');
  doc.text('cognitive', circLeft - 50, q0y + 8, { width: 45, align: 'right' });
  doc.text('cognitive', circLeft - 50, q1y + 8, { width: 45, align: 'right' });
  doc.text('cognitive', circLeft - 50, q2y + 8, { width: 45, align: 'right' });
  doc.restore();

  const cp1X = circLeft + wireLen * 0.12;
  drawControlDot(cp1X, q0y);
  drawControlLine(cp1X, q0y, q1y);
  drawGateBox(cp1X, q1y, 'P(phi1)', 36, GATE_SIZE, '#f3e5f5');

  const cp2X = circLeft + wireLen * 0.28;
  drawControlDot(cp2X, q1y);
  drawControlLine(cp2X, q1y, q2y);
  drawGateBox(cp2X, q2y, 'P(phi2)', 36, GATE_SIZE, '#f3e5f5');

  const ccpX = circLeft + wireLen * 0.48;
  drawControlDot(ccpX, q0y);
  drawControlDot(ccpX, q1y);
  drawControlLine(ccpX, q0y, q2y);
  drawGateBox(ccpX, q2y, 'Rz(phi3)', 36, GATE_SIZE, '#ede7f6');

  const cp3X = circLeft + wireLen * 0.66;
  drawControlDot(cp3X, q0y);
  drawControlLine(cp3X, q0y, q2y);
  drawGateBox(cp3X, q2y, 'P(phi4)', 36, GATE_SIZE, '#f3e5f5');

  const mX = circLeft + wireLen * 0.85;
  drawMeter(mX, q0y);
  drawMeter(mX, q1y);
  drawMeter(mX, q2y);

  drawBraceAnnotation(cp1X - 18, cp2X + 18, q2y + 16, 'Pairwise CPhase');
  drawBraceAnnotation(ccpX - 18, ccpX + 18, q0y - 20, 'CCPhase (cubic)', true);

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#7b1fa2');
  doc.text('|c_i|^2*|c_j|^2*|c_k|^2', ccpX - 45, q2y + 18, { width: 90, align: 'center' });
  doc.restore();

  doc.y = q2y + 40;
}

addCaption('Figure 4: Multi-Controlled Phase Accumulation. Controlled-Phase (CPhase) gates create pairwise coupling terms |c_i|^2*|c_j|^2 between cognitive qubits. The doubly-controlled CCPhase (controlled-controlled-Rz) gate creates a cubic nonlinear term |c_i|^2*|c_j|^2*|c_k|^2 across all three qubits. The phase angles phi1 through phi4 are proportional to the coupling constants epsilon*chi. This technique generalizes to N qubits with N-controlled gates for N-th order nonlinearity.');

doc.moveDown(0.3);
addBody('Nonlinear order analysis:');
addEquation('CPhase:   phi_ij  = epsilon * chi * |c_i|^2 * |c_j|^2     (quadratic)');
addEquation('CCPhase:  phi_ijk = epsilon * chi * |c_i|^2 * |c_j|^2 * |c_k|^2  (cubic)');
doc.moveDown(0.2);
addBody('The cubic term cannot be decomposed into products of single- or two-qubit operations \u2014 it is an irreducibly three-body interaction. This is analogous to how three-body forces in nuclear physics cannot be reduced to pairwise interactions.');

doc.addPage();

addSectionTitle('Circuit 5: Full Distributed QPU Experiment Protocol');

addBody('This diagram shows the complete end-to-end experiment as run across geographically separated quantum processors. Alice operates on IBM hardware in Yorktown Heights, NY. Bob operates on IonQ hardware in College Park, MD (~358 km separation, exceeding the 1.195 ms light cone).');

doc.moveDown(0.3);

checkPageBreak(320);
{
  const circLeft = MARGIN + 10;
  const circRight = MARGIN + CONTENT_WIDTH - 10;
  const wireLen = circRight - circLeft;

  const aliceBoxTop = doc.y;
  const aliceBoxH = 200;
  const bobBoxTop = aliceBoxTop;
  const splitX = circLeft + wireLen * 0.52;

  doc.save();
  doc.rect(circLeft, aliceBoxTop, splitX - circLeft - 8, aliceBoxH)
    .lineWidth(1).dash(4, { space: 3 }).strokeColor('#cc3333').stroke();
  doc.rect(splitX + 8, bobBoxTop, circRight - splitX - 8, aliceBoxH)
    .lineWidth(1).dash(4, { space: 3 }).strokeColor('#3366cc').stroke();
  doc.restore();

  doc.save();
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#cc3333');
  doc.text('Alice (IBM Quantum)', circLeft + 5, aliceBoxTop + 5, { width: 150 });
  doc.font('Helvetica').fontSize(7).fillColor('#cc3333');
  doc.text('Yorktown Heights, NY', circLeft + 5, aliceBoxTop + 17, { width: 150 });
  doc.restore();

  doc.save();
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#3366cc');
  doc.text('Bob (IonQ Aria)', splitX + 13, bobBoxTop + 5, { width: 150 });
  doc.font('Helvetica').fontSize(7).fillColor('#3366cc');
  doc.text('College Park, MD', splitX + 13, bobBoxTop + 17, { width: 150 });
  doc.restore();

  const q0y = aliceBoxTop + 50;
  const q1y = q0y + WIRE_SPACING;
  const ancY = q1y + WIRE_SPACING;
  const clY = ancY + 35;

  const aLeft = circLeft + 55;
  const aRight = splitX - 15;
  const aWireLen = aRight - aLeft;

  drawQubitLabel(aLeft, q0y, '|0>');
  drawQubitLabel(aLeft, q1y, '|0>');
  drawQubitLabel(aLeft, ancY, 'anc |0>');

  drawWire(aLeft, q0y, aRight);
  drawWire(aLeft, q1y, aRight);
  drawWire(aLeft, ancY, aRight);

  const aRyX = aLeft + aWireLen * 0.08;
  drawGateBox(aRyX, q0y, 'Ry', 24, 22, '#e8f0fe');

  const aHX = aLeft + aWireLen * 0.20;
  drawGateBox(aHX, q0y, 'H', 24, 22, '#e8f0fe');

  const aCnotX = aLeft + aWireLen * 0.32;
  drawControlDot(aCnotX, q0y);
  drawControlLine(aCnotX, q0y, q1y);
  drawTargetCircle(aCnotX, q1y);

  const aNlCx1 = aLeft + aWireLen * 0.46;
  drawControlDot(aNlCx1, q0y);
  drawControlLine(aNlCx1, q0y, ancY);
  drawTargetCircle(aNlCx1, ancY);

  const aTdX = aLeft + aWireLen * 0.56;
  drawGateBox(aTdX, ancY, 'Tdag', 22, 20, '#fff3e0');

  const aNlCx2 = aLeft + aWireLen * 0.66;
  drawControlDot(aNlCx2, q1y);
  drawControlLine(aNlCx2, q1y, ancY);
  drawTargetCircle(aNlCx2, ancY);

  const aRzX = aLeft + aWireLen * 0.78;
  drawGateBox(aRzX, q0y, 'Rz', 24, 22, '#e8f5e9');

  const aMX = aLeft + aWireLen * 0.90;
  drawMeter(aMX, q0y);

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#cc3333');
  doc.text('basis: Z or X', aMX - 20, q0y - 22, { width: 40, align: 'center' });
  doc.restore();

  const bLeft = splitX + 50;
  const bRight = circRight - 10;
  const bWireLen = bRight - bLeft;

  drawQubitLabel(bLeft, q1y, 'q1');

  drawWire(bLeft, q1y, bRight);

  doc.save();
  doc.moveTo(splitX - 5, q1y).lineTo(splitX + 50, q1y)
    .lineWidth(0.5).dash(3, { space: 2 }).strokeColor('#888888').stroke();
  doc.restore();

  doc.save();
  doc.font('Helvetica').fontSize(6).fillColor('#888888');
  doc.text('entangled', splitX - 2, q1y - 10, { width: 55, align: 'center' });
  doc.text('~358 km', splitX - 2, q1y + 4, { width: 55, align: 'center' });
  doc.restore();

  const bMX = bLeft + bWireLen * 0.5;
  drawMeter(bMX, q1y);

  doc.save();
  doc.font('Helvetica').fontSize(7).fillColor('#3366cc');
  doc.text('infer Alice\'s basis', bMX - 30, q1y + 16, { width: 60, align: 'center' });
  doc.text('from statistics', bMX - 30, q1y + 25, { width: 60, align: 'center' });
  doc.restore();

  drawWire(aMX + 2, clY, splitX - 5, 'classical');
  drawWire(splitX + 5, clY, bLeft + bWireLen * 0.3, 'classical');

  doc.save();
  doc.font('Helvetica').fontSize(6).fillColor('#888888');
  doc.text('classical channel (post-experiment)', circLeft + 80, clY - 10, { width: 150, align: 'center' });
  doc.restore();

  doc.y = aliceBoxTop + aliceBoxH + 10;
}

addCaption('Figure 5: Full Distributed QPU Experiment Protocol. Alice prepares the Bell state and applies nonlinear evolution (ancilla-mediated encoding) on IBM hardware. She measures qubit 0 in a randomly chosen basis (Z or X). Bob receives qubit 1 on IonQ hardware (~358 km away) and measures it. Over hundreds of shots, Bob attempts to infer Alice\'s basis choice from his measurement statistics alone. Under linear QM, his accuracy is bounded at 50%. Under nonlinear QM, the Weinberg phase kicks create detectable asymmetry (observed: 56\u201364%).');

doc.addPage();

addSectionTitle('Summary: Five Circuit Diagrams');

doc.moveDown(0.2);

const summaryData = [
  ['Technique', 'Circuit', 'Nonlinear Order', 'Mechanism'],
  ['Bell State Prep', 'Fig. 1', 'N/A (input state)', 'Ry + H + CNOT produces asymmetric Bell state alpha|00> + beta|11>'],
  ['Ancilla-Mediated', 'Fig. 2', 'Quadratic: |c_i|^2*|c_j|^2', 'Toffoli decomposition creates state-dependent phase via temporary ancilla entanglement'],
  ['Iterative Feedback', 'Fig. 3', 'Adaptive: H[psi]', 'Mid-circuit measurement + classical feedforward makes gate parameters state-dependent'],
  ['Multi-Controlled Phase', 'Fig. 4', 'Cubic: |c_i|^2*|c_j|^2*|c_k|^2', 'CCPhase gates create irreducible three-body interactions'],
  ['Distributed QPU', 'Fig. 5', 'Combined (all above)', 'Full Alice-Bob protocol across IBM + IonQ (~358 km separation)'],
];

const sumColWidths = [95, 42, 130, 200];
const sumTableX = MARGIN;

doc.moveTo(sumTableX, doc.y).lineTo(sumTableX + CONTENT_WIDTH, doc.y).lineWidth(0.5).strokeColor('#000000').stroke();
doc.moveDown(0.2);

for (let row = 0; row < summaryData.length; row++) {
  const rowY = doc.y;
  const isHeader = row === 0;
  const font = isHeader ? 'Helvetica-Bold' : 'Helvetica';

  let maxH = 0;
  for (let col = 0; col < summaryData[row].length; col++) {
    const xPos = sumTableX + sumColWidths.slice(0, col).reduce((a, b) => a + b, 0);
    doc.font(font).fontSize(8.5);
    const h = doc.heightOfString(summaryData[row][col], { width: sumColWidths[col] - 6 });
    if (h > maxH) maxH = h;
    doc.text(summaryData[row][col], xPos + 3, rowY, { width: sumColWidths[col] - 6, lineGap: 1 });
  }
  doc.y = rowY + maxH + 6;

  if (isHeader) {
    doc.moveTo(sumTableX, doc.y).lineTo(sumTableX + CONTENT_WIDTH, doc.y).lineWidth(0.5).strokeColor('#000000').stroke();
    doc.moveDown(0.2);
  }
}
doc.moveTo(sumTableX, doc.y).lineTo(sumTableX + CONTENT_WIDTH, doc.y).lineWidth(0.5).strokeColor('#000000').stroke();
doc.moveDown(0.5);

addBody('The three encoding techniques (Figs. 2\u20134) share a common principle: they use classical information extracted from the quantum state (via measurement, ancilla interaction, or multi-qubit correlation) to make subsequent quantum operations depend on the current state. This creates the functional equivalent of a state-dependent Hamiltonian H[psi] \u2014 the defining characteristic of nonlinear quantum evolution \u2014 while using only standard linear quantum gates. Figure 1 shows the input state preparation, and Figure 5 shows the complete distributed protocol combining all techniques across geographically separated QPUs.');

const totalPages = doc.bufferedPageRange().count;
for (let i = 0; i < totalPages; i++) {
  doc.switchToPage(i);
  if (i === 0) continue;
  doc.font('Helvetica').fontSize(9).fillColor('#999999');
  doc.text(`${i}`, 0, PAGE_HEIGHT - MARGIN + 20, { align: 'center', width: PAGE_WIDTH });
}

doc.end();

stream.on('finish', () => {
  console.log(`Circuit diagram PDF generated: ${OUTPUT_PATH}`);
  console.log(`File size: ${(fs.statSync(OUTPUT_PATH).size / 1024).toFixed(1)} KB`);
});
