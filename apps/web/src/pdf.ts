import { PDFDocument } from 'pdf-lib';
import { date, time, type Ticket } from './api';

// Rasterize browser-shaped text to preserve venue names outside the PDF base fonts.
export async function savePass({ event: e, ticketId, entryGate }: Ticket, qr: HTMLCanvasElement) {
  await document.fonts.ready;
  const sheet = document.createElement('canvas');
  sheet.width = 1080;
  sheet.height = 1536;
  const c = sheet.getContext('2d');
  if (!c) throw new Error('Canvas unavailable');
  c.fillStyle = 'white';
  c.fillRect(0, 0, 1080, 1536);
  c.fillStyle = '#1845d5';
  c.fillRect(0, 0, 1080, 205);
  c.fillStyle = 'white';
  c.font = 'bold 66px sans-serif';
  c.fillText('GateGrid', 70, 124);
  c.font = 'bold 28px sans-serif';
  c.fillText('GENERAL ADMISSION', 700, 111);
  c.fillStyle = '#101932';
  c.textAlign = 'center';
  const lines = (value: string, y: number, size: number) => {
    c.font = 'bold ' + size + 'px sans-serif';
    const parts = Array.from(value);
    const count = Math.ceil(parts.length / 3);
    if (c.measureText(value).width <= 940) c.fillText(value, 540, y + size);
    else
      for (let i = 0; i < 3; i++)
        c.fillText(parts.slice(i * count, (i + 1) * count).join(''), 540, y + i * (size + 6), 940);
  };
  lines(e.name, 292, 47);
  c.font = '36px sans-serif';
  c.fillText(
    date(e.opensAt) +
      ' · ' +
      time(e.opensAt) +
      ' – ' +
      (date(e.closesAt) === date(e.opensAt) ? '' : date(e.closesAt) + ' ') +
      time(e.closesAt),
    540,
    495,
    940,
  );
  lines(e.venue, 575, 32);
  c.imageSmoothingEnabled = false;
  c.drawImage(qr, 294, 734, 492, 492);
  c.font = '30px monospace';
  c.fillText(ticketId, 540, 1290);
  c.fillStyle = '#505f78';
  c.font = '28px sans-serif';
  c.fillText('Single entry · Keep this ticket private', 540, 1400);
  c.fillText(
    entryGate ? 'Entry gate · ' + entryGate : 'Admission subject to online validation',
    540,
    1450,
    940,
  );
  const pdf = await PDFDocument.create();
  const image = await pdf.embedPng(sheet.toDataURL('image/png'));
  pdf.addPage([540, 768]).drawImage(image, { x: 0, y: 0, width: 540, height: 768 });
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'GateGrid-ticket.pdf';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
