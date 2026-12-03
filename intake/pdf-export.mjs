import { createIntakePdf } from './pdf.mjs';
import fontBytes from './noto-sans.ttf';

export const downloadIntakePdf = values => createIntakePdf(values, fontBytes);
