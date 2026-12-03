import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { steps, activeSteps, applicableValues, displayValue, declaration } from './model.mjs';

// All PDF generation runs in the browser. No answers are sent to an endpoint.
export async function createIntakePdf(values, fontBytes, options = {}) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(fontBytes, { subset: true });
  pdf.setTitle('AMG Insurance Application Intake');
  pdf.setAuthor('Anointed Money Group');
  pdf.setSubject('Client intake copy — not a carrier application submission');
  const ink = rgb(0.07, 0.25, 0.2), muted = rgb(0.3, 0.36, 0.32), gold = rgb(0.65, 0.5, 0.1);
  const applicable = applicableValues(values);
  const available = activeSteps(values);
  const characterSet = new Set(font.getCharacterSet());
  const ensureCharacters = text => {
    if ([...text].some(char => !characterSet.has(char.codePointAt(0)) && !/\s/.test(char))) {
      throw new Error('One of your answers contains a character this PDF font cannot display. Please use a supported spelling for the PDF copy. Your answers are still here.');
    }
    return text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  };
  let page, y;
  const addPage = () => {
    page = pdf.addPage([612, 792]);
    page.drawRectangle({ x: 0, y: 743, width: 612, height: 49, color: ink });
    page.drawText('AMG', { x: 42, y: 761, font, size: 17, color: rgb(0.94, 0.84, 0.51) });
    page.drawText('INSURANCE APPLICATION INTAKE', { x: 103, y: 763, font, size: 10, color: rgb(1, 1, 1) });
    y = 717;
  };
  const room = amount => { if (y - amount < 53) addPage(); };
  const linesFor = (text, size, width) => {
    const lines = [];
    for (const paragraph of ensureCharacters(String(text)).split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        if (!word) continue;
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= width) { line = candidate; continue; }
        if (line) lines.push(line);
        line = '';
        for (const char of word) {
          if (font.widthOfTextAtSize(line + char, size) > width && line) { lines.push(line); line = ''; }
          line += char;
        }
      }
      lines.push(line);
    }
    return lines;
  };
  const text = (value, size = 10, color = ink, width = 528, leading = size * 1.5) => {
    for (const line of linesFor(value, size, width)) {
      room(leading);
      if (line) page.drawText(line, { x: 42, y, size, font, color });
      y -= leading;
    }
  };
  addPage();
  text('Anointed Money Group', 18);
  text('Personal copy · Generated on your device', 9, muted);
  y -= 8;
  text('This PDF is not uploaded to AMG. It does not submit an insurance application, charge a bank account, or sign a carrier application. Review it with your agent and share it only through a secure method.', 9, muted);
  text(`Created: ${options.createdAt || new Date().toLocaleDateString('en-US')}`, 9, muted);
  text('Blank answers are marked “Not answered”; they do not mean “No”.', 9, muted);
  for (const step of steps) {
    if (!available.includes(step)) continue;
    y -= 13;
    room(65);
    text(`${step.group} — ${step.title}`, 13, gold);
    if (step.group === 'Declaration') {
      text(declaration, 9, muted);
      text(values.client_signature && values.signature_acknowledged ? 'Declaration explicitly acknowledged in this intake.' : 'No declaration acknowledgement was recorded.', 9, muted);
      y -= 5;
    }
    for (const field of step.fields) {
      if (!(field.id in applicable)) continue;
      room(44);
      text(field.label, 9, muted);
      text(displayValue(field, applicable[field.id]), 11);
      y -= 6;
    }
  }
  for (const [index, item] of pdf.getPages().entries()) {
    item.drawLine({ start: { x: 42, y: 37 }, end: { x: 570, y: 37 }, thickness: 0.5, color: rgb(0.8, 0.81, 0.76) });
    item.drawText(`AMG · Confidential personal copy · Page ${index + 1} of ${pdf.getPageCount()}`, { x: 42, y: 23, font, size: 8, color: muted });
  }
  return pdf.save();
}
